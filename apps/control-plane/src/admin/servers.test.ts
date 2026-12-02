import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { customerDatabases, databaseServers } from "../db/schema";
import { newId } from "../ids";
import { brandFor, createTestApp, expectContract, OWNER, SUPPORT } from "../test-app";
import { PGLITE_SETUP_TIMEOUT } from "../test-db";

interface Server {
  id: string;
  name: string;
  engine: string;
  host: string;
  port?: number;
  databaseCount: number;
}

let t: Awaited<ReturnType<typeof createTestApp>>;
let owner: Awaited<ReturnType<typeof t.signIn>>;
let support: Awaited<ReturnType<typeof t.signIn>>;
const PG_ADMIN = "postgres://provisioner:Admin-Secret1@10.0.0.5:5432/postgres";
const SQL_ADMIN = "Server=10.0.0.6,1433;User Id=sa;Password=Admin-Secret2;Encrypt=true";
const path = "/v1/admin/database-servers";

beforeAll(async () => {
  t = await createTestApp();
  owner = await t.signIn(OWNER);
  support = await t.signIn(SUPPORT);
}, PGLITE_SETUP_TIMEOUT);
afterAll(() => t.close());

describe("database servers", () => {
  let pgId = "";

  it("registers servers after a connection test, never returning the admin connection", async () => {
    const pg = await owner("POST", path, {
      body: {
        name: "eu-pg-1",
        engine: "postgres",
        host: "DB.Internal",
        port: 5441,
        adminConnection: PG_ADMIN,
      },
    });
    expect(pg.status).toBe(201);
    expectContract("createDatabaseServer", 201, pg.body);
    expect(pg.body).toMatchObject({ host: "db.internal", port: 5441, databaseCount: 0 });
    expect(JSON.stringify(pg.body)).not.toContain("Admin-Secret1");
    pgId = (pg.body as Server).id;
    const [row] = await t.db.select().from(databaseServers).where(eq(databaseServers.id, pgId));
    expect(row?.adminConnection).toMatch(/^v1:test:/);
    expect(
      t.secrets.decrypt(row?.adminConnection ?? "", {
        table: "database_servers",
        column: "admin_connection",
        recordId: pgId,
      }),
    ).toBe(PG_ADMIN);

    const sql = await owner("POST", path, {
      body: { name: "eu-sql-1", engine: "sqlserver", host: "10.0.0.6", adminConnection: SQL_ADMIN },
    });
    expect(sql.status).toBe(201);
    expect(sql.body).not.toHaveProperty("port");
  });

  it.each([
    [
      "a postgres string that is not a URL",
      { engine: "postgres", adminConnection: SQL_ADMIN },
      "adminConnection",
    ],
    [
      "a sqlserver string without a server",
      { engine: "sqlserver", adminConnection: "User Id=sa" },
      "adminConnection",
    ],
    [
      "an unreachable server",
      { adminConnection: "postgres://u:p@unreachable.example/db" },
      "adminConnection",
    ],
    ["a bad host", { host: "not a host!" }, "host"],
    ["a taken name", { name: "eu-pg-1" }, "name"],
  ])("refuses %s", async (_case, change, field) => {
    const response = await owner("POST", path, {
      body: {
        name: "other",
        engine: "postgres",
        host: "db2.internal",
        adminConnection: PG_ADMIN,
        ...change,
      },
    });
    expect(response.status).toBe(422);
    expectContract("createDatabaseServer", 422, response.body);
    expect((response.body as { issues: { path: string }[] }).issues[0]?.path).toBe(field);
  });

  it("lists servers for support with live database counts", async () => {
    await owner("POST", "/v1/admin/products", {
      body: {
        name: "POS",
        databaseEngine: "postgres",
        modules: [],
        migration: { type: "command", argv: ["m"] },
      },
    });
    const product = (await support("GET", "/v1/admin/products")).body as {
      items: { id: string }[];
    };
    const productId = product.items[0]?.id ?? "";
    const plan = await owner("POST", `/v1/admin/products/${productId}/plans`, {
      body: { name: "B", modules: [] },
    });
    const planId = (plan.body as { id: string }).id;
    const customer = (id: string) =>
      owner("POST", "/v1/admin/customers", {
        body: { id, productId, planId, name: id, hosting: "shared", brand: brandFor(id) },
      });
    await customer("acme");
    await customer("globex");
    await t.db.insert(customerDatabases).values([
      {
        customerId: "acme",
        serverId: pgId,
        engine: "postgres",
        name: "bk_acme",
        connection: t.secrets.encrypt("x", {
          table: "customer_databases",
          column: "connection",
          recordId: "acme",
        }),
        status: "ready",
      },
      {
        customerId: "globex",
        serverId: pgId,
        engine: "postgres",
        name: "bk_globex",
        connection: t.secrets.encrypt("x", {
          table: "customer_databases",
          column: "connection",
          recordId: "globex",
        }),
        status: "dropped",
      },
    ]);

    const list = await support("GET", `${path}?limit=1`);
    expect(list.status).toBe(200);
    expectContract("listDatabaseServers", 200, list.body);
    const first = list.body as { items: Server[]; nextCursor: string | null };
    expect(first.items).toEqual([expect.objectContaining({ id: pgId, databaseCount: 1 })]);
    const second = await support("GET", `${path}?limit=1&cursor=${first.nextCursor ?? ""}`);
    expect((second.body as { items: Server[] }).items[0]).toMatchObject({
      name: "eu-sql-1",
      databaseCount: 0,
    });
    expect(JSON.stringify([first, second.body])).not.toContain("Admin-Secret");
  });

  it("is owner-only for writes", async () => {
    const response = await support("POST", path, {
      body: { name: "x", engine: "postgres", host: "h", adminConnection: PG_ADMIN },
    });
    expect(response.status).toBe(403);
    expectContract("createDatabaseServer", 403, response.body);
  });

  it("renames and replaces the admin connection after a new test", async () => {
    const renamed = await owner("PATCH", `${path}/${pgId}`, { body: { name: "eu-pg-main" } });
    expect(renamed.status).toBe(200);
    expectContract("updateDatabaseServer", 200, renamed.body);
    expect(renamed.body).toMatchObject({ name: "eu-pg-main", databaseCount: 1 });

    const unreachable = await owner("PATCH", `${path}/${pgId}`, {
      body: { adminConnection: "postgres://u:p@unreachable.example/db" },
    });
    expect(unreachable.status).toBe(422);
    const next = "postgres://provisioner:New-Secret3@10.0.0.5:5432/postgres";
    expect(
      (await owner("PATCH", `${path}/${pgId}`, { body: { adminConnection: next } })).status,
    ).toBe(200);
    const [row] = await t.db.select().from(databaseServers).where(eq(databaseServers.id, pgId));
    expect(
      t.secrets.decrypt(row?.adminConnection ?? "", {
        table: "database_servers",
        column: "admin_connection",
        recordId: pgId,
      }),
    ).toBe(next);

    const taken = await owner("PATCH", `${path}/${pgId}`, { body: { name: "eu-sql-1" } });
    expect(taken.status).toBe(422);
    expect((await owner("PATCH", `${path}/${pgId}`, { body: {} })).status).toBe(422);
    const missing = await owner("PATCH", `${path}/${newId("srv")}`, { body: { name: "x" } });
    expect(missing.status).toBe(404);
    expectContract("updateDatabaseServer", 404, missing.body);
  });

  it("audits server changes with the admin connection redacted", async () => {
    const events = await support("GET", "/v1/admin/audit-events?limit=100");
    const items = (events.body as { items: { action: string; changes: unknown }[] }).items.filter(
      (item) => item.action.startsWith("database-server."),
    );
    expect(items.map((item) => item.action)).toEqual([
      "database-server.update",
      "database-server.update",
      "database-server.create",
      "database-server.create",
    ]);
    expect(JSON.stringify(items)).not.toMatch(/Admin-Secret|New-Secret/);
  });

  it("deletes only servers that hold no database and are no product's default", async () => {
    const used = await owner("DELETE", `${path}/${pgId}`);
    expect(used.status).toBe(409);
    expectContract("deleteDatabaseServer", 409, used.body);

    const spare = await owner("POST", path, {
      body: {
        name: "spare",
        engine: "postgres",
        host: "spare.internal",
        adminConnection: PG_ADMIN,
      },
    });
    const spareId = (spare.body as Server).id;
    const product = await owner("POST", "/v1/admin/products", {
      body: {
        name: "Other",
        databaseEngine: "postgres",
        defaultServerId: spareId,
        modules: [],
        migration: { type: "command", argv: ["m"] },
      },
    });
    expect(product.status).toBe(201);
    expect((await owner("DELETE", `${path}/${spareId}`)).status).toBe(409);
    await owner("PATCH", `/v1/admin/products/${(product.body as { id: string }).id}`, {
      body: { defaultServerId: pgId },
      headers: { "if-match": '"v1"' },
    });
    expect((await owner("DELETE", `${path}/${spareId}`)).status).toBe(204);
    const gone = await owner("DELETE", `${path}/${spareId}`);
    expect(gone.status).toBe(404);
  });
});
