import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { databaseServers } from "../db/schema";
import { newId } from "../ids";
import { brandFor, createTestApp, expectContract, OWNER, SUPPORT } from "../test-app";
import { CIPHERTEXT, PGLITE_SETUP_TIMEOUT } from "../test-db";

let t: Awaited<ReturnType<typeof createTestApp>>;
let owner: Awaited<ReturnType<typeof t.signIn>>;
let support: Awaited<ReturnType<typeof t.signIn>>;

const product = {
  name: "POS",
  databaseEngine: "postgres",
  modules: [
    { key: "kitchen", label: "Kitchen display" },
    { key: "delivery", label: "Delivery" },
  ],
  migration: { type: "command", argv: ["./migrate", "${DATABASE_URL}"] },
};

beforeAll(async () => {
  t = await createTestApp();
  owner = await t.signIn(OWNER);
  support = await t.signIn(SUPPORT);
}, PGLITE_SETUP_TIMEOUT);
afterAll(() => t.close());

describe("products", () => {
  let productId = "";
  let etag = "";

  it("creates a product (owner) with defaults", async () => {
    const response = await owner("POST", "/v1/admin/products", { body: product });
    expect(response.status).toBe(201);
    expectContract("createProduct", 201, response.body);
    expect(response.body).toMatchObject({ deletionGraceDays: 30, customerCount: 0 });
    productId = (response.body as { id: string }).id;
    etag = response.headers.get("etag") ?? "";
    expect(etag).toBe('"v1"');
  });

  it("refuses support, duplicates and invalid bodies", async () => {
    const forbidden = await support("POST", "/v1/admin/products", { body: product });
    expect(forbidden.status).toBe(403);
    expectContract("createProduct", 403, forbidden.body);
    const duplicate = await owner("POST", "/v1/admin/products", { body: product });
    expect(duplicate.status).toBe(409);
    expectContract("createProduct", 409, duplicate.body);
    const invalid = await owner("POST", "/v1/admin/products", {
      body: {
        ...product,
        name: "Other",
        modules: [product.modules[0], product.modules[0]],
        migration: { type: "webhook", url: "http://insecure.example.com" },
      },
    });
    expect(invalid.status).toBe(422);
    expectContract("createProduct", 422, invalid.body);
    const paths = (invalid.body as { issues: { path: string }[] }).issues.map(
      (issue) => issue.path,
    );
    expect(paths).toEqual(expect.arrayContaining(["modules", "migration.url"]));
  });

  it("checks the default database server", async () => {
    const missing = await owner("POST", "/v1/admin/products", {
      body: { ...product, name: "P2", defaultServerId: newId("srv") },
    });
    expect(missing.status).toBe(422);
    const serverId = newId("srv");
    await t.db.insert(databaseServers).values({
      id: serverId,
      name: "mssql",
      engine: "sqlserver",
      host: "db",
      adminConnection: CIPHERTEXT,
    });
    const wrongEngine = await owner("POST", "/v1/admin/products", {
      body: { ...product, name: "P2", defaultServerId: serverId },
    });
    expect(wrongEngine.status).toBe(422);
    expect(JSON.stringify(wrongEngine.body)).toContain("sqlserver");
  });

  it("lists and reads products (support)", async () => {
    const list = await support("GET", "/v1/admin/products");
    expect(list.status).toBe(200);
    expectContract("listProducts", 200, list.body);
    const one = await support("GET", `/v1/admin/products/${productId}`);
    expectContract("getProduct", 200, one.body);
    expect(one.headers.get("etag")).toBe(etag);
    const missing = await support("GET", `/v1/admin/products/${newId("prd")}`);
    expect(missing.status).toBe(404);
    expectContract("getProduct", 404, missing.body);
  });

  it("updates with If-Match only", async () => {
    const path = `/v1/admin/products/${productId}`;
    const body = { currentRelease: "2026.12.1" };
    const noMatch = await owner("PATCH", path, { body });
    expect(noMatch.status).toBe(412);
    expectContract("updateProduct", 412, noMatch.body);
    const updated = await owner("PATCH", path, { body, headers: { "if-match": etag } });
    expect(updated.status).toBe(200);
    expectContract("updateProduct", 200, updated.body);
    expect(updated.body).toMatchObject(body);
    expect(updated.headers.get("etag")).toBe('"v2"');
    const stale = await owner("PATCH", path, { body, headers: { "if-match": etag } });
    expect(stale.status).toBe(412);
    expect((await owner("PATCH", path, { body: {}, headers: { "if-match": '"v2"' } })).status).toBe(
      422,
    );
    const other = await owner("POST", "/v1/admin/products", {
      body: { ...product, name: "Other" },
    });
    const rename = await owner("PATCH", `/v1/admin/products/${(other.body as { id: string }).id}`, {
      body: { name: "POS" },
      headers: { "if-match": '"v1"' },
    });
    expect(rename.status).toBe(422);
    const missing = await owner("PATCH", `/v1/admin/products/${newId("prd")}`, {
      body,
      headers: { "if-match": '"v1"' },
    });
    expect(missing.status).toBe(404);
  });

  describe("plans", () => {
    let planId = "";

    it("creates plans whose modules are in the catalog", async () => {
      const path = `/v1/admin/products/${productId}/plans`;
      const created = await owner("POST", path, { body: { name: "Basic", modules: ["kitchen"] } });
      expect(created.status).toBe(201);
      expectContract("createPlan", 201, created.body);
      expect(created.body).toMatchObject({ limits: {}, customerCount: 0, productId });
      planId = (created.body as { id: string }).id;
      const unknown = await owner("POST", path, {
        body: { name: "Pro", modules: ["kitchen", "spa"] },
      });
      expect(unknown.status).toBe(422);
      expect((unknown.body as { issues: { path: string }[] }).issues[0]?.path).toBe("modules.1");
      const duplicate = await owner("POST", path, { body: { name: "Basic", modules: [] } });
      expect(duplicate.status).toBe(422);
      const missing = await owner("POST", `/v1/admin/products/${newId("prd")}/plans`, {
        body: { name: "X", modules: [] },
      });
      expect(missing.status).toBe(404);
    });

    it("lists, updates and deletes plans", async () => {
      const list = await support("GET", `/v1/admin/products/${productId}/plans`);
      expectContract("listPlans", 200, list.body);
      expect((list.body as { items: unknown[] }).items).toHaveLength(1);
      expect((await support("GET", `/v1/admin/products/${newId("prd")}/plans`)).status).toBe(404);

      const updated = await owner("PATCH", `/v1/admin/plans/${planId}`, {
        body: { modules: ["kitchen", "delivery"], limits: { maxBranches: 3 } },
      });
      expect(updated.status).toBe(200);
      expectContract("updatePlan", 200, updated.body);
      expect(
        (await owner("PATCH", `/v1/admin/plans/${planId}`, { body: { modules: ["spa"] } })).status,
      ).toBe(422);
      expect(
        (await owner("PATCH", `/v1/admin/plans/${newId("pln")}`, { body: { name: "x" } })).status,
      ).toBe(404);
      await owner("POST", `/v1/admin/products/${productId}/plans`, {
        body: { name: "Pro", modules: [] },
      });
      expect(
        (await owner("PATCH", `/v1/admin/plans/${planId}`, { body: { name: "Pro" } })).status,
      ).toBe(422);

      // A plan in use cannot be deleted.
      const customer = await owner("POST", "/v1/admin/customers", {
        body: {
          id: "acme",
          productId,
          planId,
          name: "Acme",
          hosting: "shared",
          brand: brandFor("acme"),
        },
      });
      expect(customer.status).toBe(201);
      const inUse = await owner("DELETE", `/v1/admin/plans/${planId}`);
      expect(inUse.status).toBe(409);
      expectContract("deletePlan", 409, inUse.body);
      const counted = await support("GET", `/v1/admin/products/${productId}/plans`);
      expect((counted.body as { items: { customerCount: number }[] }).items[0]?.customerCount).toBe(
        1,
      );

      const spare = await owner("POST", `/v1/admin/products/${productId}/plans`, {
        body: { name: "Spare", modules: [] },
      });
      const deleted = await owner("DELETE", `/v1/admin/plans/${(spare.body as { id: string }).id}`);
      expect(deleted.status).toBe(204);
      expect((await owner("DELETE", `/v1/admin/plans/${newId("pln")}`)).status).toBe(404);
    });
  });
});
