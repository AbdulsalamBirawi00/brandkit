import { and, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { auditEvents, customerDatabases, customers, jobs } from "../db/schema";
import { newId } from "../ids";
import { brandFor, createTestApp, expectContract, fakeDrivers, OWNER, SUPPORT } from "../test-app";
import { PGLITE_SETUP_TIMEOUT } from "../test-db";

import { FLEET_POLL_MS, fleetMigrate, fleetParams } from "./fleet";
import type { RunInput } from "./runner";
import type { WorkerDependencies } from "./steps";
import { createWorker } from "./worker";

let clock = new Date("2026-12-03T08:00:00Z");
const advance = (ms: number) => {
  clock = new Date(clock.getTime() + ms);
};
let t: Awaited<ReturnType<typeof createTestApp>>;
let owner: Awaited<ReturnType<typeof t.signIn>>;
let support: Awaited<ReturnType<typeof t.signIn>>;
let productId = "";
let emptyProductId = "";
let planId = "";

/** `migrate <customer> <release>` per run of the product's migration. */
const calls: string[] = [];
const failFor = new Set<string>();
/** Runs at most this many migrations at once, checked by the fake runner. */
let peak = 0;
let delivered: { type: string; data: unknown }[] = [];

const drivers = fakeDrivers();
const deps = (): WorkerDependencies => ({
  db: t.db,
  secrets: t.secrets,
  drivers,
  now: () => clock,
  runMigration: async (_runner: unknown, input: RunInput) => {
    calls.push(`migrate ${input.customerId} ${input.release}`);
    const running = await t.db
      .select({ id: jobs.id })
      .from(jobs)
      .where(and(eq(jobs.kind, "migrate"), eq(jobs.status, "running")));
    peak = Math.max(peak, running.length);
    if (failFor.has(input.customerId)) throw new Error(`boom in ${input.customerId}`);
    return "ok";
  },
  lookup: () => Promise.resolve(["93.184.216.34"]),
  fetch: (_url, init) => {
    delivered.push(JSON.parse(String(init?.body)) as { type: string; data: unknown });
    return Promise.resolve(new Response(null, { status: 204 }));
  },
});
const worker = () => createWorker(deps(), { id: "fleet-worker", batchSize: 20 });

/** Ticks (moving the clock past every backoff) until no job of `kind` is open. */
async function drain(kind = "fleet-migrate", limit = 60) {
  const outcomes: string[] = [];
  for (let round = 0; round < limit; round++) {
    const ticked = await worker().tick();
    outcomes.push(...ticked.map((entry) => `${entry.kind}:${entry.outcome}`));
    const open = await t.db
      .select({ id: jobs.id })
      .from(jobs)
      .where(and(eq(jobs.kind, kind), eq(jobs.status, "queued")));
    if (open.length === 0 && ticked.length === 0) break;
    advance(16 * 60_000);
  }
  return outcomes;
}

const parentOf = async (id: string) => (await t.db.select().from(jobs).where(eq(jobs.id, id)))[0];
const childrenOf = async (id: string) =>
  t.db.select().from(jobs).where(eq(jobs.parentId, id)).orderBy(jobs.customerId);
const releaseOf = async (customerId: string) =>
  (
    await t.db
      .select({ release: customerDatabases.schemaRelease })
      .from(customerDatabases)
      .where(eq(customerDatabases.customerId, customerId))
  )[0]?.release;

const start = (body: Record<string, unknown>, product = productId) =>
  owner("POST", `/v1/admin/products/${product}/migrations`, { body });

beforeAll(async () => {
  t = await createTestApp({ now: () => clock, drivers });
  owner = await t.signIn(OWNER);
  support = await t.signIn(SUPPORT);
  const server = await owner("POST", "/v1/admin/database-servers", {
    body: {
      name: "pg-fleet",
      engine: "postgres",
      host: "db.internal",
      adminConnection: "postgres://provisioner:Admin-pw1@10.0.0.5/postgres",
    },
  });
  const serverId = (server.body as { id: string }).id;
  const product = (name: string) =>
    owner("POST", "/v1/admin/products", {
      body: {
        name,
        databaseEngine: "postgres",
        modules: [],
        migration: { type: "command", argv: ["./migrate"] },
        defaultServerId: serverId,
      },
    }).then((response) => (response.body as { id: string }).id);
  productId = await product("POS");
  emptyProductId = await product("Empty");
  planId = await owner("POST", `/v1/admin/products/${productId}/plans`, {
    body: { name: "B", modules: [] },
  }).then((response) => (response.body as { id: string }).id);
  await owner("POST", "/v1/admin/webhooks", {
    body: { url: "https://hooks.example.com/bk", events: ["migration.finished"] },
  });
  for (const id of ["c1", "c2", "c3", "c4", "c5"]) {
    const created = await owner("POST", "/v1/admin/customers", {
      body: {
        id,
        productId,
        planId,
        name: id,
        hosting: "shared",
        brand: brandFor(id),
        domains: [{ hostname: `${id}.example.com`, primary: true }],
      },
    });
    expect(created.status).toBe(201);
  }
  await drain("provision");
  // c4 is suspended (still migrated); c5 is deleting (left out).
  for (const id of ["c4", "c5"]) {
    expect((await owner("POST", `/v1/admin/customers/${id}/suspend`, { body: {} })).status).toBe(
      200,
    );
  }
  expect(
    (await owner("POST", "/v1/admin/customers/c5/delete", { body: { confirm: "c5" } })).status,
  ).toBe(202);
  calls.length = 0;
}, PGLITE_SETUP_TIMEOUT);
afterAll(() => t.close());
// `drain` moves the clock by hours, past the admin session's idle timeout.
beforeEach(async () => {
  owner = await t.signIn(OWNER);
  support = await t.signIn(SUPPORT);
});

describe("starting a fleet migration", () => {
  it("is for owners only and validates the body", async () => {
    const denied = await support("POST", `/v1/admin/products/${productId}/migrations`, {
      body: { release: "2.0.0" },
    });
    expect(denied.status).toBe(403);
    const invalid = await start({ release: "bad release", batchSize: 0 });
    expect(invalid.status).toBe(422);
    expectContract("startFleetMigration", 422, invalid.body);
  });

  it("refuses customers that are unknown or not active or suspended", async () => {
    const response = await start({ release: "2.0.0", customerIds: ["c1", "nope", "c5"] });
    expect(response.status).toBe(422);
    expect((response.body as { issues: { path: string; message: string }[] }).issues).toMatchObject(
      [
        { path: "customerIds.1", message: "No customer of this product has this ID" },
        { path: "customerIds.2", message: expect.stringContaining("deleting") as string },
      ],
    );
  });

  it("refuses a product without customers to migrate", async () => {
    const response = await start({ release: "2.0.0" }, emptyProductId);
    expect(response.status).toBe(409);
    expectContract("startFleetMigration", 409, response.body);
  });

  it("refuses customers that have an open job", async () => {
    const at = clock;
    const busy = newId("job", at.getTime());
    await t.db.insert(jobs).values({
      id: busy,
      kind: "switch-hosting",
      productId,
      customerId: "c2",
      runAfter: new Date(at.getTime() + 365 * 24 * 3_600_000),
      createdAt: at,
    });
    const response = await start({ release: "2.0.0" });
    expect(response.status).toBe(409);
    expect((response.body as { detail: string }).detail).toContain("c2");
    await t.db.delete(jobs).where(eq(jobs.id, busy));
  });
});

describe("running a fleet migration", () => {
  let fleetId = "";

  it("creates one waiting child per active or suspended customer", async () => {
    const response = await start({ release: "2.0.0", batchSize: 2 });
    expect(response.status).toBe(202);
    expectContract("startFleetMigration", 202, response.body);
    fleetId = (response.body as { id: string }).id;
    expect(response.body).toMatchObject({
      kind: "fleet-migrate",
      status: "queued",
      release: "2.0.0",
      children: { total: 4, queued: 4, running: 0, succeeded: 0, failed: 0 },
    });
    const children = await childrenOf(fleetId);
    expect(children.map((child) => `${child.customerId}:${child.kind}:${child.status}`)).toEqual([
      "c1:migrate:paused",
      "c2:migrate:paused",
      "c3:migrate:paused",
      "c4:migrate:paused",
    ]);
    const [audit] = await t.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.action, "fleet-migration.start"));
    expect(audit).toMatchObject({ targetId: fleetId, actorType: "admin" });

    const again = await start({ release: "2.0.1" });
    expect(again.status).toBe(409);
  });

  it("migrates in batches and finishes with migration.finished", async () => {
    peak = 0;
    delivered = [];
    // First look: queue two children.
    expect(await worker().tick()).toEqual([
      { id: fleetId, kind: "fleet-migrate", outcome: "waiting" },
    ]);
    expect(
      (await childrenOf(fleetId)).map((child) => `${child.customerId}:${child.status}`),
    ).toEqual(["c1:queued", "c2:queued", "c3:paused", "c4:paused"]);

    const outcomes = [];
    for (let round = 0; round < 20; round++) {
      advance(FLEET_POLL_MS);
      const ticked = await worker().tick();
      outcomes.push(...ticked.map((entry) => `${entry.kind}:${entry.outcome}`));
      if ((await parentOf(fleetId))?.status === "succeeded") break;
    }
    expect(calls).toEqual([
      "migrate c1 2.0.0",
      "migrate c2 2.0.0",
      "migrate c3 2.0.0",
      "migrate c4 2.0.0",
    ]);
    expect(peak).toBeLessThanOrEqual(2);
    expect(outcomes.filter((outcome) => outcome.startsWith("migrate:"))).toEqual([
      "migrate:succeeded",
      "migrate:succeeded",
      "migrate:succeeded",
      "migrate:succeeded",
    ]);
    for (const id of ["c1", "c2", "c3", "c4"]) expect(await releaseOf(id)).toBe("2.0.0");
    expect(await releaseOf("c5")).toBe("initial");

    const job = await support("GET", `/v1/admin/jobs/${fleetId}`);
    expectContract("getJob", 200, job.body);
    expect(job.body).toMatchObject({
      status: "succeeded",
      error: null,
      children: { total: 4, succeeded: 4, failed: 0, queued: 0, running: 0 },
    });
    const list = await support("GET", `/v1/admin/jobs?parentId=${fleetId}`);
    expectContract("listJobs", 200, list.body);
    expect((list.body as { items: unknown[] }).items).toHaveLength(4);

    await drain("deliver-webhook");
    expect(delivered).toMatchObject([
      {
        type: "migration.finished",
        data: {
          job: { id: fleetId, productId, release: "2.0.0", status: "succeeded" },
          children: { total: 4, succeeded: 4, failed: 0, cancelled: 0 },
        },
      },
    ]);
  });

  it("skips databases already on the release", async () => {
    calls.length = 0;
    const response = await start({ release: "2.0.0", customerIds: ["c1"] });
    expect(response.status).toBe(202);
    const id = (response.body as { id: string }).id;
    await drain();
    expect(calls).toEqual([]);
    expect((await parentOf(id))?.status).toBe("succeeded");
    expect((await childrenOf(id))[0]?.steps[0]).toMatchObject({
      status: "skipped",
      output: "The database is already on 2.0.0.",
    });
  });
});

