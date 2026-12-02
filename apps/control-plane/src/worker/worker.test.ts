import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { auditEvents, customerDatabases, customers, domains, jobs } from "../db/schema";
import type { DatabaseDriver, DatabaseDrivers } from "../drivers/types";
import { newId } from "../ids";
import { brandFor, createTestApp, expectContract, OWNER, SUPPORT } from "../test-app";
import { PGLITE_SETUP_TIMEOUT } from "../test-db";

import { createConnectionLink, type RunInput } from "./runner";
import type { WorkerDependencies } from "./steps";
import { createWorker } from "./worker";

let clock = new Date("2026-12-02T08:00:00Z");
const advance = (ms: number) => {
  clock = new Date(clock.getTime() + ms);
};
let t: Awaited<ReturnType<typeof createTestApp>>;
let owner: Awaited<ReturnType<typeof t.signIn>>;
let support: Awaited<ReturnType<typeof t.signIn>>;
let productId = "";
let seedProductId = "";
let planId = "";
let seedPlanId = "";
let serverId = "";

/** What the fake drivers and migration runner saw. */
const calls: string[] = [];
let migrationFails: Error | undefined;
let onMigrate: (() => Promise<void>) | undefined;

function recordingDriver(engine: "postgres" | "sqlserver"): DatabaseDriver {
  return {
    engine,
    createDatabase: (_server, spec) => {
      calls.push(`create ${spec.name} ${spec.login}`);
      return Promise.resolve();
    },
    dropDatabase: (_server, spec) => {
      calls.push(`drop ${spec.name}`);
      return Promise.resolve();
    },
    connectionString: (server, spec) =>
      `postgres://${spec.login}:${spec.password}@${server.host}:${server.port ?? 5432}/${spec.name}`,
    health: () => Promise.resolve("ok"),
  };
}
const drivers: DatabaseDrivers = {
  postgres: recordingDriver("postgres"),
  sqlserver: recordingDriver("sqlserver"),
};

const fakeMigration = async (_runner: unknown, input: RunInput) => {
  calls.push(
    `${input.seed ? "seed" : "migrate"} ${input.customerId} ${input.release} ${input.connectionString.split("@")[1] ?? ""}`,
  );
  await onMigrate?.();
  if (migrationFails !== undefined) throw migrationFails;
  return "migrated 3 files";
};

let delivered: string[] = [];
const deps = (): WorkerDependencies => ({
  db: t.db,
  secrets: t.secrets,
  drivers,
  now: () => clock,
  runMigration: fakeMigration,
  lookup: () => Promise.resolve(["93.184.216.34"]),
  fetch: (_url, init) => {
    delivered.push(JSON.parse(String(init?.body)).type as string);
    return Promise.resolve(new Response(null, { status: 204 }));
  },
});
const worker = () => createWorker(deps(), { id: "test-worker" });

const createCustomer = async (id: string, extra: Record<string, unknown> = {}) => {
  const response = await owner("POST", "/v1/admin/customers", {
    body: {
      id,
      productId,
      planId,
      name: id,
      hosting: "shared",
      brand: brandFor(id),
      domains: [{ hostname: `${id}.example.com`, primary: true }],
      ...extra,
    },
  });
  expect(response.status).toBe(201);
};
const jobOf = async (customerId: string, kind = "provision") =>
  (
    await t.db
      .select()
      .from(jobs)
      .where(and(eq(jobs.customerId, customerId), eq(jobs.kind, kind)))
      .orderBy(jobs.id)
  ).at(-1);
const customerOf = async (id: string) =>
  (await t.db.select().from(customers).where(eq(customers.id, id)))[0];

