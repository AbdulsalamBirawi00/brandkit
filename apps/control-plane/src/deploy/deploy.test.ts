import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  auditEvents,
  customerDatabases,
  customers,
  instances,
  jobs,
  products,
  serviceTokens,
} from "../db/schema";
import { brandFor, createTestApp, expectContract, OWNER, SUPPORT } from "../test-app";
import { PGLITE_SETUP_TIMEOUT } from "../test-db";
import { requestDeployment } from "../worker/deployment";
import type { WorkerDependencies } from "../worker/steps";
import { HEARTBEAT_POLL_MS, HEARTBEAT_TIMEOUT_MS } from "../worker/switch-hosting";
import { createWorker } from "../worker/worker";

import { BUNDLE_LINK_MS, BundleError, buildBundle, createBundleLink } from "./bundle";
import { createZip, readZip } from "./zip";

const PUBLIC_URL = "https://cp.example.com/";
let clock = new Date("2026-12-04T08:00:00Z");
const advance = (ms: number) => {
  clock = new Date(clock.getTime() + ms);
};
let t: Awaited<ReturnType<typeof createTestApp>>;
let owner: Awaited<ReturnType<typeof t.signIn>>;
let support: Awaited<ReturnType<typeof t.signIn>>;
let productId = "";
let planId = "";
let sharedToken = "";

let events: { type: string; data: Record<string, unknown> }[] = [];
const deps = (publicUrl: string | null = PUBLIC_URL): WorkerDependencies => ({
  db: t.db,
  secrets: t.secrets,
  drivers: t.drivers,
  now: () => clock,
  ...(publicUrl === null ? {} : { publicUrl }),
  runMigration: () => Promise.resolve("migrated"),
  lookup: () => Promise.resolve(["93.184.216.34"]),
  fetch: (_url, init) => {
    events.push(JSON.parse(String(init?.body)) as (typeof events)[number]);
    return Promise.resolve(new Response(null, { status: 204 }));
  },
});
/** One worker pass; `null` runs it without PUBLIC_URL. */
const tick = (publicUrl: string | null = PUBLIC_URL) =>
  createWorker(deps(publicUrl), { id: "deploy-worker", batchSize: 20 }).tick();
/** Ticks until nothing is due now (webhook deliveries included). */
async function settle() {
  const outcomes: string[] = [];
  for (let round = 0; round < 10; round++) {
    const ticked = await tick();
    if (ticked.length === 0) break;
    outcomes.push(...ticked.map((entry) => `${entry.kind}:${entry.outcome}`));
  }
  return outcomes;
}

/** Raw request: bundles are zips, not JSON. */
const download = (path: string, headers: Record<string, string> = {}) =>
  t.app.request(path, { headers: { "x-forwarded-for": "203.0.113.7", ...headers } });
const ownerDownload = (customerId: string) =>
  download(`/v1/admin/customers/${customerId}/deployment-bundle`, {
    cookie: `bk_session=${owner.cookie}`,
  });
const runtime = (token: string, method: string, path: string, body?: unknown) =>
  t.call(method, path, {
    ...(body === undefined ? {} : { body }),
    headers: { authorization: `Bearer ${token}` },
  });
const envOf = (files: Record<string, string>) =>
  Object.fromEntries(
    (files[".env"] ?? "")
      .split("\n")
      .filter((line) => line.includes("=") && !line.startsWith("#"))
      .map((line) => {
        const at = line.indexOf("=");
        return [line.slice(0, at), line.slice(at + 1).replace(/^'(.*)'$/, "$1")];
      }),
  );

async function createCustomer(id: string, hosting: "shared" | "dedicated") {
  const response = await owner("POST", "/v1/admin/customers", {
    body: {
      id,
      productId,
      planId,
      name: id,
      hosting,
      brand: brandFor(id),
      domains: [{ hostname: `${id}.example.com`, primary: true }],
    },
  });
  expect(response.status).toBe(201);
}
const customerOf = async (id: string) =>
  (await t.db.select().from(customers).where(eq(customers.id, id)))[0];
const jobOf = async (customerId: string, kind: string) =>
  (
    await t.db
      .select()
      .from(jobs)
      .where(and(eq(jobs.customerId, customerId), eq(jobs.kind, kind)))
      .orderBy(jobs.id)
  ).at(-1);
