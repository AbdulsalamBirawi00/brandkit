import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { newId } from "../ids";
import { CIPHERTEXT, createTestDatabase, PGLITE_SETUP_TIMEOUT } from "../test-db";
import {
  admins,
  auditEvents,
  customerDatabases,
  customers,
  databaseServers,
  domains,
  instances,
  jobs,
  plans,
  products,
  serviceTokens,
  webhooks,
} from "./schema";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
const db = () => database.db;

const productId = newId("prd");
const planId = newId("pln");

/** Postgres error code of a failed statement (23505 unique, 23514 check, 23503 FK, P0001 raise). */
async function pgError(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    const cause = (error as { cause?: { code?: string }; code?: string }).cause ?? error;
    return (cause as { code?: string }).code;
  }
}

const customer = (id: string, overrides: Partial<typeof customers.$inferInsert> = {}) =>
  db()
    .insert(customers)
    .values({
      id,
      productId,
      planId,
      name: id,
      hosting: "shared",
      brand: { id, company: { name: id } },
      ...overrides,
    });

beforeAll(async () => {
  database = await createTestDatabase();
  await db()
    .insert(products)
    .values({
      id: productId,
      name: "POS",
      databaseEngine: "postgres",
      modules: [{ key: "kitchen", label: "Kitchen display" }],
      migration: { type: "command", argv: ["./migrate", "${DATABASE_URL}"] },
    });
  await db()
    .insert(plans)
    .values({
      id: planId,
      productId,
      name: "Basic",
      modules: ["kitchen"],
      limits: { maxBranches: 2 },
    });
}, PGLITE_SETUP_TIMEOUT);
afterAll(() => database.close());

describe("migrations", () => {
  it("create every table", async () => {
    const { rows } = (await db().execute(
      sql`select table_name from information_schema.tables where table_schema = 'public' order by 1`,
    )) as unknown as { rows: { table_name: string }[] };
    expect(rows.map((row) => row.table_name)).toEqual([
      "admins",
      "audit_events",
      "customer_databases",
      "customers",
      "database_servers",
      "domains",
      "instances",
      "jobs",
      "one_time_links",
      "plans",
      "products",
      "service_tokens",
      "sessions",
      "webhooks",
    ]);
  });
});

describe("customers", () => {
  it("stores a customer with defaults", async () => {
    await customer("acme");
    const [row] = await db().select().from(customers).where(eq(customers.id, "acme"));
    expect(row).toMatchObject({
      status: "provisioning",
      moduleOverrides: { add: [], remove: [] },
      metadata: {},
      version: 1,
    });
  });

  it.each(["Acme", "acme_pos", "-acme", "acme.com", "a".repeat(64)])(
    "refuses the customer ID %s (brand-ID pattern)",
    async (id) => {
      expect(await pgError(customer(id))).toBe("23514");
    },
  );

  it("refuses unknown statuses and hosting modes", async () => {
    expect(await pgError(customer("bad-status", { status: "paused" }))).toBe("23514");
    expect(await pgError(customer("bad-hosting", { hosting: "cloud" }))).toBe("23514");
  });

  it("needs deleteAfter exactly while deleting", async () => {
    expect(await pgError(customer("deleting-no-date", { status: "deleting" }))).toBe("23514");
    expect(
      await pgError(customer("active-with-date", { status: "active", deleteAfter: new Date() })),
    ).toBe("23514");
    await customer("deleting-ok", { status: "deleting", deleteAfter: new Date() });
  });

  it("needs an existing product and plan", async () => {
    expect(await pgError(customer("orphan", { planId: newId("pln") }))).toBe("23503");
  });
});

describe("domains", () => {
  beforeEach(async () => {
    await db().delete(domains);
  });

  it("gives each hostname to one customer only", async () => {
    await customer("nova").onConflictDoNothing();
    await db().insert(domains).values({ hostname: "pos.acme.com", customerId: "acme" });
    expect(
      await pgError(db().insert(domains).values({ hostname: "pos.acme.com", customerId: "nova" })),
    ).toBe("23505");
  });

  it("allows one primary hostname per customer", async () => {
    await db()
      .insert(domains)
      .values({ hostname: "a.acme.com", customerId: "acme", primary: true });
    await db().insert(domains).values({ hostname: "b.acme.com", customerId: "acme" });
    expect(
      await pgError(
        db().insert(domains).values({ hostname: "c.acme.com", customerId: "acme", primary: true }),
      ),
    ).toBe("23505");
  });

  it.each(["POS.acme.com", "pos..acme.com", "-pos.acme.com", "pos.acme.com.", "pos_acme.com"])(
    "refuses the hostname %s",
    async (hostname) => {
      expect(await pgError(db().insert(domains).values({ hostname, customerId: "acme" }))).toBe(
        "23514",
      );
    },
  );
});