beforeAll(async () => {
  t = await createTestApp({ now: () => clock, drivers });
  owner = await t.signIn(OWNER);
  support = await t.signIn(SUPPORT);
  const server = await owner("POST", "/v1/admin/database-servers", {
    body: {
      name: "pg-1",
      engine: "postgres",
      host: "db.internal",
      port: 5441,
      adminConnection: "postgres://provisioner:Admin-pw1@10.0.0.5/postgres",
    },
  });
  serverId = (server.body as { id: string }).id;
  const product = (name: string, seed: boolean, defaultServerId?: string) =>
    owner("POST", "/v1/admin/products", {
      body: {
        name,
        databaseEngine: "postgres",
        modules: [],
        migration: { type: "command", argv: ["./migrate"], seed },
        ...(defaultServerId === undefined ? {} : { defaultServerId }),
      },
    }).then((response) => (response.body as { id: string }).id);
  productId = await product("POS", false, serverId);
  seedProductId = await product("Seeded", true);
  const plan = (product: string) =>
    owner("POST", `/v1/admin/products/${product}/plans`, { body: { name: "B", modules: [] } }).then(
      (response) => (response.body as { id: string }).id,
    );
  planId = await plan(productId);
  seedPlanId = await plan(seedProductId);
  await owner("POST", "/v1/admin/webhooks", {
    body: {
      url: "https://hooks.example.com/bk",
      events: ["customer.activated", "provisioning.failed", "customer.deleted"],
    },
  });
}, PGLITE_SETUP_TIMEOUT);
afterAll(() => t.close());

