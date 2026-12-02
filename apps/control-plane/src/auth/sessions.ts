/**
 * Admin sessions (PLATFORM.md §7.2): server-side, revocable, 12 h absolute and 2 h idle.
 * The cookie carries a random 256-bit value; only its SHA-256 is stored.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { PlatformErrorCode } from "@brandkit/platform-contract";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";

import type { Tx } from "../audit";
import type { Database } from "../db/client";
import type { AdminRole } from "../db/enums";
import { admins, sessions } from "../db/schema";
import type { AppEnv } from "../http/context";
import { ProblemError } from "../http/problem";

export const SESSION_COOKIE = "bk_session";
export const CSRF_HEADER = "X-BK-CSRF";
export const SESSION_ABSOLUTE_MS = 12 * 60 * 60_000;
export const SESSION_IDLE_MS = 2 * 60 * 60_000;
/** `lastSeenAt` is written at most this often, so reads do not each cause a write. */
const TOUCH_INTERVAL_MS = 60_000;

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
export const randomToken = () => randomBytes(32).toString("base64url");

export async function createSession(db: Database | Tx, adminId: string, now: Date) {
  const cookieValue = randomToken();
  const row = {
    idHash: sha256(cookieValue),
    adminId,
    csrfToken: randomToken(),
    createdAt: now,
    lastSeenAt: now,
    expiresAt: new Date(now.getTime() + SESSION_ABSOLUTE_MS),
  };
  await db.insert(sessions).values(row);
  return { cookieValue, ...row };
}

export function setSessionCookie(
  c: Parameters<MiddlewareHandler>[0],
  value: string,
  expiresAt: Date,
) {
  setCookie(c, SESSION_COOKIE, value, {
    httpOnly: true,
    secure: true,
    sameSite: "Strict",
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(c: Parameters<MiddlewareHandler>[0]) {
  deleteCookie(c, SESSION_COOKIE, { path: "/", secure: true, httpOnly: true, sameSite: "Strict" });
}

/** Removes every session of an admin (password change, disable). */
export async function revokeSessions(db: Database, adminId: string) {
  await db.delete(sessions).where(eq(sessions.adminId, adminId));
}

/** Deletes sessions past their absolute or idle limit. */
export async function deleteExpiredSessions(db: Database, now: Date) {
  await db
    .delete(sessions)
    .where(
      or(
        lt(sessions.expiresAt, now),
        lt(sessions.lastSeenAt, new Date(now.getTime() - SESSION_IDLE_MS)),
      ),
    );
}

const unauthenticated = () =>
  new ProblemError(PlatformErrorCode.Unauthenticated, "Sign in to continue.");

function sameToken(expected: string, given: string | undefined) {
  if (given === undefined) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Requires a valid session with at least `role` (`support` < `owner`). Unsafe methods also need
 * the `X-BK-CSRF` header to match the session's token.
 */
export function requireAdmin(role: AdminRole): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const { db, now } = c.get("deps");
    const cookie = getCookie(c, SESSION_COOKIE);
    if (cookie === undefined || cookie === "") throw unauthenticated();
    const idHash = sha256(cookie);
    const [row] = await db
      .select({ session: sessions, admin: admins })
      .from(sessions)
      .innerJoin(admins, eq(admins.id, sessions.adminId))
      .where(and(eq(sessions.idHash, idHash), isNull(admins.disabledAt)));
    const at = now();
    if (
      row === undefined ||
      row.session.expiresAt <= at ||
      row.session.lastSeenAt.getTime() + SESSION_IDLE_MS <= at.getTime()
    ) {
      if (row !== undefined) await db.delete(sessions).where(eq(sessions.idHash, idHash));
      clearSessionCookie(c);
      throw unauthenticated();
    }
    if (
      !SAFE_METHODS.has(c.req.method) &&
      !sameToken(row.session.csrfToken, c.req.header(CSRF_HEADER))
    ) {
      throw new ProblemError(
        PlatformErrorCode.Forbidden,
        `Missing or wrong ${CSRF_HEADER} header (get it from GET /v1/admin/session).`,
      );
    }
    if (role === "owner" && row.admin.role !== "owner") {
      throw new ProblemError(PlatformErrorCode.Forbidden, "Only owners may do this.");
    }
    if (at.getTime() - row.session.lastSeenAt.getTime() >= TOUCH_INTERVAL_MS) {
      await db.update(sessions).set({ lastSeenAt: at }).where(eq(sessions.idHash, idHash));
    }
    c.set("admin", {
      id: row.admin.id,
      email: row.admin.email,
      role: row.admin.role as AdminRole,
      sessionIdHash: idHash,
      csrfToken: row.session.csrfToken,
      expiresAt: row.session.expiresAt,
    });
    await next();
  };
}
