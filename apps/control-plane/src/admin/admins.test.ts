import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestApp, expectContract, OWNER, SUPPORT } from "../test-app";
import { PGLITE_SETUP_TIMEOUT } from "../test-db";

let t: Awaited<ReturnType<typeof createTestApp>>;
let owner: Awaited<ReturnType<typeof t.signIn>>;

beforeAll(async () => {
  t = await createTestApp();
  owner = await t.signIn(OWNER);
}, PGLITE_SETUP_TIMEOUT);
afterAll(() => t.close());

describe("admins", () => {
  it("lists admins with cursor pagination and no password hashes", async () => {
    const first = await owner("GET", "/v1/admin/admins?limit=1");
    expect(first.status).toBe(200);
    expectContract("listAdmins", 200, first.body);
    const { items, nextCursor } = first.body as { items: object[]; nextCursor: string };
    expect(items).toHaveLength(1);
    expect(JSON.stringify(first.body)).not.toContain("argon2");
    const second = await owner("GET", `/v1/admin/admins?limit=1&cursor=${nextCursor}`);
    expect((second.body as { nextCursor: null }).nextCursor).toBeNull();
    expect((await owner("GET", "/v1/admin/admins?cursor=%%%")).status).toBe(422);
  });

  it("creates admins who can sign in; emails stay unique", async () => {
    const input = { email: "new@example.com", role: "support", password: "a-long-password" };
    const created = await owner("POST", "/v1/admin/admins", { body: input });
    expect(created.status).toBe(201);
    expectContract("createAdmin", 201, created.body);
    expect((await t.signIn(input)).csrfToken).toBeTruthy();
    const duplicate = await owner("POST", "/v1/admin/admins", {
      body: { ...input, email: "NEW@example.com" },
    });
    expect(duplicate.status).toBe(409);
    expectContract("createAdmin", 409, duplicate.body);
    const short = await owner("POST", "/v1/admin/admins", {
      body: { ...input, email: "x@example.com", password: "short" },
    });
    expect(short.status).toBe(422);
  });

  it("changes a password and ends that admin's sessions", async () => {
    const support = await t.signIn(SUPPORT);
    const response = await owner("PATCH", `/v1/admin/admins/${t.support.id}`, {
      body: { password: "another-password" },
    });
    expect(response.status).toBe(200);
    expectContract("updateAdmin", 200, response.body);
    expect((await support("GET", "/v1/admin/session")).status).toBe(401);
    await t.signIn({ ...SUPPORT, password: "another-password" });
  });

  it("disables and re-enables an admin", async () => {
    const disabled = await owner("PATCH", `/v1/admin/admins/${t.support.id}`, {
      body: { disabled: true },
    });
    expect(disabled.body).toMatchObject({ disabled: true });
    const enabled = await owner("PATCH", `/v1/admin/admins/${t.support.id}`, {
      body: { disabled: false },
    });
    expect(enabled.body).toMatchObject({ disabled: false });
  });

  it("keeps at least one active owner", async () => {
    const demote = await owner("PATCH", `/v1/admin/admins/${t.owner.id}`, {
      body: { role: "support" },
    });
    expect(demote.status).toBe(409);
    expectContract("updateAdmin", 409, demote.body);
    const disable = await owner("PATCH", `/v1/admin/admins/${t.owner.id}`, {
      body: { disabled: true },
    });
    expect(disable.status).toBe(409);
    // With a second owner, the first may step down.
    await owner("PATCH", `/v1/admin/admins/${t.support.id}`, { body: { role: "owner" } });
    const ok = await owner("PATCH", `/v1/admin/admins/${t.owner.id}`, {
      body: { role: "support" },
    });
    expect(ok.body).toMatchObject({ role: "support" });
  });

  it("answers 404 and 422", async () => {
    const other = await t.signIn({ ...SUPPORT, password: "another-password" });
    const missing = await other("PATCH", "/v1/admin/admins/adm_01KBS35CG0AAAAAAAAAAAAAAAA", {
      body: { disabled: true },
    });
    expect(missing.status).toBe(404);
    expectContract("updateAdmin", 404, missing.body);
    expect((await other("PATCH", `/v1/admin/admins/${t.owner.id}`, { body: {} })).status).toBe(422);
  });
});