describe("provisioning", () => {
  it("creates the database, stores the connection, migrates and activates", async () => {
    await createCustomer("acme");
    calls.length = 0;
    const outcomes = await worker().tick();
    expect(outcomes).toEqual([
      { id: (await jobOf("acme"))?.id, kind: "provision", outcome: "succeeded" },
    ]);
    expect(calls).toEqual([
      "create bk_acme bk_acme_app",
      "migrate acme initial db.internal:5441/bk_acme",
    ]);

    const job = await jobOf("acme");
    expect(job?.status).toBe("succeeded");
    expect(job?.steps.map((step) => `${step.name}:${step.status}`)).toEqual([
      "create-database:succeeded",
      "store-connection:succeeded",
      "migrate:succeeded",
      "seed:skipped",
      "activate:succeeded",
      "request-deployment:skipped",
    ]);
    expect(job?.steps[2]?.output).toBe("migrated 3 files");

    expect((await customerOf("acme"))?.status).toBe("active");
    const [database] = await t.db
      .select()
      .from(customerDatabases)
      .where(eq(customerDatabases.customerId, "acme"));
    expect(database).toMatchObject({
      serverId,
      name: "bk_acme",
      login: "bk_acme_app",
      status: "ready",
      schemaRelease: "initial",
      connectionVersion: 1,
    });
    expect(database?.connection).toMatch(/^v1:test:/);

    const audit = await t.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.action, "customer.activate"));
    expect(audit[0]).toMatchObject({ actorType: "system", actorId: null, targetId: "acme" });

    // The activation event is queued, and the next tick delivers it.
    delivered = [];
    const next = await worker().tick();
    expect(next.map((entry) => `${entry.kind}:${entry.outcome}`)).toEqual([
      "deliver-webhook:delivered",
    ]);
    expect(delivered).toEqual(["customer.activated"]);
  });

  it("shows progress in the jobs API", async () => {
    const job = await jobOf("acme");
    const response = await support("GET", `/v1/admin/jobs/${job?.id ?? ""}`);
    expect(response.status).toBe(200);
    expectContract("getJob", 200, response.body);
    const list = await support("GET", "/v1/admin/jobs?customerId=acme&status=succeeded");
    expectContract("listJobs", 200, list.body);
    expect((list.body as { items: { id: string }[] }).items.map((item) => item.id)).toEqual([
      job?.id,
    ]);
    expect((await support("GET", `/v1/admin/jobs/${newId("job")}`)).status).toBe(404);
  });

  it("uses the customer's own database and runs the seed when the product seeds", async () => {
    await createCustomer("solo", { productId: seedProductId, planId: seedPlanId, domains: [] });
    await owner("PUT", "/v1/admin/customers/solo/database", {
      body: { engine: "postgres", connectionString: "postgres://own:Own-pw9@own.example.com/solo" },
    });
    calls.length = 0;
    await worker().tick();
    expect(calls).toEqual([
      "migrate solo initial own.example.com/solo",
      "seed solo initial own.example.com/solo",
    ]);
    const job = await jobOf("solo");
    expect(job?.steps.map((step) => step.status)).toEqual([
      "skipped",
      "skipped",
      "succeeded",
      "succeeded",
      "succeeded",
      "skipped",
    ]);
    expect((await customerOf("solo"))?.status).toBe("active");
  });

  it("retries a failing step with backoff, keeping finished steps", async () => {
    await createCustomer("globex");
    migrationFails = new Error("connection reset");
    calls.length = 0;
    expect((await worker().tick())[0]?.outcome).toBe("retry");
    let job = await jobOf("globex");
    expect(job).toMatchObject({ status: "queued", attempts: 1, error: "connection reset" });
    expect(job?.runAfter).toEqual(new Date(clock.getTime() + 30_000));
    expect(job?.steps.map((step) => step.status)).toEqual([
      "succeeded",
      "succeeded",
      "failed",
      "pending",
      "pending",
      "pending",
    ]);
    // Not due yet.
    expect(await worker().tick()).toEqual([]);

    migrationFails = undefined;
    advance(30_000);
    calls.length = 0;
    expect((await worker().tick())[0]?.outcome).toBe("succeeded");
    // The database is not created again: only the migration ran.
    expect(calls).toEqual(["migrate globex initial db.internal:5441/bk_globex"]);
    job = await jobOf("globex");
    expect(job).toMatchObject({ status: "succeeded", attempts: 1, error: null });
  });

  it("re-creates the database when its new password was never stored", async () => {
    await createCustomer("initech");
    const job = await jobOf("initech");
    // As if a worker died after create-database: the password it made is gone.
    await t.db
      .update(jobs)
      .set({
        steps: [
          {
            name: "create-database",
            status: "succeeded",
            startedAt: null,
            finishedAt: null,
            output: null,
          },
          {
            name: "store-connection",
            status: "pending",
            startedAt: null,
            finishedAt: null,
            output: null,
          },
        ],
      })
      .where(eq(jobs.id, job?.id ?? ""));
    calls.length = 0;
    await worker().tick();
    expect(calls[0]).toBe("create bk_initech bk_initech_app");
    expect((await customerOf("initech"))?.status).toBe("active");
  });

  it("fails after five attempts and tells webhooks", async () => {
    await createCustomer("umbrella");
    migrationFails = new Error("still broken");
    let outcome: string | undefined;
    for (let attempt = 1; attempt <= 5; attempt++) {
      outcome = (await worker().tick())[0]?.outcome;
      advance(16 * 60_000);
    }
    migrationFails = undefined;
    expect(outcome).toBe("failed");
    expect(await jobOf("umbrella")).toMatchObject({
      status: "failed",
      attempts: 5,
      error: "still broken",
    });
    expect((await customerOf("umbrella"))?.status).toBe("failed");
    delivered = [];
    await worker().tick();
    expect(delivered).toEqual(["provisioning.failed"]);
  });

  it("fails at once without a server, and resumes after one is set", async () => {
    await createCustomer("hooli", { productId: seedProductId, planId: seedPlanId, domains: [] });
    expect((await worker().tick())[0]?.outcome).toBe("failed");
    const job = await jobOf("hooli");
    expect(job).toMatchObject({ status: "failed", attempts: 1 });
    expect(job?.error).toMatch(/No database server/);
    await worker().tick(); // provisioning.failed delivery

    const early = await support("POST", `/v1/admin/jobs/${job?.id ?? ""}/resume`);
    expect(early.status).toBe(403);
    await owner("PATCH", `/v1/admin/products/${seedProductId}`, {
      body: { defaultServerId: serverId },
      headers: { "if-match": '"v1"' },
    });
    const resumed = await owner("POST", `/v1/admin/jobs/${job?.id ?? ""}/resume`);
    expect(resumed.status).toBe(202);
    expectContract("resumeJob", 202, resumed.body);
    expect(resumed.body).toMatchObject({ status: "queued", attempts: 0, error: null });
    expect((await customerOf("hooli"))?.status).toBe("provisioning");
    expect((await worker().tick())[0]?.outcome).toBe("succeeded");
    expect((await customerOf("hooli"))?.status).toBe("active");

    const again = await owner("POST", `/v1/admin/jobs/${job?.id ?? ""}/resume`);
    expect(again.status).toBe(409);
    expectContract("resumeJob", 409, again.body);
  });

  it("cancels a queued job at once and a running one after its step", async () => {
    await createCustomer("queued-co");
    const queued = await jobOf("queued-co");
    const cancelled = await owner("POST", `/v1/admin/jobs/${queued?.id ?? ""}/cancel`);
    expect(cancelled.status).toBe(202);
    expectContract("cancelJob", 202, cancelled.body);
    expect(cancelled.body).toMatchObject({ status: "cancelled" });
    expect((await customerOf("queued-co"))?.status).toBe("failed");
    expect((await worker().tick()).filter((entry) => entry.kind === "provision")).toEqual([]);
    expect((await owner("POST", `/v1/admin/jobs/${queued?.id ?? ""}/cancel`)).status).toBe(409);

    await createCustomer("running-co");
    const running = await jobOf("running-co");
    onMigrate = async () => {
      onMigrate = undefined;
      const response = await owner("POST", `/v1/admin/jobs/${running?.id ?? ""}/cancel`);
      expect(response.body).toMatchObject({ status: "cancelled", finishedAt: null });
    };
    expect((await worker().tick())[0]?.outcome).toBe("cancelled");
    const after = await jobOf("running-co");
    expect(after?.status).toBe("cancelled");
    expect(after?.finishedAt).toEqual(clock);
    expect(after?.steps.map((step) => step.status)).toEqual([
      "succeeded",
      "succeeded",
      "succeeded",
      "pending",
      "pending",
      "pending",
    ]);
    expect((await customerOf("running-co"))?.status).toBe("failed");

    // Retry provisioning starts a new job that picks up from the stored database.
    expect((await owner("POST", "/v1/admin/customers/running-co/retry-provisioning")).status).toBe(
      202,
    );
    calls.length = 0;
    await worker().tick();
    expect(calls).toEqual(["migrate running-co initial db.internal:5441/bk_running_co"]);
    expect((await customerOf("running-co"))?.status).toBe("active");
  });

  it("finishes a job whose customer is no longer provisioning", async () => {
    await createCustomer("stale-co");
    await t.db.update(customers).set({ status: "active" }).where(eq(customers.id, "stale-co"));
    const outcomes = await worker().tick();
    expect(outcomes.find((entry) => entry.kind === "provision")?.outcome).toBe("failed");
    expect((await jobOf("stale-co"))?.error).toBe("The customer is active, not provisioning.");
  });

  it("gives jobs of a vanished worker to another one, and leaves other kinds queued", async () => {
    await createCustomer("lost-co");
    const job = await jobOf("lost-co");
    await t.db
      .update(jobs)
      .set({
        status: "running",
        lockedBy: "dead-worker",
        lockedAt: new Date(clock.getTime() - 16 * 60_000),
      })
      .where(eq(jobs.id, job?.id ?? ""));
    // suspend jobs have no handler yet.
    const migrate = newId("job");
    await t.db.insert(jobs).values({
      id: migrate,
      kind: "suspend",
      productId,
      customerId: null,
      runAfter: clock,
    });
    expect((await worker().tick()).map((entry) => entry.id)).toEqual([job?.id]);
    expect((await jobOf("lost-co"))?.status).toBe("succeeded");
    const [other] = await t.db.select().from(jobs).where(eq(jobs.id, migrate));
    expect(other?.status).toBe("queued");
    await t.db.delete(jobs).where(eq(jobs.id, migrate));
  });
});

