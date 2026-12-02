/** `/v1/admin/session`: sign in, current session, sign out (P8-07, PLATFORM.md §7.2). */
import { PlatformErrorCode } from "@brandkit/platform-contract";
import { eq, sql } from "drizzle-orm";
import type { Hono } from "hono";

import { audit } from "../audit";
import { hashPassword, verifyPassword } from "../auth/password";
import {
  clearSessionCookie,
  createSession,
  deleteExpiredSessions,
  setSessionCookie,
} from "../auth/sessions";
import { admins, sessions } from "../db/schema";
import { clientIp } from "../http/client-ip";
import type { AppEnv } from "../http/context";
import { single } from "../http/helpers";
import { ProblemError } from "../http/problem";
import { adminRoute } from "../http/router";
import { body } from "../http/validation";

import { adminView } from "./read-models";
import { LoginInput } from "./schemas";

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
    const { session, signedIn } = await db.transaction(async (tx) => {
      const created = await createSession(tx, admin.id, at);
      const row = single(
        await tx.update(admins).set({ lastLoginAt: at }).where(eq(admins.id, admin.id)).returning(),
      );
      await audit(
        tx,
        c,
        { action: "session.create", target: { type: "admin", id: admin.id } },
        { id: admin.id, email: admin.email },
      );
      return { session: created, signedIn: row };
    });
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
    const admin = c.get("admin");
    await db.transaction(async (tx) => {
      await tx.delete(sessions).where(eq(sessions.idHash, admin.sessionIdHash));
      await audit(tx, c, { action: "session.delete", target: { type: "admin", id: admin.id } });
    });
    clearSessionCookie(c);
    return c.body(null, 204);
  });
}
