import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createRateLimiter } from "../auth/rate-limit";
import { customers, instances, serviceTokens } from "../db/schema";
import { newId } from "../ids";
import { brandFor, createTestApp, expectContract, OWNER, SUPPORT } from "../test-app";
import { PGLITE_SETUP_TIMEOUT } from "../test-db";

import { parseServiceToken } from "./tokens";

let clock = new Date("2026-12-02T08:00:00Z");
let t: Awaited<ReturnType<typeof createTestApp>>;
let owner: Awaited<ReturnType<typeof t.signIn>>;
let support: Awaited<ReturnType<typeof t.signIn>>;
let productId = "";
let otherProductId = "";
let sharedInstance = "";
/** runtime:resolve + runtime:connection on the shared instance. */
let full = "";
/** runtime:resolve only. */
let resolveOnly = "";
let otherProductToken = "";
let dedicatedToken = "";

const CONNECTION = "postgres://acme_app:pw-123@db.internal:5432/bk_acme";

const runtime = (
  token: string,
  method: string,
  path: string,
  init: { body?: unknown; headers?: Record<string, string> } = {},
) =>
  t.call(method, path, { ...init, headers: { authorization: `Bearer ${token}`, ...init.headers } });

async function newToken(instanceId: string, scopes: string[]) {
  const response = await owner("POST", `/v1/admin/instances/${instanceId}/tokens`, {
    body: { scopes },
  });
  expect(response.status).toBe(201);
  return (response.body as { token: string }).token;
}

async function newProduct(name: string) {
  const product = await owner("POST", "/v1/admin/products", {
    body: {
      name,
      databaseEngine: "postgres",
      modules: [
        { key: "kitchen", label: "Kitchen" },
        { key: "delivery", label: "Delivery" },
      ],
      migration: { type: "command", argv: ["m"] },
    },
  });
  const id = (product.body as { id: string }).id;
  const plan = await owner("POST", `/v1/admin/products/${id}/plans`, {
    body: { name: "Basic", modules: ["kitchen"], limits: { branches: 3 } },
  });
  return { id, planId: (plan.body as { id: string }).id };
}

beforeAll(async () => {
  t = await createTestApp({
    now: () => clock,
    runtimeLimiter: createRateLimiter({ limit: 50, windowMs: 60_000 }),
  });
  owner = await t.signIn(OWNER);
  support = await t.signIn(SUPPORT);
  const pos = await newProduct("POS");
  productId = pos.id;
  const other = await newProduct("Other");
  otherProductId = other.id;

  const customer = (id: string, product: { id: string; planId: string }, hostname: string) =>
    owner("POST", "/v1/admin/customers", {
      body: {
        id,
        productId: product.id,
        planId: product.planId,
        name: id.toUpperCase(),
        hosting: "shared",
        brand: brandFor(id),
        domains: [{ hostname, primary: true }],
        moduleOverrides: { add: ["delivery"], remove: [] },
      },
    });
  const created = [
    await customer("acme", pos, "acme.example.com"),
    await customer("globex", pos, "globex.example.com"),
    await customer("solo", pos, "solo.example.com"),
    await customer("gone", pos, "gone.example.com"),
    await customer("initech", other, "initech.example.com"),
  ];
  expect(created.map((response) => response.status)).toEqual([201, 201, 201, 201, 201]);
  // Stand-ins for the worker (P8-11): provisioned, one dedicated, one deleted.
  await t.db
    .update(customers)
    .set({ status: "active" })
    .where(inArray(customers.id, ["acme", "solo", "initech"]));
  await t.db.update(customers).set({ hosting: "dedicated" }).where(eq(customers.id, "solo"));
  await t.db.update(customers).set({ status: "deleted" }).where(eq(customers.id, "gone"));
  await owner("PUT", "/v1/admin/customers/acme/database", {
    body: { engine: "postgres", connectionString: CONNECTION },
  });

  const instance = await owner("POST", "/v1/admin/instances", {
    body: { productId, name: "pos-eu-1" },
  });
  sharedInstance = (instance.body as { id: string }).id;
  full = await newToken(sharedInstance, ["runtime:resolve", "runtime:connection"]);
  resolveOnly = await newToken(sharedInstance, ["runtime:resolve"]);
  const otherInstance = await owner("POST", "/v1/admin/instances", {
    body: { productId: otherProductId, name: "other-1" },
  });
  otherProductToken = await newToken((otherInstance.body as { id: string }).id, [
    "runtime:resolve",
  ]);
  const dedicated = newId("ins");
  await t.db
    .insert(instances)
    .values({ id: dedicated, productId, kind: "dedicated", name: "solo", customerId: "solo" });
  dedicatedToken = await newToken(dedicated, ["runtime:resolve", "runtime:connection"]);
}, PGLITE_SETUP_TIMEOUT);
afterAll(() => t.close());