async function switchTo(id: string, hosting: "shared" | "dedicated") {
  const current = await owner("GET", `/v1/admin/customers/${id}`);
  const response = await owner("PATCH", `/v1/admin/customers/${id}`, {
    body: { hosting },
    headers: { "if-match": current.headers.get("etag") ?? "" },
  });
  expect(response.status).toBe(200);
}

beforeAll(async () => {
  t = await createTestApp({ now: () => clock, publicUrl: PUBLIC_URL });
  owner = await t.signIn(OWNER);
  const server = await owner("POST", "/v1/admin/database-servers", {
    body: {
      name: "pg-deploy",
      engine: "postgres",
      host: "db.internal",
      adminConnection: "postgres://provisioner:Admin-pw1@10.0.0.5/postgres",
    },
  });
  const product = await owner("POST", "/v1/admin/products", {
    body: {
      name: "POS",
      databaseEngine: "postgres",
      modules: [
        { key: "kitchen", label: "Kitchen" },
        { key: "delivery", label: "Delivery" },
      ],
      migration: { type: "command", argv: ["./migrate"] },
      defaultServerId: (server.body as { id: string }).id,
      currentRelease: "1.4.0",
      composeTemplate:
        "services:\n  app:\n    image: ghcr.io/acme/pos:${IMAGE_TAG}\n    env_file: .env\n",
    },
  });
  productId = (product.body as { id: string }).id;
  planId = await owner("POST", `/v1/admin/products/${productId}/plans`, {
    body: { name: "Pro", modules: ["kitchen"], limits: { branches: 3 } },
  }).then((response) => (response.body as { id: string }).id);
  await owner("POST", "/v1/admin/webhooks", {
    body: {
      url: "https://hooks.example.com/bk",
      events: ["deployment.requested", "customer.updated"],
    },
  });
  const instance = await owner("POST", "/v1/admin/instances", {
    body: { productId, name: "shared-1" },
  });
  const token = await owner(
    "POST",
    `/v1/admin/instances/${(instance.body as { id: string }).id}/tokens`,
    { body: { scopes: ["runtime:resolve"] } },
  );
  sharedToken = (token.body as { token: string }).token;
}, PGLITE_SETUP_TIMEOUT);
afterAll(() => t.close());
// The clock moves by hours in places, past the admin session's idle timeout.
beforeEach(async () => {
  owner = await t.signIn(OWNER);
  support = await t.signIn(SUPPORT);
  events = [];
});

