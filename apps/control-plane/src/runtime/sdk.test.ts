/**
 * `@brandkit/platform` against the real runtime API (P8-14): the SDK's requests, caching and
 * error handling match what the control plane answers.
 */
import { safeValidateBrand } from "@brandkit/core/validate";
import {
  createPlatformClient,
  createPoolCache,
  platformBrandSource,
  requireActive,
  requireModule,
} from "@brandkit/platform";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { instances } from "../db/schema";
import { brandFor, createTestApp, OWNER } from "../test-app";
import { PGLITE_SETUP_TIMEOUT } from "../test-db";
import { createWorker } from "../worker/worker";

let clock = new Date("2026-12-05T08:00:00Z");
let t: Awaited<ReturnType<typeof createTestApp>>;
let owner: Awaited<ReturnType<typeof t.signIn>>;
let token = "";
let instanceId = "";
const seen: string[] = [];

const client = () =>
  createPlatformClient({
    url: "https://cp.example.com",
    token,
    now: () => clock.getTime(),
    fetch: async (input, init) => {
      const response = await t.app.request(String(input), init);
      seen.push(`${init?.method ?? "GET"} ${new URL(String(input)).pathname} ${response.status}`);
      return response;
    },
  });

beforeAll(async () => {
  t = await createTestApp({ now: () => clock });
  owner = await t.signIn(OWNER);
  const server = await owner("POST", "/v1/admin/database-servers", {
    body: {
      name: "pg",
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
    },
  });
  const productId = (product.body as { id: string }).id;
  const plan = await owner("POST", `/v1/admin/products/${productId}/plans`, {
    body: { name: "Pro", modules: ["kitchen"], limits: { branches: 3 } },
  });
  await owner("POST", "/v1/admin/customers", {
    body: {
      id: "acme",
      productId,
      planId: (plan.body as { id: string }).id,
      name: "Acme",
      hosting: "shared",
      brand: brandFor("acme", "Acme"),
      domains: [{ hostname: "pos.acme.com", primary: true }],
    },
  });
  await createWorker({
    db: t.db,
    secrets: t.secrets,
    drivers: t.drivers,
    now: () => clock,
    runMigration: () => Promise.resolve("ok"),
  }).tick();
  const instance = await owner("POST", "/v1/admin/instances", {
    body: { productId, name: "shared-1" },
  });
  instanceId = (instance.body as { id: string }).id;
  const created = await owner("POST", `/v1/admin/instances/${instanceId}/tokens`, {
    body: { scopes: ["runtime:resolve", "runtime:connection"] },
  });
  token = (created.body as { token: string }).token;
}, PGLITE_SETUP_TIMEOUT);
afterAll(() => t.close());

describe("@brandkit/platform against the runtime API", () => {
  it("resolves, caches, revalidates with ETag and guards modules", async () => {
    const platform = client();
    seen.length = 0;
    const resolved = await platform.resolveHost("POS.acme.com:443");
    expect(resolved).toMatchObject({
      customer: { id: "acme", name: "Acme", status: "active", hosting: "shared" },
      modules: ["kitchen"],
      plan: { limits: { branches: 3 } },
    });
    if (resolved === null) throw new Error("not resolved");
    requireActive(resolved);
    requireModule(resolved, "kitchen");
    expect(() => requireModule(resolved, "delivery")).toThrow(/not enabled/);
    // The client-safe brand is a valid brand config for @brandkit/next.
    expect(safeValidateBrand(resolved.brand).success).toBe(true);

    expect(await platform.getCustomer("acme")).toEqual(resolved);
    clock = new Date(clock.getTime() + 30_000);
    expect(await platform.resolveHost("pos.acme.com")).toEqual(resolved);
    expect(await platform.resolveHost("nobody.example.com")).toBeNull();
    expect(seen).toEqual([
      "GET /v1/runtime/resolve 200",
      "GET /v1/runtime/resolve 304",
      "GET /v1/runtime/resolve 404",
    ]);
  });

  it("feeds createBrandResolver through platformBrandSource", async () => {
    const source = platformBrandSource(client());
    expect(await source.resolveTenant({ hostname: "pos.acme.com" })).toBe("acme");
    expect(await source.loadBrand("acme")).toMatchObject({ id: "acme", company: { name: "Acme" } });
  });

  it("opens a pool per customer and connection version, and sends heartbeats", async () => {
    const platform = client();
    const pools = createPoolCache({
      client: platform,
      open: (connection) => ({
        url: connection.connectionString,
        version: connection.connectionVersion,
      }),
    });
    const pool = await pools.get("acme");
    expect(pool).toMatchObject({ version: 1 });
    expect(pool.url).toMatch(/@db\.internal\/bk_acme$/);
    expect(await pools.get("acme")).toBe(pool);

    await platform.heartbeat({ release: "1.4.0", health: "ok" });
    const [instance] = await t.db.select().from(instances).where(eq(instances.id, instanceId));
    expect(instance).toMatchObject({ lastHeartbeatRelease: "1.4.0", lastHeartbeatHealth: "ok" });
  });

  it("stops serving a suspended customer's connection", async () => {
    expect((await owner("POST", "/v1/admin/customers/acme/suspend", { body: {} })).status).toBe(
      200,
    );
    const platform = client();
    const resolved = await platform.resolveHost("pos.acme.com");
    expect(resolved?.customer.status).toBe("suspended");
    expect(() => requireActive(resolved as NonNullable<typeof resolved>)).toThrow(/suspended/);
    await expect(platform.getConnection("acme")).rejects.toMatchObject({
      status: 409,
      code: "BK_P_CUSTOMER_NOT_ACTIVE",
    });
  });

  it("reports a revoked token even with a cached answer", async () => {
    const platform = client();
    await platform.resolveHost("pos.acme.com");
    const tokens = await owner("GET", `/v1/admin/instances/${instanceId}/tokens`);
    const [first] = (tokens.body as { items: { id: string }[] }).items;
    await owner("DELETE", `/v1/admin/tokens/${first?.id ?? ""}`);
    clock = new Date(clock.getTime() + 30_000);
    await expect(platform.resolveHost("pos.acme.com")).rejects.toMatchObject({
      status: 401,
      code: "BK_P_UNAUTHENTICATED",
    });
  });
});