describe("instances and tokens (admin)", () => {
  it("lists instances for support, filtered by product", async () => {
    const all = await support("GET", "/v1/admin/instances");
    expect(all.status).toBe(200);
    expectContract("listInstances", 200, all.body);
    expect((all.body as { items: unknown[] }).items).toHaveLength(3);
    const filtered = await support(
      "GET",
      `/v1/admin/instances?productId=${otherProductId}&limit=1`,
    );
    expect((filtered.body as { items: { name: string }[] }).items.map((i) => i.name)).toEqual([
      "other-1",
    ]);
  });

  it("refuses support writes and unknown products", async () => {
    const forbidden = await support("POST", "/v1/admin/instances", {
      body: { productId, name: "x" },
    });
    expect(forbidden.status).toBe(403);
    const unknown = await owner("POST", "/v1/admin/instances", {
      body: { productId: newId("prd"), name: "x" },
    });
    expect(unknown.status).toBe(422);
    expectContract("createInstance", 422, unknown.body);
  });

  it("shows a token once and stores only its hash", async () => {
    const response = await owner("POST", `/v1/admin/instances/${sharedInstance}/tokens`, {
      body: { scopes: ["runtime:resolve"], label: "ci" },
    });
    expect(response.status).toBe(201);
    expectContract("createInstanceToken", 201, response.body);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const { token, id } = response.body as { token: string; id: string };
    const [row] = await t.db.select().from(serviceTokens).where(eq(serviceTokens.id, id));
    expect(JSON.stringify(row)).not.toContain(parseServiceToken(token)?.secret);

    const list = await support("GET", `/v1/admin/instances/${sharedInstance}/tokens`);
    expectContract("listInstanceTokens", 200, list.body);
    expect(JSON.stringify(list.body)).not.toContain(token);
    expect((list.body as { items: unknown[] }).items).toHaveLength(3);

    const duplicate = await owner("POST", `/v1/admin/instances/${sharedInstance}/tokens`, {
      body: { scopes: ["runtime:resolve", "runtime:resolve"] },
    });
    expect(duplicate.status).toBe(422);
    const missing = await owner("POST", `/v1/admin/instances/${newId("ins")}/tokens`, {
      body: { scopes: ["runtime:resolve"] },
    });
    expect(missing.status).toBe(404);
    expect((await support("GET", `/v1/admin/instances/${newId("ins")}/tokens`)).status).toBe(404);
  });

  it("revokes a token at once, idempotently", async () => {
    const token = await newToken(sharedInstance, ["runtime:resolve"]);
    const tokenId = parseServiceToken(token)?.tokenId ?? "";
    expect((await runtime(token, "GET", "/v1/runtime/customers/acme")).status).toBe(200);
    expect((await owner("DELETE", `/v1/admin/tokens/${tokenId}`)).status).toBe(204);
    expect((await owner("DELETE", `/v1/admin/tokens/${tokenId}`)).status).toBe(204);
    const revoked = await runtime(token, "GET", "/v1/runtime/customers/acme");
    expect(revoked.status).toBe(401);
    expect((await owner("DELETE", `/v1/admin/tokens/${newId("tok")}`)).status).toBe(404);
  });

  it("deletes an instance with its tokens", async () => {
    const instance = await owner("POST", "/v1/admin/instances", {
      body: { productId, name: "temp" },
    });
    expectContract("createInstance", 201, instance.body);
    const id = (instance.body as { id: string }).id;
    const token = await newToken(id, ["runtime:resolve"]);
    expect((await owner("DELETE", `/v1/admin/instances/${id}`)).status).toBe(204);
    expect((await runtime(token, "GET", "/v1/runtime/customers/acme")).status).toBe(401);
    expect((await owner("DELETE", `/v1/admin/instances/${id}`)).status).toBe(404);
  });
});