describe("secrets are stored encrypted", () => {
  it("refuses a plaintext customer connection string", async () => {
    const values = { customerId: "acme", engine: "postgres", name: "bk_acme" };
    expect(
      await pgError(
        db()
          .insert(customerDatabases)
          .values({ ...values, connection: "postgres://bk_acme_app:secret@db/bk_acme" }),
      ),
    ).toBe("23514");
    await db()
      .insert(customerDatabases)
      .values({ ...values, connection: CIPHERTEXT });
  });

  it("refuses plaintext server credentials and webhook secrets", async () => {
    expect(
      await pgError(
        db()
          .insert(databaseServers)
          .values({
            id: newId("srv"),
            name: "main",
            engine: "postgres",
            host: "db",
            adminConnection: "postgres://postgres:postgres@db",
          }),
      ),
    ).toBe("23514");
    expect(
      await pgError(
        db()
          .insert(webhooks)
          .values({
            id: newId("whk"),
            url: "https://hooks.example.com",
            events: ["customer.created"],
            secret: "plain",
          }),
      ),
    ).toBe("23514");
  });

  it("accepts only https webhooks", async () => {
    expect(
      await pgError(
        db()
          .insert(webhooks)
          .values({
            id: newId("whk"),
            url: "http://hooks.example.com",
            events: ["customer.created"],
            secret: CIPHERTEXT,
          }),
      ),
    ).toBe("23514");
  });
});

describe("instances and tokens", () => {
  it("ties dedicated instances to exactly one customer and shared ones to none", async () => {
    const base = { productId, name: "x" };
    expect(
      await pgError(
        db()
          .insert(instances)
          .values({ ...base, id: newId("ins"), kind: "dedicated" }),
      ),
    ).toBe("23514");
    expect(
      await pgError(
        db()
          .insert(instances)
          .values({ ...base, id: newId("ins"), kind: "shared", customerId: "acme" }),
      ),
    ).toBe("23514");
    await db()
      .insert(instances)
      .values({ ...base, id: newId("ins"), kind: "dedicated", customerId: "acme" });
    expect(
      await pgError(
        db()
          .insert(instances)
          .values({ ...base, id: newId("ins"), kind: "dedicated", customerId: "acme" }),
      ),
    ).toBe("23505");
  });

  it("stores only hashes and known scopes for service tokens", async () => {
    const instanceId = newId("ins");
    await db().insert(instances).values({ id: instanceId, productId, kind: "shared", name: "eu" });
    const token = (scopes: string[], secretHash = "a".repeat(64)) =>
      db()
        .insert(serviceTokens)
        .values({ id: newId("tok"), instanceId, scopes, secretHash });
    expect(await pgError(token(["runtime:admin"]))).toBe("23514");
    expect(await pgError(token([]))).toBe("23514");
    expect(await pgError(token(["runtime:resolve"], "bkst_plaintext"))).toBe("23514");
    await token(["runtime:resolve", "runtime:connection"]);
  });
});

describe("admins", () => {
  it("keeps emails unique regardless of case and stores only argon2id hashes", async () => {
    const admin = (email: string, passwordHash = "$argon2id$v=19$m=65536,t=3,p=1$abc$def") =>
      db()
        .insert(admins)
        .values({ id: newId("adm"), email, passwordHash, role: "owner" });
    await admin("Owner@Example.com");
    expect(await pgError(admin("owner@example.com"))).toBe("23505");
    expect(await pgError(admin("other@example.com", "hunter2"))).toBe("23514");
  });
});

describe("jobs", () => {
  it("allows one open job per customer", async () => {
    const job = (status: string) =>
      db()
        .insert(jobs)
        .values({ id: newId("job"), kind: "provision", productId, customerId: "acme", status });
    await job("succeeded");
    await job("queued");
    expect(await pgError(job("running"))).toBe("23505");
    await db().update(jobs).set({ status: "failed" }).where(eq(jobs.customerId, "acme"));
    await job("paused");
  });

  it("refuses unknown kinds", async () => {
    expect(
      await pgError(
        db()
          .insert(jobs)
          .values({ id: newId("job"), kind: "reboot", productId }),
      ),
    ).toBe("23514");
  });
});

describe("audit events", () => {
  it("are append-only", async () => {
    const id = newId("evt");
    await db().insert(auditEvents).values({
      id,
      actorType: "system",
      action: "customer.create",
      targetType: "customer",
      targetId: "acme",
    });
    expect(
      await pgError(db().update(auditEvents).set({ action: "x" }).where(eq(auditEvents.id, id))),
    ).toBe("P0001");
    expect(await pgError(db().delete(auditEvents).where(eq(auditEvents.id, id)))).toBe("P0001");
    expect(await db().select().from(auditEvents)).toHaveLength(1);
  });
});
