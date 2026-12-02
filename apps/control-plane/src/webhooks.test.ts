import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { jobs, webhooks } from "./db/schema";
import { newId } from "./ids";
import { brandFor, createTestApp, expectContract, OWNER, SUPPORT } from "./test-app";
import { PGLITE_SETUP_TIMEOUT } from "./test-db";
import {
  deliverWebhook,
  isPrivateAddress,
  retryDelayMs,
  SIGNATURE_HEADER,
  signWebhook,
  verifyWebhookSignature,
  webhookUrlProblem,
} from "./webhooks";

describe("signatures", () => {
  const at = new Date("2026-12-02T08:00:00Z");
  const header = signWebhook("whsec_x", '{"a":1}', at);

  it("signs as t=<unix>,v1=<hex> and verifies within five minutes", () => {
    expect(header).toMatch(/^t=1796198400,v1=[0-9a-f]{64}$/);
    expect(verifyWebhookSignature("whsec_x", '{"a":1}', header, at)).toBe(true);
    expect(
      verifyWebhookSignature("whsec_x", '{"a":1}', header, new Date(at.getTime() + 299_000)),
    ).toBe(true);
  });

  it.each([
    ["another secret", "whsec_y", '{"a":1}', header, at],
    ["another body", "whsec_x", '{"a":2}', header, at],
    ["an old signature", "whsec_x", '{"a":1}', header, new Date(at.getTime() + 301_000)],
    ["garbage", "whsec_x", '{"a":1}', "nonsense", at],
    ["a short v1", "whsec_x", '{"a":1}', "t=1796198400,v1=ab", at],
  ])("rejects %s", (_name, secret, body, signature, now) => {
    expect(verifyWebhookSignature(secret, body, signature, now)).toBe(false);
  });
});

describe("SSRF policy", () => {
  it.each([
    "10.0.0.1",
    "127.0.0.1",
    "0.0.0.0",
    "100.64.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "192.168.1.1",
    "224.0.0.1",
    "::",
    "::1",
    "[::1]",
    "fd00::1",
    "fe80::1",
    "ff02::1",
    "::ffff:127.0.0.1",
  ])("treats %s as private", (address) => {
    expect(isPrivateAddress(address)).toBe(true);
  });

  it.each(["8.8.8.8", "172.32.0.1", "100.128.0.1", "2606:4700::1111", "example.com"])(
    "treats %s as public",
    (address) => {
      expect(isPrivateAddress(address)).toBe(false);
    },
  );

  it.each([
    ["not a url", "Not a valid URL"],
    ["http://hooks.example.com", "Must be an https:// URL"],
    ["https://user:pw@hooks.example.com", "Credentials in the URL are not allowed"],
    ["https://localhost/x", "Private, loopback and link-local addresses are refused"],
    ["https://api.localhost/x", "Private, loopback and link-local addresses are refused"],
    ["https://169.254.169.254/latest", "Private, loopback and link-local addresses are refused"],
    ["https://[::1]/x", "Private, loopback and link-local addresses are refused"],
  ])("refuses %s", (url, problem) => {
    expect(webhookUrlProblem(url, false)).toBe(problem);
  });

  it("accepts public https URLs, and private ones only when allowed", () => {
    expect(webhookUrlProblem("https://hooks.example.com/bk", false)).toBeUndefined();
    expect(webhookUrlProblem("https://10.0.0.5/bk", true)).toBeUndefined();
    expect(webhookUrlProblem("http://10.0.0.5/bk", true)).toBe("Must be an https:// URL");
  });

  it("backs off 1, 2, 4 … minutes, capped at an hour", () => {
    expect([1, 2, 3, 7, 8, 20].map(retryDelayMs)).toEqual([
      60_000, 120_000, 240_000, 3_600_000, 3_600_000, 3_600_000,
    ]);
  });
});