describe("failures", () => {
  let fleetId = "";

  it("pauses after maxFailures failed customers; the rest wait", async () => {
    calls.length = 0;
    failFor.add("c1");
    const response = await start({ release: "3.0.0", batchSize: 1, maxFailures: 1 });
    fleetId = (response.body as { id: string }).id;
    await drain();
    const parent = await parentOf(fleetId);
    expect(parent?.status).toBe("paused");
    expect(parent?.error).toContain("1 of 4 customers failed");
    // c1 was tried five times; nobody else started.
    expect(calls).toEqual(Array.from({ length: 5 }, () => "migrate c1 3.0.0"));
    expect(
      (await childrenOf(fleetId)).map((child) => `${child.customerId}:${child.status}`),
    ).toEqual(["c1:failed", "c2:paused", "c3:paused", "c4:paused"]);
    expect(await releaseOf("c1")).toBe("2.0.0");
  });

  it("resumes: the failed customer is retried, then the rest run", async () => {
    failFor.clear();
    calls.length = 0;
    const resumed = await owner("POST", `/v1/admin/jobs/${fleetId}/resume`);
    expect(resumed.status).toBe(202);
    expectContract("resumeJob", 202, resumed.body);
    expect(resumed.body).toMatchObject({
      status: "queued",
      children: { total: 4, queued: 4, failed: 0 },
    });
    await drain();
    expect((await parentOf(fleetId))?.status).toBe("succeeded");
    expect(calls).toEqual([
      "migrate c1 3.0.0",
      "migrate c2 3.0.0",
      "migrate c3 3.0.0",
      "migrate c4 3.0.0",
    ]);
  });

  it("finishes failed when some customers failed under the threshold", async () => {
    failFor.add("c2");
    const response = await start({ release: "4.0.0", maxFailures: 2 });
    const id = (response.body as { id: string }).id;
    await drain();
    const parent = await parentOf(id);
    expect(parent?.status).toBe("failed");
    expect(parent?.error).toBe("1 of 4 customers failed. Resume to retry them.");
    expect(await releaseOf("c2")).toBe("3.0.0");
    expect(await releaseOf("c3")).toBe("4.0.0");
    failFor.clear();
    owner = await t.signIn(OWNER);
    expect((await owner("POST", `/v1/admin/jobs/${id}/resume`)).status).toBe(202);
    await drain();
    expect((await parentOf(id))?.status).toBe("succeeded");
    expect(await releaseOf("c2")).toBe("4.0.0");
  });
});

