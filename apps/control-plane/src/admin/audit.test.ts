import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { changesOf, redact, REDACTED } from "../audit";
import { customers } from "../db/schema";
import { brandFor, createTestApp, expectContract, OWNER, SUPPORT } from "../test-app";
import { PGLITE_SETUP_TIMEOUT } from "../test-db";

interface AuditItem {
  id: string;
  actor: { type: string; id: string | null; email?: string };
  action: string;
  target: { type: string; id: string };
  changes: Record<string, unknown>;
  ip: string | null;
}

let t: Awaited<ReturnType<typeof createTestApp>>;
let owner: Awaited<ReturnType<typeof t.signIn>>;
let support: Awaited<ReturnType<typeof t.signIn>>;
let productId = "";
const CONNECTION = "postgres://acme_app:Sup3r-secret@db.internal:5432/bk_acme";

const events = async (query = "") => {
  const response = await support("GET", `/v1/admin/audit-events${query}`);
  expect(response.status).toBe(200);
  expectContract("listAuditEvents", 200, response.body);
  return response.body as { items: AuditItem[]; nextCursor: string | null };
};

beforeAll(async () => {
  t = await createTestApp();
  owner = await t.signIn(OWNER);
  support = await t.signIn(SUPPORT);
  const product = await owner("POST", "/v1/admin/products", {
    body: {
      name: "POS",
      databaseEngine: "postgres",
      modules: [],
      migration: { type: "command", argv: ["m"] },
    },
  });
  productId = (product.body as { id: string }).id;
  await owner("PATCH", `/v1/admin/products/${productId}`, {
    body: { name: "POS 2" },
    headers: { "if-match": '"v1"' },
  });
  const plan = await owner("POST", `/v1/admin/products/${productId}/plans`, {
    body: { name: "B", modules: [] },
  });
  const planId = (plan.body as { id: string }).id;
  await owner("PATCH", `/v1/admin/plans/${planId}`, { body: { name: "Basic" } });
  await owner("POST", "/v1/admin/customers", {
    body: {
      id: "acme",
      productId,
      planId,
      name: "Acme",
      hosting: "shared",
      brand: brandFor("acme"),
    },
  });
  await owner("PUT", "/v1/admin/customers/acme/database", {
    body: { engine: "postgres", connectionString: CONNECTION },
  });
  // Stand-in for the provisioning worker (P8-11): only active customers can be suspended.
  await t.db.update(customers).set({ status: "active" }).where(eq(customers.id, "acme"));
  const suspended = await owner("POST", "/v1/admin/customers/acme/suspend", {
    body: { reason: "unpaid" },
  });
  expect(suspended.status).toBe(200);
  await owner("POST", "/v1/admin/admins", {
    body: { email: "new@example.com", role: "support", password: "a-long-password-1" },
  });
  const spare = await owner("POST", `/v1/admin/products/${productId}/plans`, {
    body: { name: "Spare", modules: [] },
  });
  await owner("DELETE", `/v1/admin/plans/${(spare.body as { id: string }).id}`);
}, PGLITE_SETUP_TIMEOUT);
afterAll(() => t.close());

describe("audit log", () => {
  it("records every admin write, newest first, with actor and IP", async () => {
    const { items } = await events("?limit=100");
    const actions = items.map((item) => item.action);
    expect(actions).toEqual([
      "plan.delete",
      "plan.create",
      "admin.create",
      "customer.suspend",
      "customer.database.put",
      "customer.create",
      "plan.update",
      "plan.create",
      "product.update",
      "product.create",
      "session.create",
      "session.create",
    ]);
    expect(items[0]).toMatchObject({
      actor: { type: "admin", id: t.owner.id, email: OWNER.email },
      ip: "203.0.113.7",
    });
    expect(items.find((item) => item.action === "product.update")?.changes).toEqual({
      name: { from: "POS", to: "POS 2" },
    });
    expect(items.at(-1)).toMatchObject({
      actor: { id: t.owner.id },
      target: { type: "admin", id: t.owner.id },
    });
  });

  it("never stores secrets", async () => {
    const { items } = await events("?limit=100");
    const text = JSON.stringify(items);
    expect(text).not.toContain("Sup3r-secret");
    expect(text).not.toContain("a-long-password-1");
    expect(items.find((item) => item.action === "customer.database.put")?.changes).toEqual({
      engine: "postgres",
      name: "bk_acme",
      connection: REDACTED,
    });
    expect(items.find((item) => item.action === "admin.create")?.changes).toMatchObject({
      password: REDACTED,
    });
  });

  it("filters by customer and actor, and pages with a cursor", async () => {
    const acme = await events("?customerId=acme");
    expect(acme.items.map((item) => item.action)).toEqual([
      "customer.suspend",
      "customer.database.put",
      "customer.create",
    ]);
    const bySupport = await events(`?actorId=${t.support.id}`);
    expect(bySupport.items.map((item) => item.action)).toEqual(["session.create"]);

    const first = await events("?limit=5");
    expect(first.items).toHaveLength(5);
    expect(first.nextCursor).not.toBeNull();
    const second = await events(`?limit=5&cursor=${first.nextCursor ?? ""}`);
    expect((second.items[0]?.id ?? "") < (first.items[4]?.id ?? "")).toBe(true);
    expect(second.items.map((item) => item.id)).not.toContain(first.items[0]?.id);
  });

  it("refuses invalid filters", async () => {
    const response = await support("GET", "/v1/admin/audit-events?customerId=NOT VALID");
    expect(response.status).toBe(422);
    expectContract("listAuditEvents", 422, response.body);
  });

  it("records sign-out", async () => {
    const extra = await t.signIn(SUPPORT);
    expect((await extra("DELETE", "/v1/admin/session")).status).toBe(204);
    const { items } = await events("?limit=2");
    expect(items.map((item) => item.action)).toEqual(["session.delete", "session.create"]);
  });
});

describe("redaction helpers", () => {
  it("redacts secret fields deeply, keeps the rest", () => {
    expect(
      redact({
        password: "x",
        tokenId: "tok_1",
        nested: [{ connectionString: "pg://", at: new Date(0) }],
        secret: null,
      }),
    ).toEqual({
      password: REDACTED,
      tokenId: "tok_1",
      nested: [{ connectionString: REDACTED, at: "1970-01-01T00:00:00.000Z" }],
      secret: null,
    });
  });

  it("lists only changed fields", () => {
    expect(changesOf({ a: 1, b: [1], c: "x" }, { a: 1, b: [2], c: undefined, d: true })).toEqual({
      b: { from: [1], to: [2] },
      d: { from: undefined, to: true },
    });
  });
});