describe("webhooks (admin) and delivery", () => {
  let clock = new Date("2026-12-02T08:00:00Z");
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let owner: Awaited<ReturnType<typeof t.signIn>>;
  let support: Awaited<ReturnType<typeof t.signIn>>;
  let webhookId = "";
  let secret = "";
  let productId = "";
  let planId = "";

  beforeAll(async () => {
    t = await createTestApp({ now: () => clock });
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
    const plan = await owner("POST", `/v1/admin/products/${productId}/plans`, {
      body: { name: "B", modules: [] },
    });
    planId = (plan.body as { id: string }).id;
  }, PGLITE_SETUP_TIMEOUT);
  afterAll(() => t.close());

  const createCustomer = (id: string) =>
    owner("POST", "/v1/admin/customers", {
      body: { id, productId, planId, name: id, hosting: "shared", brand: brandFor(id) },
    });
  const deliveryJobs = () => t.db.select().from(jobs).where(eq(jobs.kind, "deliver-webhook"));

  it("creates a webhook, showing the secret once and storing it encrypted", async () => {
    const response = await owner("POST", "/v1/admin/webhooks", {
      body: {
        url: "https://hooks.example.com/bk",
        events: ["customer.created", "customer.suspended"],
      },
    });
    expect(response.status).toBe(201);
    expectContract("createWebhook", 201, response.body);
    expect(response.headers.get("cache-control")).toBe("no-store");
    ({ id: webhookId, secret } = response.body as { id: string; secret: string });
    expect(secret).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/);
    const [row] = await t.db.select().from(webhooks).where(eq(webhooks.id, webhookId));
    expect(row?.secret).toMatch(/^v1:test:/);
    expect(row?.secret).not.toContain(secret);

    const list = await owner("GET", "/v1/admin/webhooks");
    expectContract("listWebhooks", 200, list.body);
    expect(JSON.stringify(list.body)).not.toContain(secret);
  });

  it("refuses support, bad URLs and bad events", async () => {
    expect((await support("GET", "/v1/admin/webhooks")).status).toBe(403);
    const privateUrl = await owner("POST", "/v1/admin/webhooks", {
      body: { url: "https://127.0.0.1/x", events: ["customer.created"] },
    });
    expect(privateUrl.status).toBe(422);
    expectContract("createWebhook", 422, privateUrl.body);
    expect((privateUrl.body as { issues: { path: string }[] }).issues[0]?.path).toBe("url");
    const badEvents = await owner("POST", "/v1/admin/webhooks", {
      body: { url: "https://hooks.example.com", events: ["customer.created", "customer.created"] },
    });
    expect(badEvents.status).toBe(422);
    const unknown = await owner("PATCH", `/v1/admin/webhooks/${newId("whk")}`, {
      body: { active: false },
    });
    expect(unknown.status).toBe(404);
    expect((await owner("PATCH", `/v1/admin/webhooks/${webhookId}`, { body: {} })).status).toBe(
      422,
    );
  });

  it("queues one delivery job per subscribed event, in the write's transaction", async () => {
    expect((await createCustomer("acme")).status).toBe(201);
    const [job] = await deliveryJobs();
    expect(job).toMatchObject({
      kind: "deliver-webhook",
      customerId: null,
      productId,
      status: "queued",
      params: {
        webhookId,
        event: {
          type: "customer.created",
          data: { customer: { id: "acme", status: "provisioning" } },
        },
      },
    });
    // Not subscribed to customer.updated: no job.
    await owner("PATCH", "/v1/admin/customers/acme", {
      body: { name: "Acme Ltd" },
      headers: { "if-match": '"v1"' },
    });
    expect(await deliveryJobs()).toHaveLength(1);
  });

  it("delivers with a signature the receiver can verify", async () => {
    const [job] = await deliveryJobs();
    if (job === undefined) throw new Error("no job");
    let sent: { url: string; init: RequestInit } | undefined;
    const outcome = await deliverWebhook(job, {
      db: t.db,
      secrets: t.secrets,
      now: () => clock,
      lookup: () => Promise.resolve(["93.184.216.34"]),
      fetch: (url, init) => {
        sent = { url: String(url), init: init ?? {} };
        return Promise.resolve(new Response(null, { status: 204 }));
      },
    });
    expect(outcome).toBe("delivered");
    const headers = new Headers(sent?.init.headers);
    expect(sent?.url).toBe("https://hooks.example.com/bk");
    expect(sent?.init.redirect).toBe("manual");
    expect(
      verifyWebhookSignature(
        secret,
        String(sent?.init.body),
        headers.get(SIGNATURE_HEADER) ?? "",
        clock,
      ),
    ).toBe(true);
    const [after] = await t.db.select().from(jobs).where(eq(jobs.id, job.id));
    expect(after).toMatchObject({ status: "succeeded", attempts: 1, error: null });
    const list = await owner("GET", "/v1/admin/webhooks");
    expect((list.body as { items: { lastDelivery: unknown }[] }).items[0]?.lastDelivery).toEqual({
      at: clock.toISOString(),
      status: "delivered",
    });
  });

  it("retries with backoff, then fails after 24 hours", async () => {
    const [job] = await deliveryJobs();
    if (job === undefined) throw new Error("no job");
    const failing = {
      db: t.db,
      secrets: t.secrets,
      now: () => clock,
      lookup: () => Promise.resolve(["93.184.216.34"]),
      fetch: () => Promise.resolve(new Response("nope", { status: 500 })),
    };
    expect(await deliverWebhook({ ...job, attempts: 0 }, failing)).toBe("retry");
    const [retried] = await t.db.select().from(jobs).where(eq(jobs.id, job.id));
    expect(retried).toMatchObject({ status: "queued", attempts: 1 });
    expect(retried?.runAfter).toEqual(new Date(clock.getTime() + 60_000));
    expect(retried?.error).toContain("500");

    const thrown = { ...failing, fetch: () => Promise.reject(new TypeError("boom")) };
    expect(await deliverWebhook({ ...job, attempts: 1 }, thrown)).toBe("retry");
    const lookupFails = { ...failing, lookup: () => Promise.reject(new Error("ENOTFOUND")) };
    expect(await deliverWebhook({ ...job, attempts: 2 }, lookupFails)).toBe("retry");

    clock = new Date(clock.getTime() + 24 * 60 * 60_000);
    expect(await deliverWebhook({ ...job, attempts: 3 }, failing)).toBe("failed");
    const [failed] = await t.db.select().from(jobs).where(eq(jobs.id, job.id));
    expect(failed).toMatchObject({ status: "failed", attempts: 4 });
  });

  it("refuses hosts that resolve to private addresses", async () => {
    const [job] = await deliveryJobs();
    if (job === undefined) throw new Error("no job");
    let called = false;
    const outcome = await deliverWebhook(job, {
      db: t.db,
      secrets: t.secrets,
      now: () => clock,
      lookup: () => Promise.resolve(["93.184.216.34", "10.0.0.8"]),
      fetch: () => {
        called = true;
        return Promise.resolve(new Response(null, { status: 200 }));
      },
    });
    expect(outcome).toBe("failed");
    expect(called).toBe(false);
    // Allowed explicitly (local development): delivered without a lookup.
    const allowed = await deliverWebhook(job, {
      db: t.db,
      secrets: t.secrets,
      now: () => clock,
      allowPrivateWebhooks: true,
      fetch: () => Promise.resolve(new Response(null, { status: 200 })),
    });
    expect(allowed).toBe("delivered");
  });

  it("fails a delivery whose webhook was turned off or removed", async () => {
    const [job] = await deliveryJobs();
    if (job === undefined) throw new Error("no job");
    const deps = { db: t.db, secrets: t.secrets, now: () => clock };
    // A day passed in the previous test, so the earlier session has gone idle.
    owner = await t.signIn(OWNER);
    const off = await owner("PATCH", `/v1/admin/webhooks/${webhookId}`, {
      body: { active: false, events: ["customer.created"] },
    });
    expect(off.status).toBe(200);
    expectContract("updateWebhook", 200, off.body);
    expect(await deliverWebhook(job, deps)).toBe("failed");
    // Inactive webhooks get no new jobs.
    await createCustomer("globex");
    expect(await deliveryJobs()).toHaveLength(1);

    const removed = await owner("DELETE", `/v1/admin/webhooks/${webhookId}`);
    expect(removed.status).toBe(204);
    expect((await owner("DELETE", `/v1/admin/webhooks/${webhookId}`)).status).toBe(404);
    expect(await deliverWebhook(job, deps)).toBe("failed");
  });
});