describe("cancelling", () => {
  it("cancels the fleet job and its open children", async () => {
    const response = await start({ release: "5.0.0", batchSize: 1 });
    const id = (response.body as { id: string }).id;
    await worker().tick(); // queues c1
    const cancelled = await owner("POST", `/v1/admin/jobs/${id}/cancel`);
    expect(cancelled.status).toBe(202);
    expectContract("cancelJob", 202, cancelled.body);
    expect((await childrenOf(id)).map((child) => `${child.customerId}:${child.status}`)).toEqual([
      "c1:cancelled",
      "c2:cancelled",
      "c3:cancelled",
      "c4:cancelled",
    ]);
    expect(await drain()).toEqual([]);
    const open = await t.db
      .select()
      .from(jobs)
      .where(and(eq(jobs.parentId, id), isNull(jobs.finishedAt)));
    expect(open).toEqual([]);
    expect(await releaseOf("c1")).toBe("4.0.0");
  });
});

describe("edge cases", () => {
  it("skips customers that left the fleet and fails ones without a database", async () => {
    calls.length = 0;
    const response = await start({ release: "6.0.0", customerIds: ["c3", "c4"], maxFailures: 5 });
    const id = (response.body as { id: string }).id;
    await t.db.update(customers).set({ status: "failed" }).where(eq(customers.id, "c4"));
    await t.db
      .update(customerDatabases)
      .set({ status: "dropped" })
      .where(eq(customerDatabases.customerId, "c3"));
    await drain();
    expect(calls).toEqual([]);
    const [c3, c4] = await childrenOf(id);
    expect(c3).toMatchObject({ status: "failed", error: "The customer has no stored connection." });
    expect(c4?.steps[0]).toMatchObject({
      status: "skipped",
      output: "The customer is failed; nothing to migrate.",
    });
    expect((await parentOf(id))?.error).toBe("1 of 2 customers failed. Resume to retry them.");
    await t.db.update(customers).set({ status: "suspended" }).where(eq(customers.id, "c4"));
    await t.db
      .update(customerDatabases)
      .set({ status: "ready" })
      .where(eq(customerDatabases.customerId, "c3"));
  });

  it("fails a migrate job without a release", async () => {
    const id = newId("job", clock.getTime());
    await t.db
      .insert(jobs)
      .values({ id, kind: "migrate", productId, customerId: "c1", runAfter: clock });
    expect(await worker().tick()).toEqual([{ id, kind: "migrate", outcome: "failed" }]);
    expect((await parentOf(id))?.error).toBe("The job names no release.");
  });

  it("stops when the fleet job was cancelled while the worker looked", async () => {
    const response = await start({ release: "7.0.0" });
    const id = (response.body as { id: string }).id;
    await t.db.update(jobs).set({ status: "cancelled" }).where(eq(jobs.id, id));
    const row = await parentOf(id);
    if (row === undefined) throw new Error("missing job");
    // Whatever the children look like: some waiting, one failed, all done.
    expect(await fleetMigrate(row, deps())).toBe("cancelled");
    await t.db
      .update(jobs)
      .set({ status: "failed" })
      .where(and(eq(jobs.parentId, id), eq(jobs.customerId, "c1")));
    expect(await fleetMigrate(row, deps())).toBe("cancelled");
    await t.db.update(jobs).set({ status: "cancelled" }).where(eq(jobs.parentId, id));
    expect(await fleetMigrate(row, deps())).toBe("cancelled");
    expect((await parentOf(id))?.finishedAt).toEqual(clock);
  });

  it("falls back to the default batch size and failure limit", () => {
    expect(fleetParams({ params: { batchSize: "x", maxFailures: 0 } })).toEqual({
      batchSize: 10,
      maxFailures: 1,
    });
  });
});