describe("token check", () => {
  it.each([
    ["no header", {}],
    ["not Bearer", { authorization: `Basic ${"x".repeat(10)}` }],
    ["malformed", { authorization: "Bearer bkst_nope" }],
    ["unknown token", { authorization: `Bearer bkst_${newId("tok")}_${"A".repeat(43)}` }],
  ])("answers 401 for %s", async (_name, headers) => {
    const response = await t.call("GET", "/v1/runtime/customers/acme", { headers });
    expect(response.status).toBe(401);
    expectContract("resolveCustomerById", 401, response.body);
  });

  it("answers 401 for a known token ID with the wrong secret", async () => {
    const tokenId = parseServiceToken(full)?.tokenId ?? "";
    const response = await runtime(
      `bkst_${tokenId}_${"B".repeat(43)}`,
      "GET",
      "/v1/runtime/customers/acme",
    );
    expect(response.status).toBe(401);
  });

  it("answers 403 without the route's scope", async () => {
    const response = await runtime(resolveOnly, "GET", "/v1/runtime/customers/acme/connection");
    expect(response.status).toBe(403);
    expectContract("getCustomerConnection", 403, response.body);
  });

  it("records lastUsedAt at most once a minute", async () => {
    const tokenId = parseServiceToken(resolveOnly)?.tokenId ?? "";
    const lastUsed = async () =>
      (await t.db.select().from(serviceTokens).where(eq(serviceTokens.id, tokenId)))[0]?.lastUsedAt;
    await runtime(resolveOnly, "GET", "/v1/runtime/customers/acme");
    const first = await lastUsed();
    expect(first).toEqual(clock);
    clock = new Date(clock.getTime() + 30_000);
    await runtime(resolveOnly, "GET", "/v1/runtime/customers/acme");
    expect(await lastUsed()).toEqual(first);
    clock = new Date(clock.getTime() + 60_000);
    await runtime(resolveOnly, "GET", "/v1/runtime/customers/acme");
    expect(await lastUsed()).toEqual(clock);
  });
});

describe("resolve", () => {
  it("resolves a host to the customer, brand, modules and plan limits", async () => {
    const response = await runtime(full, "GET", "/v1/runtime/resolve?host=ACME.example.com.");
    expect(response.status).toBe(200);
    expectContract("resolveCustomer", 200, response.body);
    expect(response.body).toMatchObject({
      customer: { id: "acme", status: "active", hosting: "shared" },
      brand: { id: "acme" },
      modules: ["kitchen", "delivery"],
      plan: { limits: { branches: 3 } },
    });
    expect(response.headers.get("cache-control")).toBe("private, max-age=30");
    expect(response.headers.get("etag")).toMatch(/^"[A-Za-z0-9_-]{27}"$/);
  });

  it("answers 304 when the ETag still matches, 200 after a change", async () => {
    const first = await runtime(full, "GET", "/v1/runtime/customers/acme");
    expectContract("resolveCustomerById", 200, first.body);
    const etag = first.headers.get("etag") ?? "";
    const again = await runtime(full, "GET", "/v1/runtime/customers/acme", {
      headers: { "if-none-match": `"other", W/${etag}` },
    });
    expect(again.status).toBe(304);
    expect(again.body).toBeNull();
    expect(again.headers.get("etag")).toBe(etag);
    await t.db.update(customers).set({ name: "Acme Ltd" }).where(eq(customers.id, "acme"));
    const changed = await runtime(full, "GET", "/v1/runtime/customers/acme", {
      headers: { "if-none-match": etag },
    });
    expect(changed.status).toBe(200);
    expect(changed.headers.get("etag")).not.toBe(etag);
  });

  it.each([
    ["an unknown host", "/v1/runtime/resolve?host=nobody.example.com"],
    ["an invalid host", "/v1/runtime/resolve?host=bad_host!"],
    ["no host", "/v1/runtime/resolve"],
    ["a deleted customer", "/v1/runtime/resolve?host=gone.example.com"],
    ["a dedicated customer", "/v1/runtime/customers/solo"],
    ["an unknown customer", "/v1/runtime/customers/nobody"],
  ])("answers 404 for %s on a shared instance", async (_name, path) => {
    const response = await runtime(full, "GET", path);
    expect(response.status).toBe(404);
    expectContract("resolveCustomer", 404, response.body);
    expect((response.body as { code: string }).code).toBe("BK_P_CUSTOMER_NOT_FOUND");
  });

  it("keeps an instance inside its own product", async () => {
    const response = await runtime(otherProductToken, "GET", "/v1/runtime/customers/acme");
    expect(response.status).toBe(404);
    const own = await runtime(
      otherProductToken,
      "GET",
      "/v1/runtime/resolve?host=initech.example.com",
    );
    expect(own.status).toBe(200);
  });

  it("lets a dedicated instance reach its own customer only", async () => {
    expect((await runtime(dedicatedToken, "GET", "/v1/runtime/customers/solo")).status).toBe(200);
    expect((await runtime(dedicatedToken, "GET", "/v1/runtime/customers/acme")).status).toBe(404);
    expect(
      (await runtime(dedicatedToken, "GET", "/v1/runtime/resolve?host=acme.example.com")).status,
    ).toBe(404);
  });
});