describe("purge after deletion", () => {
  // The clock jumps past the grace period, beyond any session's lifetime.
  beforeEach(async () => {
    owner = await t.signIn(OWNER);
    support = await t.signIn(SUPPORT);
  });

  it("drops the database after the grace period and deletes the customer", async () => {
    await owner("POST", "/v1/admin/customers/acme/suspend", { body: {} });
    const deleting = await owner("POST", "/v1/admin/customers/acme/delete", {
      body: { confirm: "acme" },
    });
    expect(deleting.status).toBe(202);
    await worker().tick(); // nothing due yet (webhooks only)
    expect((await jobOf("acme", "delete"))?.status).toBe("queued");

    advance(31 * 24 * 60 * 60_000);
    calls.length = 0;
    delivered = [];
    const outcomes = await worker().tick();
    expect(outcomes.map((entry) => `${entry.kind}:${entry.outcome}`)).toEqual(["delete:succeeded"]);
    expect(calls).toEqual(["drop bk_acme"]);
    expect((await customerOf("acme"))?.status).toBe("deleted");
    expect((await customerOf("acme"))?.deleteAfter).toBeNull();
    expect(await t.db.select().from(domains).where(eq(domains.customerId, "acme"))).toEqual([]);
    const [database] = await t.db
      .select()
      .from(customerDatabases)
      .where(eq(customerDatabases.customerId, "acme"));
    expect(database?.status).toBe("dropped");
    await worker().tick();
    expect(delivered).toEqual(["customer.deleted"]);
  });

  it("forgets but keeps an owner's own database", async () => {
    await owner("POST", "/v1/admin/customers/solo/suspend", { body: {} });
    await owner("POST", "/v1/admin/customers/solo/delete", { body: { confirm: "solo" } });
    advance(31 * 24 * 60 * 60_000);
    calls.length = 0;
    await worker().tick();
    expect(calls).toEqual([]);
    const job = await jobOf("solo", "delete");
    expect(job?.steps[0]).toMatchObject({ name: "drop-database", status: "skipped" });
    expect((await customerOf("solo"))?.status).toBe("deleted");
  });

  it("leaves a customer that is no longer deleting", async () => {
    await owner("POST", "/v1/admin/customers/globex/suspend", { body: {} });
    await owner("POST", "/v1/admin/customers/globex/delete", { body: { confirm: "globex" } });
    await t.db
      .update(customers)
      .set({ status: "suspended", deleteAfter: null })
      .where(eq(customers.id, "globex"));
    advance(31 * 24 * 60 * 60_000);
    await worker().tick();
    const job = await jobOf("globex", "delete");
    expect(job).toMatchObject({ status: "succeeded" });
    expect(job?.steps[0]).toMatchObject({ name: "check-customer", status: "skipped" });
    expect((await customerOf("globex"))?.status).toBe("suspended");
  });
});

