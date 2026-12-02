import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { SESSION_IDLE_MS } from "../auth/sessions";
import { admins, sessions } from "../db/schema";
import { createTestApp, expectContract, OWNER, SUPPORT } from "../test-app";
import { PGLITE_SETUP_TIMEOUT } from "../test-db";

let clock = new Date("2026-12-02T08:00:00Z");
let t: Awaited<ReturnType<typeof createTestApp>>;

beforeAll(async () => {
  t = await createTestApp({ now: () => clock });
}, PGLITE_SETUP_TIMEOUT);
afterAll(() => t.close());

describe("POST /v1/admin/session", () => {
  it("signs in with a hardened session cookie and returns the CSRF token", async () => {
    const response = await t.call("POST", "/v1/admin/session", { body: OWNER });
    expect(response.status).toBe(200);
    expectContract("login", 200, response.body);
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^bk_session=[\w-]{43};/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.body).toMatchObject({
      admin: { email: OWNER.email, role: "owner", disabled: false },
      expiresAt: "2026-12-02T20:00:00.000Z",
    });
    // Only the cookie's hash is stored.
    const value = /bk_session=([^;]+)/.exec(cookie)?.[1] ?? "";
    const rows = await t.db.select().from(sessions);
    expect(rows.some((row) => row.idHash === value)).toBe(false);
  });

  it("matches emails case-insensitively", async () => {
    const response = await t.call("POST", "/v1/admin/session", {
      body: { ...SUPPORT, email: SUPPORT.email.toUpperCase() },
    });
    expect(response.status).toBe(200);
  });

  it("gives the same generic answer for a wrong password and an unknown email", async () => {
    const wrong = await t.call("POST", "/v1/admin/session", {
      body: { ...OWNER, password: "nope" },
      headers: { "x-forwarded-for": "198.51.100.1" },
    });
    const unknown = await t.call("POST", "/v1/admin/session", {
      body: { email: "ghost@example.com", password: "nope" },
      headers: { "x-forwarded-for": "198.51.100.1" },
    });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expectContract("login", 401, wrong.body);
    expect((wrong.body as { detail: string }).detail).toBe(
      (unknown.body as { detail: string }).detail,
    );
  });

  it("validates the body", async () => {
    const response = await t.call("POST", "/v1/admin/session", { body: { email: "x" } });
    expect(response.status).toBe(422);
    expectContract("login", 422, response.body);
    const paths = (response.body as { issues: { path: string }[] }).issues.map(
      (issue) => issue.path,
    );
    expect(paths).toEqual(expect.arrayContaining(["email", "password"]));
    expect((await t.call("POST", "/v1/admin/session", { rawBody: "{" })).status).toBe(422);
    expect((await t.call("POST", "/v1/admin/session", { rawBody: "" })).status).toBe(422);
  });

  it("rate-limits 5 failures per email + IP", async () => {
    const attempt = (ip: string, password = "wrong") =>
      t.call("POST", "/v1/admin/session", {
        body: { email: SUPPORT.email, password },
        headers: { "x-forwarded-for": `${ip}, 10.0.0.1` },
      });
    for (const _ of [1, 2, 3, 4, 5]) expect((await attempt("192.0.2.9")).status).toBe(401);
    const limited = await attempt("192.0.2.9", SUPPORT.password);
    expect(limited.status).toBe(429);
    expectContract("login", 429, limited.body);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(800);
    // Another IP is not affected.
    expect((await attempt("192.0.2.10", SUPPORT.password)).status).toBe(200);
  });

  it("refuses disabled admins", async () => {
    const id = t.support.id;
    await t.db.update(admins).set({ disabledAt: clock }).where(eq(admins.id, id));
    const response = await t.call("POST", "/v1/admin/session", { body: SUPPORT });
    expect(response.status).toBe(401);
    await t.db.update(admins).set({ disabledAt: null }).where(eq(admins.id, id));
  });
});

describe("session checks", () => {
  it("needs a session", async () => {
    const response = await t.call("GET", "/v1/admin/session");
    expect(response.status).toBe(401);
    expectContract("getSession", 401, response.body);
    expect(
      (await t.call("GET", "/v1/admin/session", { headers: { cookie: "bk_session=forged" } }))
        .status,
    ).toBe(401);
  });

  it("returns the session and needs the CSRF header for unsafe methods", async () => {
    const client = await t.signIn(OWNER);
    const session = await client("GET", "/v1/admin/session", { headers: { "x-bk-csrf": "" } });
    expect(session.status).toBe(200);
    expectContract("getSession", 200, session.body);
    expect((session.body as { csrfToken: string }).csrfToken).toBe(client.csrfToken);

    const missing = await client("DELETE", "/v1/admin/session", { headers: { "x-bk-csrf": "" } });
    expect(missing.status).toBe(403);
    expectContract("logout", 403, missing.body);
    const wrong = await client("DELETE", "/v1/admin/session", {
      headers: {
        "x-bk-csrf": client.csrfToken.replace(/^./, (char) => (char === "a" ? "b" : "a")),
      },
    });
    expect(wrong.status).toBe(403);
  });

  it("enforces roles", async () => {
    const support = await t.signIn(SUPPORT);
    const response = await support("GET", "/v1/admin/admins");
    expect(response.status).toBe(403);
    expectContract("listAdmins", 403, response.body);
  });

  it("expires after 2 hours idle, and a request keeps it alive", async () => {
    const client = await t.signIn(SUPPORT);
    clock = new Date(clock.getTime() + SESSION_IDLE_MS - 60_000);
    expect((await client("GET", "/v1/admin/session")).status).toBe(200);
    clock = new Date(clock.getTime() + SESSION_IDLE_MS - 60_000);
    expect((await client("GET", "/v1/admin/session")).status).toBe(200);
    clock = new Date(clock.getTime() + SESSION_IDLE_MS + 1);
    const expired = await client("GET", "/v1/admin/session");
    expect(expired.status).toBe(401);
    expect(expired.headers.get("set-cookie")).toMatch(/bk_session=;/);
  });

  it("expires 12 hours after sign-in even when active", async () => {
    const client = await t.signIn(SUPPORT);
    for (let hour = 1; hour < 12; hour += 1) {
      clock = new Date(clock.getTime() + 60 * 60_000);
      expect((await client("GET", "/v1/admin/session")).status).toBe(200);
    }
    clock = new Date(clock.getTime() + 60 * 60_000);
    expect((await client("GET", "/v1/admin/session")).status).toBe(401);
  });

  it("signs out", async () => {
    const client = await t.signIn(OWNER);
    const response = await client("DELETE", "/v1/admin/session");
    expect(response.status).toBe(204);
    expect(response.headers.get("set-cookie")).toMatch(/bk_session=;/);
    expect((await client("GET", "/v1/admin/session")).status).toBe(401);
  });
});