describe("zip", () => {
  it("round-trips files, UTF-8 names included", () => {
    const zip = createZip(
      [
        { name: ".env", content: "A='1'\n" },
        { name: "ملف.json", content: '{"x":"✓"}' },
      ],
      clock,
    );
    expect(zip.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    expect(readZip(zip)).toEqual({ ".env": "A='1'\n", "ملف.json": '{"x":"✓"}' });
  });
});

describe("dedicated provisioning", () => {
  it("sends deployment.requested with a one-time bundle link", async () => {
    await createCustomer("acme", "dedicated");
    expect(await settle()).toEqual(["provision:succeeded", "deliver-webhook:delivered"]);
    const job = await jobOf("acme", "provision");
    expect(job?.steps.at(-1)).toMatchObject({ name: "request-deployment", status: "succeeded" });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "deployment.requested",
      data: {
        customer: { id: "acme" },
        release: "1.4.0",
        expiresAt: new Date(clock.getTime() + 10 * 60_000).toISOString(),
      },
    });
    const url = String(events[0]?.data["bundleUrl"]);
    expect(url).toMatch(/^https:\/\/cp\.example\.com\/v1\/one-time\/bundles\/[A-Za-z0-9_-]{43}$/);
    // The event never carries secrets.
    expect(JSON.stringify(events[0])).not.toMatch(/postgres:|bkst_/);

    const path = new URL(url).pathname;
    const response = await download(path);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-type")).toBe("application/zip");
    const files = readZip(Buffer.from(await response.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual([".env", "brand.json", "compose.yaml"]);
    expect(envOf(files)["BRANDKIT_CUSTOMER_ID"]).toBe("acme");

    // Once only.
    const again = await download(path);
    expect(again.status).toBe(404);
    const [audit] = await t.db
      .select()
      .from(auditEvents)
      .where(and(eq(auditEvents.action, "bundle.download"), eq(auditEvents.actorType, "system")));
    expect(audit).toMatchObject({ targetId: "acme" });
    expect(audit?.changes).toMatchObject({ via: "one-time link", jobId: job?.id });
  });

  it("refuses unknown and expired links", async () => {
    expect((await download(`/v1/one-time/bundles/${"A".repeat(43)}`)).status).toBe(404);
    const provision = await jobOf("acme", "provision");
    const { token } = await createBundleLink(
      t.db,
      { customerId: "acme", jobId: provision?.id ?? "" },
      clock,
    );
    advance(BUNDLE_LINK_MS + 1);
    expect((await download(`/v1/one-time/bundles/${token}`)).status).toBe(404);
  });
});

describe("the admin bundle", () => {
  it("is for owners only", async () => {
    const response = await support("GET", "/v1/admin/customers/acme/deployment-bundle");
    expect(response.status).toBe(403);
    expect((await owner("GET", "/v1/admin/customers/nobody/deployment-bundle")).status).toBe(404);
  });

  it("holds the connection, modules, limits, a working token and the compose file", async () => {
    const response = await ownerDownload("acme");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="brandkit-acme.zip"',
    );
    const files = readZip(Buffer.from(await response.arrayBuffer()));
    const env = envOf(files);
    expect(env).toMatchObject({
      BRANDKIT_CUSTOMER_ID: "acme",
      BRANDKIT_MODULES: "kitchen",
      BRANDKIT_PLAN_LIMITS: '{"branches":3}',
      BRANDKIT_CONTROL_PLANE_URL: "https://cp.example.com",
    });
    expect(env["DATABASE_URL"]).toMatch(/^postgres:\/\/bk_acme_app@db\.internal\/bk_acme$/);
    expect(JSON.parse(files["brand.json"] ?? "{}")).toMatchObject({
      id: "acme",
      company: { name: "acme" },
    });
    expect(files["compose.yaml"]).toContain("image: ghcr.io/acme/pos:1.4.0");

    // The token reaches this customer, and only it.
    const token = env["BRANDKIT_SERVICE_TOKEN"] ?? "";
    expect((await runtime(token, "GET", "/v1/runtime/customers/acme")).status).toBe(200);
    const [audit] = await t.db
      .select()
      .from(auditEvents)
      .where(and(eq(auditEvents.action, "bundle.download"), eq(auditEvents.actorType, "admin")));
    expect(audit).toMatchObject({ targetId: "acme" });
  });

  it("reuses the dedicated instance and adds a token per bundle", async () => {
    const dedicated = await t.db
      .select()
      .from(instances)
      .where(and(eq(instances.customerId, "acme"), eq(instances.kind, "dedicated")));
    expect(dedicated).toHaveLength(1);
    const before = await t.db
      .select()
      .from(serviceTokens)
      .where(eq(serviceTokens.instanceId, dedicated[0]?.id ?? ""));
    expect((await ownerDownload("acme")).status).toBe(200);
    const after = await t.db
      .select()
      .from(serviceTokens)
      .where(eq(serviceTokens.instanceId, dedicated[0]?.id ?? ""));
    expect(after).toHaveLength(before.length + 1);
    expect(after.at(-1)).toMatchObject({
      scopes: ["runtime:resolve", "runtime:connection"],
      revokedAt: null,
    });
    const list = await support("GET", `/v1/admin/instances?productId=${productId}`);
    expectContract("listInstances", 200, list.body);
  });

  it("is refused for shared customers and without the settings it needs", async () => {
    await createCustomer("shop", "shared");
    await settle();
    const shared = await owner("GET", "/v1/admin/customers/shop/deployment-bundle");
    expect(shared.status).toBe(409);
    expectContract("getDeploymentBundle", 409, shared.body);
    expect((shared.body as { detail: string }).detail).toMatch(/shared hosting/);

    await t.db.update(customers).set({ status: "provisioning" }).where(eq(customers.id, "acme"));
    const provisioning = await owner("GET", "/v1/admin/customers/acme/deployment-bundle");
    expect((provisioning.body as { detail: string }).detail).toMatch(/provisioning/);
    await t.db.update(customers).set({ status: "active" }).where(eq(customers.id, "acme"));

    await t.db.update(products).set({ currentRelease: null }).where(eq(products.id, productId));
    const noRelease = await owner("GET", "/v1/admin/customers/acme/deployment-bundle");
    expect((noRelease.body as { detail: string }).detail).toMatch(/currentRelease/);
    await t.db.update(products).set({ currentRelease: "1.4.0" }).where(eq(products.id, productId));

    await expect(buildBundle(t.db, { secrets: t.secrets }, "acme", clock)).rejects.toThrow(
      new BundleError(
        "Set PUBLIC_URL: the bundle tells the deployment where to reach the control plane.",
      ),
    );
  });

  it("quotes .env values that contain a single quote, and needs a database", async () => {
    const location = { table: "customer_databases", column: "connection", recordId: "acme" };
    await t.db
      .update(customerDatabases)
      .set({ connection: t.secrets.encrypt("postgres://u:it's\\\"x@h/db", location) })
      .where(eq(customerDatabases.customerId, "acme"));
    const files = readZip(Buffer.from(await (await ownerDownload("acme")).arrayBuffer()));
    expect(files[".env"]).toContain('DATABASE_URL="postgres://u:it\'s\\\\\\"x@h/db"\n');

    await t.db
      .update(customerDatabases)
      .set({ status: "dropped" })
      .where(eq(customerDatabases.customerId, "acme"));
    const dropped = await owner("GET", "/v1/admin/customers/acme/deployment-bundle");
    expect(dropped.status).toBe(409);
    expect((dropped.body as { detail: string }).detail).toBe("The customer has no database yet.");
    await t.db
      .update(customerDatabases)
      .set({ status: "ready" })
      .where(eq(customerDatabases.customerId, "acme"));

    // Without a compose template the bundle has no compose.yaml and needs no release.
    await t.db
      .update(products)
      .set({ composeTemplate: null, currentRelease: null })
      .where(eq(products.id, productId));
    const bare = readZip(Buffer.from(await (await ownerDownload("acme")).arrayBuffer()));
    expect(Object.keys(bare).sort()).toEqual([".env", "brand.json"]);
    await t.db.update(products).set({ currentRelease: "1.4.0" }).where(eq(products.id, productId));

    await expect(
      buildBundle(t.db, { secrets: t.secrets, publicUrl: PUBLIC_URL }, "nobody", clock),
    ).rejects.toThrow("The customer no longer exists.");
  });

  it("lets other errors of the deployment request reach the retry logic", async () => {
    const job = await jobOf("acme", "provision");
    const broken = {
      ...deps(),
      db: {
        select: () => {
          throw new Error("database down");
        },
      } as unknown as WorkerDependencies["db"],
    };
    await expect(requestDeployment(job as NonNullable<typeof job>, broken)).rejects.toThrow(
      "database down",
    );
  });
});