describe("connection", () => {
  it("returns the decrypted connection of an active customer, never cached", async () => {
    const response = await runtime(full, "GET", "/v1/runtime/customers/acme/connection");
    expect(response.status).toBe(200);
    expectContract("getCustomerConnection", 200, response.body);
    expect(response.body).toEqual({
      engine: "postgres",
      connectionString: CONNECTION,
      connectionVersion: 1,
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("answers 409 for a customer without a database or not active", async () => {
    const noDatabase = await runtime(
      dedicatedToken,
      "GET",
      "/v1/runtime/customers/solo/connection",
    );
    expect(noDatabase.status).toBe(409);
    expectContract("getCustomerConnection", 409, noDatabase.body);
    await t.db.update(customers).set({ status: "suspended" }).where(eq(customers.id, "acme"));
    const suspended = await runtime(full, "GET", "/v1/runtime/customers/acme/connection");
    expect(suspended.status).toBe(409);
    expect((suspended.body as { code: string }).code).toBe("BK_P_CUSTOMER_NOT_ACTIVE");
    await t.db.update(customers).set({ status: "active" }).where(eq(customers.id, "acme"));
  });

  it("answers 404 outside the token's reach", async () => {
    const response = await runtime(full, "GET", "/v1/runtime/customers/solo/connection");
    expect(response.status).toBe(404);
  });
});

describe("heartbeat", () => {
  it("records release and health on the instance, shown to admins", async () => {
    const response = await runtime(resolveOnly, "POST", "/v1/runtime/heartbeat", {
      body: { release: "2026.12.1", health: "degraded", details: "slow db" },
    });
    expect(response.status).toBe(204);
    const list = await support("GET", `/v1/admin/instances?productId=${productId}`);
    expectContract("listInstances", 200, list.body);
    const instance = (list.body as { items: { id: string; lastHeartbeat: unknown }[] }).items.find(
      (item) => item.id === sharedInstance,
    );
    expect(instance?.lastHeartbeat).toEqual({
      release: "2026.12.1",
      health: "degraded",
      at: clock.toISOString(),
    });
  });

  it("refuses an invalid body", async () => {
    const response = await runtime(resolveOnly, "POST", "/v1/runtime/heartbeat", {
      body: { release: "has spaces", health: "fine" },
    });
    expect(response.status).toBe(422);
    expectContract("postHeartbeat", 422, response.body);
  });
});

describe("rate limit", () => {
  it("answers 429 with Retry-After past the per-token limit", async () => {
    const token = await newToken(sharedInstance, ["runtime:resolve"]);
    const statuses: number[] = [];
    // Sequential on purpose: this test exercises the limiter itself, one token, one counter.
    for (let i = 0; i < 51; i++) {
      statuses.push((await runtime(token, "GET", "/v1/runtime/customers/acme")).status);
    }
    expect(statuses.slice(0, 50).every((status) => status === 200)).toBe(true);
    const limited = await runtime(token, "GET", "/v1/runtime/customers/acme");
    expect(limited.status).toBe(429);
    expectContract("resolveCustomerById", 429, limited.body);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    // Other tokens keep their own budget.
    expect((await runtime(full, "GET", "/v1/runtime/customers/acme")).status).toBe(200);
  });
});