describe("worker loop", () => {
  beforeEach(async () => {
    owner = await t.signIn(OWNER);
    support = await t.signIn(SUPPORT);
  });

  it("runs until stopped", async () => {
    await createCustomer("loop-co");
    const loop = createWorker(deps(), { pollMs: 5 });
    loop.start();
    for (let i = 0; i < 200 && (await customerOf("loop-co"))?.status !== "active"; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    await loop.stop();
    expect((await customerOf("loop-co"))?.status).toBe("active");
    expect(loop.id).toMatch(/:\d+$/);
  });
});

describe("one-time connection links", () => {
  it("hands out the connection once, within five minutes", async () => {
    const job = await jobOf("hooli");
    const token = await createConnectionLink(
      t.db,
      { customerId: "hooli", jobId: job?.id ?? "" },
      clock,
    );
    const first = await t.call("GET", `/v1/one-time/connections/${token}`);
    expect(first.status).toBe(200);
    expectContract("getOneTimeConnection", 200, first.body);
    expect(first.headers.get("cache-control")).toBe("no-store");
    expect((first.body as { connectionString: string }).connectionString).toMatch(
      /^postgres:\/\/bk_hooli_app:/,
    );
    expect((await t.call("GET", `/v1/one-time/connections/${token}`)).status).toBe(404);

    const late = await createConnectionLink(
      t.db,
      { customerId: "hooli", jobId: job?.id ?? "" },
      clock,
    );
    advance(5 * 60_000 + 1);
    const expired = await t.call("GET", `/v1/one-time/connections/${late}`);
    expect(expired.status).toBe(404);
    expectContract("getOneTimeConnection", 404, expired.body);
    expect((await t.call("GET", "/v1/one-time/connections/unknown")).status).toBe(404);
  });

  it("is what the webhook runner sends, never the connection itself", async () => {
    const { runMigration } = await import("./runner");
    const job = await jobOf("hooli");
    let sent: Record<string, unknown> = {};
    const output = await runMigration(
      { type: "webhook", url: "https://pos.example.com/migrate" },
      {
        customerId: "hooli",
        jobId: job?.id ?? "",
        release: "2026.12.1",
        connectionString: "postgres://u:Webhook-pw7@h/d",
        seed: false,
      },
      {
        db: t.db,
        now: () => clock,
        publicUrl: "https://cp.example.com",
        lookup: () => Promise.resolve(["93.184.216.34"]),
        fetch: (_url, init) => {
          sent = JSON.parse(String(init?.body)) as Record<string, unknown>;
          return Promise.resolve(new Response("ok Webhook-pw7", { status: 200 }));
        },
      },
    );
    expect(output).toBe("ok [redacted]");
    expect(sent).toMatchObject({ customerId: "hooli", release: "2026.12.1", seed: false });
    expect(String(sent["connectionUrl"])).toMatch(
      /^https:\/\/cp\.example\.com\/v1\/one-time\/connections\/[A-Za-z0-9_-]{43}$/,
    );
    expect(JSON.stringify(sent)).not.toContain("Webhook-pw7");

    const failing = runMigration(
      { type: "webhook", url: "https://pos.example.com/migrate" },
      {
        customerId: "hooli",
        jobId: job?.id ?? "",
        release: "r",
        connectionString: "postgres://u:p@h/d",
        seed: false,
      },
      {
        db: t.db,
        now: () => clock,
        publicUrl: "https://cp.example.com",
        lookup: () => Promise.resolve(["93.184.216.34"]),
        fetch: () => Promise.resolve(new Response("boom", { status: 500 })),
      },
    );
    await expect(failing).rejects.toThrow(/answered 500/);
  });
});

describe("jobs API", () => {
  it("lists newest first with cursor and filters, and counts fleet children", async () => {
    const first = await support("GET", "/v1/admin/jobs?limit=2");
    const page1 = first.body as { items: { id: string }[]; nextCursor: string | null };
    expect(page1.items).toHaveLength(2);
    expect((page1.items[0]?.id ?? "") > (page1.items[1]?.id ?? "")).toBe(true);
    const second = await support("GET", `/v1/admin/jobs?limit=2&cursor=${page1.nextCursor ?? ""}`);
    expect((second.body as { items: { id: string }[] }).items[0]?.id).not.toBe(page1.items[0]?.id);
    expect((await support("GET", "/v1/admin/jobs?status=nope")).status).toBe(422);

    const parent = newId("job");
    await t.db.insert(jobs).values([
      { id: parent, kind: "fleet-migrate", productId, status: "paused" },
      { id: newId("job"), kind: "migrate", productId, parentId: parent, status: "succeeded" },
      { id: newId("job"), kind: "migrate", productId, parentId: parent, status: "failed" },
      { id: newId("job"), kind: "migrate", productId, parentId: parent, status: "cancelled" },
    ]);
    const fleet = await support("GET", `/v1/admin/jobs/${parent}`);
    expectContract("getJob", 200, fleet.body);
    expect((fleet.body as { children: unknown }).children).toEqual({
      total: 3,
      succeeded: 1,
      failed: 1,
      running: 0,
      queued: 0,
    });
    const children = await support("GET", `/v1/admin/jobs?parentId=${parent}`);
    expect((children.body as { items: unknown[] }).items).toHaveLength(3);
    // A paused job without a customer resumes too.
    expect((await owner("POST", `/v1/admin/jobs/${parent}/resume`)).status).toBe(202);
    expect((await owner("POST", `/v1/admin/jobs/${parent}/cancel`)).status).toBe(202);
  });
});
