/** `/v1/admin/session`: sign in, current session, sign out (P8-07, PLATFORM.md §7.2). */
import { getConnInfo } from "@hono/node-server/conninfo";
import { PlatformErrorCode } from "@brandkit/platform-contract";
import { eq, sql } from "drizzle-orm";
import type { Hono } from "hono";

import { hashPassword, verifyPassword } from "../auth/password";
import {
  clearSessionCookie,
  createSession,
  deleteExpiredSessions,
  setSessionCookie,
} from "../auth/sessions";
import { admins, sessions } from "../db/schema";
import type { AppContext, AppEnv } from "../http/context";
import { single } from "../http/helpers";
import { ProblemError } from "../http/problem";
import { adminRoute } from "../http/router";
import { body } from "../http/validation";

import { adminView } from "./read-models";
import { LoginInput } from "./schemas";

/** The client IP: from the trusted proxy header when configured, else the socket. */
export function clientIp(c: AppContext): string {
  const header = c.get("deps").trustedProxyHeader;
  if (header !== undefined) {
    const forwarded = c.req.header(header)?.split(",")[0]?.trim();
    if (forwarded) return forwarded;
  }
  try {
    return getConnInfo(c).remote.address ?? "unknown";
  } catch {
    return "unknown";
  }
}

export function sessionRoutes(app: Hono<AppEnv>) {
  // Verifying against a fixed hash when the email is unknown keeps both paths equally slow,
  // so response time does not reveal which emails have accounts.
  let dummyHash: Promise<string> | undefined;

  adminRoute(app, "post", "/v1/admin/session", "none", async (c) => {
    const { db, loginLimiter, passwordCost, now } = c.get("deps");
    const input = await body(c, LoginInput);
    const key = `${input.email.toLowerCase()}|${clientIp(c)}`;
    const wait = loginLimiter.retryAfter(key);
    if (wait > 0) {
      throw new ProblemError(PlatformErrorCode.RateLimited, "Too many sign-in attempts.", {
        headers: { "Retry-After": String(wait) },
      });
    }

    const [admin] = await db
      .select()
      .from(admins)
      .where(eq(sql`lower(${admins.email})`, input.email.toLowerCase()));
    dummyHash ??= hashPassword("not-a-password", passwordCost);
    const valid = await verifyPassword(admin?.passwordHash ?? (await dummyHash), input.password);
    if (admin === undefined || !valid || admin.disabledAt !== null) {
      loginLimiter.fail(key);
      throw new ProblemError(PlatformErrorCode.Unauthenticated, "Wrong email or password.");
    }

    loginLimiter.reset(key);
    const at = now();
    await deleteExpiredSessions(db, at);
    const session = await createSession(db, admin.id, at);
    const signedIn = single(
      await db.update(admins).set({ lastLoginAt: at }).where(eq(admins.id, admin.id)).returning(),
    );
    setSessionCookie(c, session.cookieValue, session.expiresAt);
    c.header("Cache-Control", "no-store");
    return c.json({
      admin: adminView(signedIn),
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt.toISOString(),
    });
  });

  adminRoute(app, "get", "/v1/admin/session", "support", async (c) => {
    const { db } = c.get("deps");
    const signedIn = c.get("admin");
    const admin = single(await db.select().from(admins).where(eq(admins.id, signedIn.id)));
    c.header("Cache-Control", "no-store");
    return c.json({
      admin: adminView(admin),
      csrfToken: signedIn.csrfToken,
      expiresAt: signedIn.expiresAt.toISOString(),
    });
  });

  adminRoute(app, "delete", "/v1/admin/session", "support", async (c) => {
    const { db } = c.get("deps");
    await db.delete(sessions).where(eq(sessions.idHash, c.get("admin").sessionIdHash));
    clearSessionCookie(c);
    return c.body(null, 204);
  });
}
