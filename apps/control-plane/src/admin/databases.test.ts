import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { customerDatabases, customers } from "../db/schema";
import { brandFor, createTestApp, expectContract, OWNER, SUPPORT } from "../test-app";
import { PGLITE_SETUP_TIMEOUT } from "../test-db";

import { databaseNameOf } from "./databases.routes";

let t: Awaited<ReturnType<typeof createTestApp>>;
let owner: Awaited<ReturnType<typeof t.signIn>>;
let support: Awaited<ReturnType<typeof t.signIn>>;
const SECRET = "s3cr3t-Pa55";
const connectionString = `postgres://acme_app:${SECRET}@db.internal:5432/bk_acme`;
const path = "/v1/admin/customers/acme/database";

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
  const productId = (product.body as { id: string }).id;
  const plan = await owner("POST", `/v1/admin/products/${productId}/plans`, {
    body: { name: "B", modules: [] },
  });
  await owner("POST", "/v1/admin/customers", {
    body: {
      id: "acme",
      productId,
      planId: (plan.body as { id: string }).id,
      name: "Acme",
      hosting: "shared",
      brand: brandFor("acme"),
    },
  });
}, PGLITE_SETUP_TIMEOUT);
afterAll(() => t.close());

describe("customer database (bring your own)", () => {
  it("has no database until one is set", async () => {
    const response = await support("GET", path);
    expect(response.status).toBe(404);
    expectContract("getCustomerDatabase", 404, response.body);
  });

  it("stores the connection string encrypted and never returns it", async () => {
    const response = await owner("PUT", path, { body: { engine: "postgres", connectionString } });
    expect(response.status).toBe(200);
    expectContract("putCustomerDatabase", 200, response.body);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.body).toMatchObject({
      name: "bk_acme",
      connectionVersion: 1,
      status: "ready",
      serverId: null,
    });

    const [row] = await t.db
      .select()
      .from(customerDatabases)
      .where(eq(customerDatabases.customerId, "acme"));
    expect(row?.connection).toMatch(/^v1:test:/);
    expect(row?.connection).not.toContain(SECRET);
    expect(
      t.secrets.decrypt(row?.connection ?? "", {
        table: "customer_databases",
        column: "connection",
        recordId: "acme",
      }),
    ).toBe(connectionString);

    for (const read of [
      await support("GET", path),
      await support("GET", "/v1/admin/customers/acme"),
      await support("GET", "/v1/admin/customers"),
    ]) {
      expect(read.status).toBe(200);
      expect(JSON.stringify(read.body)).not.toContain(SECRET);
      expect(JSON.stringify(read.body)).not.toContain("v1:test:");
    }
    expectContract("getCustomerDatabase", 200, (await support("GET", path)).body);
  });

  it("increments connectionVersion on every replacement", async () => {
    const response = await owner("PUT", path, {
      body: { engine: "postgres", connectionString: connectionString.replace(SECRET, "rotated") },
    });
    expect(response.body).toMatchObject({ connectionVersion: 2 });
  });

  it("is owner-only and validates the engine and string", async () => {
    expect(
      (await support("PUT", path, { body: { engine: "postgres", connectionString } })).status,
    ).toBe(403);
    const engine = await owner("PUT", path, {
      body: { engine: "sqlserver", connectionString: "Server=x;Database=y" },
    });
    expect(engine.status).toBe(422);
    expectContract("putCustomerDatabase", 422, engine.body);
    const malformed = await owner("PUT", path, {
      body: { engine: "postgres", connectionString: "not a url" },
    });
    expect((malformed.body as { issues: { path: string }[] }).issues[0]?.path).toBe(
      "connectionString",
    );
    // The invalid string is never echoed back.
    expect(JSON.stringify(malformed.body)).not.toContain("not a url");
    expect(
      (
        await owner("PUT", "/v1/admin/customers/ghost/database", {
          body: { engine: "postgres", connectionString },
        })
      ).status,
    ).toBe(404);
  });

  it("refuses deleting and deleted customers", async () => {
    await t.db.update(customers).set({ status: "deleted" }).where(eq(customers.id, "acme"));
    const response = await owner("PUT", path, { body: { engine: "postgres", connectionString } });
    expect(response.status).toBe(409);
  });
});

describe("databaseNameOf", () => {
  it.each([
    ["postgres", "postgresql://u:p@h/db%20name", "db name"],
    ["postgres", "postgres://u:p@h:5432/", undefined],
    ["postgres", "postgres://[bad", undefined],
    ["postgres", "mysql://u@h/db", undefined],
    ["sqlserver", "Server=tcp:h,1433;Database=bk_acme;User Id=u;Password=a=b", "bk_acme"],
    ["sqlserver", "Data Source=h;Initial Catalog=cat;", "cat"],
    ["sqlserver", "Server=h;User Id=u", undefined],
  ] as const)("%s %s → %s", (engine, value, name) => {
    expect(databaseNameOf(engine, value)).toBe(name);
  });
});