describe("switching hosting", () => {
  it("to dedicated: requests a deployment, waits for its heartbeat, then switches", async () => {
    // The shared instance reaches shop while it is shared.
    expect((await runtime(sharedToken, "GET", "/v1/runtime/customers/shop")).status).toBe(200);
    await switchTo("shop", "dedicated");
    expect((await customerOf("shop"))?.hosting).toBe("shared");
    // The PATCH itself sends customer.updated (hosting pending).
    expect(await settle()).toEqual([
      "switch-hosting:waiting",
      "deliver-webhook:delivered",
      "deliver-webhook:delivered",
    ]);
    let job = await jobOf("shop", "switch-hosting");
    expect(job?.steps.map((step) => `${step.name}:${step.status}`)).toEqual([
      "request-deployment:succeeded",
      "wait-for-heartbeat:pending",
      "switch:pending",
    ]);
    expect(job?.runAfter).toEqual(new Date(clock.getTime() + HEARTBEAT_POLL_MS));
    expect(job?.attempts).toBe(0);
    const requested = events.find((event) => event.type === "deployment.requested");
    expect(events.map((event) => event.type).sort()).toEqual([
      "customer.updated",
      "deployment.requested",
    ]);
    events = [];

    // The owner's pipeline deploys the bundle; the new instance reports in.
    const url = String(requested?.data["bundleUrl"]);
    const files = readZip(Buffer.from(await (await download(new URL(url).pathname)).arrayBuffer()));
    const token = envOf(files)["BRANDKIT_SERVICE_TOKEN"] ?? "";
    advance(HEARTBEAT_POLL_MS);
    expect(
      (
        await runtime(token, "POST", "/v1/runtime/heartbeat", {
          release: "1.4.0",
          health: "degraded",
        })
      ).status,
    ).toBe(204);
    expect((await tick()).map((entry) => entry.outcome)).toEqual(["waiting"]);
    advance(HEARTBEAT_POLL_MS);
    await runtime(token, "POST", "/v1/runtime/heartbeat", { release: "1.4.0", health: "ok" });
    expect(await settle()).toEqual(["switch-hosting:succeeded", "deliver-webhook:delivered"]);

    job = await jobOf("shop", "switch-hosting");
    expect(job?.steps[1]?.output).toMatch(/reported release 1\.4\.0 \(ok\)/);
    expect((await customerOf("shop"))?.hosting).toBe("dedicated");
    expect(events.map((event) => event.type)).toEqual(["customer.updated"]);
    expect(events[0]?.data).toMatchObject({ customer: { id: "shop", hosting: "dedicated" } });
    // Shared instances no longer reach it; its own deployment does.
    expect((await runtime(sharedToken, "GET", "/v1/runtime/customers/shop")).status).toBe(404);
    expect((await runtime(token, "GET", "/v1/runtime/customers/shop")).status).toBe(200);
    const [audit] = await t.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.action, "customer.hosting-switch"));
    expect(audit?.changes).toEqual({ hosting: { from: "shared", to: "dedicated" } });
  });

  it("to shared: switches at once", async () => {
    await switchTo("shop", "shared");
    expect(await settle()).toEqual([
      "switch-hosting:succeeded",
      "deliver-webhook:delivered",
      "deliver-webhook:delivered",
    ]);
    const job = await jobOf("shop", "switch-hosting");
    expect(job?.steps.map((step) => step.name)).toEqual(["switch"]);
    expect((await customerOf("shop"))?.hosting).toBe("shared");
    expect((await runtime(sharedToken, "GET", "/v1/runtime/customers/shop")).status).toBe(200);
  });

  it("gives up after 24 hours without a healthy heartbeat", async () => {
    // Heartbeats from before the job do not count.
    advance(1000);
    await switchTo("shop", "dedicated");
    await settle();
    advance(HEARTBEAT_TIMEOUT_MS + 1);
    expect((await tick()).map((entry) => entry.outcome)).toEqual(["failed"]);
    const job = await jobOf("shop", "switch-hosting");
    expect(job?.error).toMatch(/within 24 hours/);
    expect((await customerOf("shop"))?.hosting).toBe("shared");
  });

  it("fails at once without PUBLIC_URL, or without a hosting mode", async () => {
    await switchTo("shop", "dedicated");
    const outcomes = await tick(null);
    expect(
      outcomes.filter((entry) => entry.kind === "switch-hosting").map((entry) => entry.outcome),
    ).toEqual(["failed"]);
    const job = await jobOf("shop", "switch-hosting");
    expect(job?.error).toMatch(/PUBLIC_URL/);

    await t.db.insert(jobs).values({
      id: "job_01M8ZZZZZZZZZZZZZZZZZZZZZZ",
      kind: "switch-hosting",
      productId,
      customerId: "shop",
      params: {},
      runAfter: clock,
      createdAt: clock,
    });
    expect((await tick()).map((entry) => entry.outcome)).toEqual(["failed"]);
    const [bad] = await t.db
      .select()
      .from(jobs)
      .where(eq(jobs.id, "job_01M8ZZZZZZZZZZZZZZZZZZZZZZ"));
    expect(bad?.error).toBe("The job names no hosting mode.");
  });

  it("skips the switch when the customer is already in the mode", async () => {
    const at = clock;
    await t.db.insert(jobs).values({
      id: "job_01M8ZZZZZZZZZZZZZZZZZZZZZY",
      kind: "switch-hosting",
      productId,
      customerId: "shop",
      params: { to: "shared" },
      runAfter: at,
      createdAt: at,
    });
    expect((await tick()).map((entry) => entry.outcome)).toEqual(["succeeded"]);
    const [job] = await t.db
      .select()
      .from(jobs)
      .where(eq(jobs.id, "job_01M8ZZZZZZZZZZZZZZZZZZZZZY"));
    expect(job?.steps[0]).toMatchObject({
      status: "skipped",
      output: "The customer is already shared.",
    });
  });
});
