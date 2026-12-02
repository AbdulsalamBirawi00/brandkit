import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { customers, databaseServers, jobs } from "../db/schema";
import { newId } from "../ids";
import { brandFor, createTestApp, expectContract, OWNER, SUPPORT } from "../test-app";
import { CIPHERTEXT, PGLITE_SETUP_TIMEOUT } from "../test-db";

const clock = new Date("2026-12-02T08:00:00Z");
let t: Awaited<ReturnType<typeof createTestApp>>;
let owner: Awaited<ReturnType<typeof t.signIn>>;
let support: Awaited<ReturnType<typeof t.signIn>>;
let productId = "";
let basic = "";
let pro = "";
let otherPlan = "";

interface Customer {
  id: string;
  status: string;
  hosting: string;
  modules: string[];
  domains: { hostname: string; primary: boolean }[];
  latestJob: { kind: string; status: string } | null;
  deleteAfter: string | null;
}

const create = (id: string, extra: Record<string, unknown> = {}) =>
  owner("POST", "/v1/admin/customers", {
    body: {
      id,
      productId,
      planId: basic,
      name: id.toUpperCase(),
      hosting: "shared",
      brand: brandFor(id),
      ...extra,
    },
  });

/** Stands in for the provisioning worker (P8-11). */
const setStatus = (ids: string[], status: string) =>
  t.db.update(customers).set({ status }).where(inArray(customers.id, ids));

const finishJobs = (id: string) =>
  t.db
    .update(jobs)
    .set({ status: "succeeded" })
    .where(and(eq(jobs.customerId, id), inArray(jobs.status, ["queued", "running"])));

const etagOf = async (id: string) =>
  (await support("GET", `/v1/admin/customers/${id}`)).headers.get("etag") ?? "";

beforeAll(async () => {
  t = await createTestApp({ now: () => clock });
  owner = await t.signIn(OWNER);
  support = await t.signIn(SUPPORT);
  const product = await owner("POST", "/v1/admin/products", {
    body: {
      name: "POS",
      databaseEngine: "postgres",
      modules: [
        { key: "kitchen", label: "Kitchen" },
        { key: "delivery", label: "Delivery" },
        { key: "loyalty", label: "Loyalty" },
      ],
      migration: { type: "command", argv: ["migrate"] },
    },
  });
  productId = (product.body as { id: string }).id;
  const plan = (name: string, modules: string[], product = productId) =>
    owner("POST", `/v1/admin/products/${product}/plans`, { body: { name, modules } }).then(
      (response) => (response.body as { id: string }).id,
    );
  basic = await plan("Basic", ["kitchen"]);
  pro = await plan("Pro", ["kitchen", "delivery"]);
  const other = await owner("POST", "/v1/admin/products", {
    body: {
      name: "Other",
      databaseEngine: "postgres",
      modules: [],
      migration: { type: "command", argv: ["m"] },
    },
  });
  otherPlan = await plan("X", [], (other.body as { id: string }).id);
}, PGLITE_SETUP_TIMEOUT);
afterAll(() => t.close());

describe("create", () => {
  it("creates a provisioning customer with domains and a queued provision job", async () => {
    const response = await create("acme", {
      domains: [{ hostname: "POS.Acme.com", primary: true }, { hostname: "acme.example.com" }],
      moduleOverrides: { add: ["loyalty"], remove: ["kitchen"] },
      metadata: { crm: "A-1", seats: 4 },
    });
    expect(response.status).toBe(201);
    expectContract("createCustomer", 201, response.body);
    expect(response.headers.get("etag")).toBe('"v1"');
    const body = response.body as Customer;
    expect(body).toMatchObject({
      status: "provisioning",
      modules: ["loyalty"],
      domains: [
        { hostname: "pos.acme.com", primary: true },
        { hostname: "acme.example.com", primary: false },
      ],
      latestJob: { kind: "provision", status: "queued" },
      database: null,
      instances: [],
    });
  });

  it("is owner-only", async () => {
    const response = await support("POST", "/v1/admin/customers", { body: {} });
    expect(response.status).toBe(403);
  });

  it("never reuses an ID or a hostname", async () => {
    const duplicate = await create("acme");
    expect(duplicate.status).toBe(409);
    expectContract("createCustomer", 409, duplicate.body);
    const taken = await create("nova", { domains: [{ hostname: "pos.acme.com" }] });
    expect(taken.status).toBe(409);
    expect((taken.body as { detail: string }).detail).toMatch(/hostname/);
    expect((await support("GET", "/v1/admin/customers/nova")).status).toBe(404);
  });

  it("validates the brand with validateBrand and reports BK_E_* codes at brand.*", async () => {
    const response = await create("nova", {
      brand: {
        id: "nova",
        company: { name: "Nova" },
        theme: { modes: { light: { colors: { primary: "url(x)" } } } },
      },
    });
    expect(response.status).toBe(422);
    expectContract("createCustomer", 422, response.body);
    const [issue] = (response.body as { issues: { path: string; code: string }[] }).issues;
    expect(issue?.path).toMatch(/^brand\.theme/);
    expect(issue?.code).toMatch(/^BK_E_/);

    const mismatch = await create("nova", { brand: brandFor("other") });
    expect((mismatch.body as { issues: { path: string; code: string }[] }).issues[0]).toMatchObject(
      {
        path: "brand.id",
        code: "BK_E_ID_MISMATCH",
      },
    );
    const extending = await create("nova", { brand: { ...brandFor("nova"), extends: "acme" } });
    expect((extending.body as { issues: { path: string }[] }).issues[0]?.path).toBe(
      "brand.extends",
    );
  });

  it.each([
    ["an unknown product", { productId: newId("prd") }, "productId"],
    ["a plan of another product", { planId: "OTHER" }, "planId"],
    ["modules outside the catalog", { moduleOverrides: { add: ["spa"] } }, "moduleOverrides.add.0"],
    [
      "the same hostname twice",
      { domains: [{ hostname: "a.nova.com" }, { hostname: "A.nova.com" }] },
      "domains",
    ],
    [
      "two primary hostnames",
      {
        domains: [
          { hostname: "a.nova.com", primary: true },
          { hostname: "b.nova.com", primary: true },
        ],
      },
      "domains",
    ],
    ["an invalid hostname", { domains: [{ hostname: "nova_pos.com" }] }, "domains.0.hostname"],
    ["an invalid ID", { id: "Nova" }, "id"],
    ["an unknown server", { serverId: newId("srv") }, "serverId"],
  ])("refuses %s", async (_, extra, path) => {
    const body = { ...extra } as Record<string, unknown>;
    if (body["planId"] === "OTHER") body["planId"] = otherPlan;
    const response = await create((body["id"] as string | undefined) ?? "nova", body);
    expect(response.status).toBe(422);
    expect(
      (response.body as { issues: { path: string }[] }).issues.map((issue) => issue.path),
    ).toContain(path);
  });

  it("checks the server's engine and passes the server to the provision job", async () => {
    const mssql = newId("srv");
    const pg = newId("srv");
    await t.db.insert(databaseServers).values([
      { id: mssql, name: "mssql", engine: "sqlserver", host: "db", adminConnection: CIPHERTEXT },
      { id: pg, name: "pg", engine: "postgres", host: "db", adminConnection: CIPHERTEXT },
    ]);
    expect((await create("nova", { serverId: mssql })).status).toBe(422);
    expect((await create("nova", { serverId: pg })).status).toBe(201);
    const [job] = await t.db.select().from(jobs).where(eq(jobs.customerId, "nova"));
    expect(job?.params).toEqual({ serverId: pg });
  });
});

describe("list and read", () => {
  beforeAll(async () => {
    await create("zeta", {
      hosting: "dedicated",
      planId: pro,
      domains: [{ hostname: "zeta.example.org" }],
    });
    await setStatus(["acme", "zeta"], "active");
  });

  it("returns everything a list row shows, in one request", async () => {
    const response = await support("GET", "/v1/admin/customers");
    expect(response.status).toBe(200);
    expectContract("listCustomers", 200, response.body);
    const items = (response.body as { items: Customer[] }).items;
    expect(items.map((item) => item.id)).toEqual(["acme", "nova", "zeta"]);
    expect(items[2]).toMatchObject({ modules: ["kitchen", "delivery"], hosting: "dedicated" });
  });

  it.each([
    ["status=active", ["acme", "zeta"]],
    ["status=provisioning,suspended", ["nova"]],
    ["hosting=dedicated", ["zeta"]],
    ["q=ZET", ["zeta"]],
    ["q=example.org", ["zeta"]],
    ["q=a.c", []],
    ["q=%25", []],
    [`productId=${newId("prd")}`, []],
  ])("filters by %s", async (query, ids) => {
    const response = await support("GET", `/v1/admin/customers?${query}`);
    expect((response.body as { items: Customer[] }).items.map((item) => item.id)).toEqual(ids);
  });

  it("paginates with a cursor and refuses bad filters", async () => {
    const first = await support("GET", "/v1/admin/customers?limit=2");
    const { nextCursor } = first.body as { nextCursor: string };
    const second = await support("GET", `/v1/admin/customers?limit=2&cursor=${nextCursor}`);
    expect((second.body as { items: Customer[] }).items.map((item) => item.id)).toEqual(["zeta"]);
    expect((second.body as { nextCursor: null }).nextCursor).toBeNull();
    expect((await support("GET", "/v1/admin/customers?status=paused")).status).toBe(422);
    expect((await support("GET", "/v1/admin/customers?limit=500")).status).toBe(422);
  });

  it("reads one customer with an ETag, or 404", async () => {
    const response = await support("GET", "/v1/admin/customers/acme");
    expectContract("getCustomer", 200, response.body);
    expect(response.headers.get("etag")).toMatch(/^"v\d+"$/);
    const missing = await support("GET", "/v1/admin/customers/ghost");
    expect(missing.status).toBe(404);
    expectContract("getCustomer", 404, missing.body);
  });
});

describe("update", () => {
  it("needs a current If-Match", async () => {
    const path = "/v1/admin/customers/acme";
    const missing = await support("PATCH", path, { body: { name: "Acme Inc" } });
    expect(missing.status).toBe(412);
    expectContract("updateCustomer", 412, missing.body);
    const etag = await etagOf("acme");
    const ok = await support("PATCH", path, {
      body: { name: "Acme Inc", planId: pro, metadata: { crm: "A-2" } },
      headers: { "if-match": etag },
    });
    expect(ok.status).toBe(200);
    expectContract("updateCustomer", 200, ok.body);
    expect(ok.body).toMatchObject({
      name: "Acme Inc",
      modules: ["delivery", "loyalty"],
      metadata: { crm: "A-2" },
    });
    expect(ok.headers.get("etag")).not.toBe(etag);
    expect(
      (await support("PATCH", path, { body: { name: "x" }, headers: { "if-match": etag } })).status,
    ).toBe(412);
  });

  it("refuses plans of another product and unknown modules", async () => {
    const etag = await etagOf("acme");
    const plan = await support("PATCH", "/v1/admin/customers/acme", {
      body: { planId: otherPlan },
      headers: { "if-match": etag },
    });
    expect(plan.status).toBe(422);
    const modules = await support("PATCH", "/v1/admin/customers/acme", {
      body: { moduleOverrides: { remove: ["spa"] } },
      headers: { "if-match": etag },
    });
    expect((modules.body as { issues: { path: string }[] }).issues[0]?.path).toBe(
      "moduleOverrides.remove.0",
    );
  });

  it("switches hosting through a job, and only for active customers", async () => {
    const notActive = await support("PATCH", "/v1/admin/customers/nova", {
      body: { hosting: "dedicated" },
      headers: { "if-match": await etagOf("nova") },
    });
    expect(notActive.status).toBe(409);
    await finishJobs("acme");
    const response = await support("PATCH", "/v1/admin/customers/acme", {
      body: { hosting: "dedicated" },
      headers: { "if-match": await etagOf("acme") },
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      hosting: "shared",
      latestJob: { kind: "switch-hosting", status: "queued" },
    });
    const again = await support("PATCH", "/v1/admin/customers/acme", {
      body: { hosting: "dedicated" },
      headers: { "if-match": await etagOf("acme") },
    });
    expect(again.status).toBe(409);
    await finishJobs("acme");
  });

  it("replaces the brand (validated, If-Match)", async () => {
    const path = "/v1/admin/customers/acme/brand";
    const brand = {
      ...brandFor("acme", "Acme Inc"),
      theme: { modes: { light: { colors: { primary: "#0a7d3b" } } } },
    };
    const stale = await support("PUT", path, { body: brand, headers: { "if-match": '"v1"' } });
    expect(stale.status).toBe(412);
    expectContract("putCustomerBrand", 412, stale.body);
    const ok = await support("PUT", path, {
      body: brand,
      headers: { "if-match": await etagOf("acme") },
    });
    expect(ok.status).toBe(200);
    expectContract("putCustomerBrand", 200, ok.body);
    expect((ok.body as { brand: unknown }).brand).toMatchObject(brand);
    const invalid = await support("PUT", path, {
      body: { ...brand, links: [{ label: "x", href: "javascript:alert(1)" }] },
      headers: { "if-match": await etagOf("acme") },
    });
    expect(invalid.status).toBe(422);
    expectContract("putCustomerBrand", 422, invalid.body);
    expect((await support("PUT", path, { body: [], headers: { "if-match": '"v1"' } })).status).toBe(
      422,
    );
    expect(
      (
        await support("PUT", "/v1/admin/customers/ghost/brand", {
          body: brandFor("ghost"),
          headers: { "if-match": '"v1"' },
        })
      ).status,
    ).toBe(404);
  });
});

describe("domains", () => {
  it("adds hostnames, moving the primary flag", async () => {
    const added = await support("POST", "/v1/admin/customers/acme/domains", {
      body: { hostname: "Shop.Acme.com", primary: true },
    });
    expect(added.status).toBe(201);
    expectContract("addCustomerDomain", 201, added.body);
    expect(added.body).toEqual({ hostname: "shop.acme.com", primary: true });
    const customer = (await support("GET", "/v1/admin/customers/acme")).body as Customer;
    expect(customer.domains.filter((domain) => domain.primary)).toEqual([
      { hostname: "shop.acme.com", primary: true },
    ]);
  });

  it("refuses taken and invalid hostnames", async () => {
    const taken = await support("POST", "/v1/admin/customers/nova/domains", {
      body: { hostname: "shop.acme.com" },
    });
    expect(taken.status).toBe(409);
    expectContract("addCustomerDomain", 409, taken.body);
    const invalid = await support("POST", "/v1/admin/customers/nova/domains", {
      body: { hostname: "-x.com" },
    });
    expect(invalid.status).toBe(422);
    expect(
      (await support("POST", "/v1/admin/customers/ghost/domains", { body: { hostname: "g.com" } }))
        .status,
    ).toBe(404);
  });

  it("removes hostnames", async () => {
    const etag = await etagOf("acme");
    const removed = await support("DELETE", "/v1/admin/customers/acme/domains/SHOP.acme.com");
    expect(removed.status).toBe(204);
    expect(await etagOf("acme")).not.toBe(etag);
    const missing = await support("DELETE", "/v1/admin/customers/acme/domains/shop.acme.com");
    expect(missing.status).toBe(404);
    expectContract("removeCustomerDomain", 404, missing.body);
    // Another customer's hostname is out of reach.
    expect((await support("DELETE", "/v1/admin/customers/nova/domains/pos.acme.com")).status).toBe(
      404,
    );
  });
});

describe("lifecycle", () => {
  it("suspends and resumes active customers only", async () => {
    const suspended = await support("POST", "/v1/admin/customers/acme/suspend", {
      body: { reason: "unpaid" },
    });
    expect(suspended.status).toBe(200);
    expectContract("suspendCustomer", 200, suspended.body);
    expect(suspended.body).toMatchObject({ status: "suspended", suspendedReason: "unpaid" });
    const twice = await support("POST", "/v1/admin/customers/acme/suspend");
    expect(twice.status).toBe(409);
    expectContract("suspendCustomer", 409, twice.body);
    const resumed = await support("POST", "/v1/admin/customers/acme/resume");
    expect(resumed.status).toBe(200);
    expectContract("resumeCustomer", 200, resumed.body);
    expect(resumed.body).toMatchObject({ status: "active", suspendedReason: null });
    expect((await support("POST", "/v1/admin/customers/acme/resume")).status).toBe(409);
    expect((await support("POST", "/v1/admin/customers/ghost/suspend")).status).toBe(404);
  });

  it("deletes only after a typed confirmation, owners only, suspended first", async () => {
    const path = "/v1/admin/customers/acme/delete";
    expect((await support("POST", path, { body: { confirm: "acme" } })).status).toBe(403);
    const typo = await owner("POST", path, { body: { confirm: "acm" } });
    expect(typo.status).toBe(422);
    expectContract("deleteCustomer", 422, typo.body);
    const active = await owner("POST", path, { body: { confirm: "acme" } });
    expect(active.status).toBe(409);
    await support("POST", "/v1/admin/customers/acme/suspend");
    const accepted = await owner("POST", path, { body: { confirm: "acme" } });
    expect(accepted.status).toBe(202);
    expectContract("deleteCustomer", 202, accepted.body);
    expect(accepted.body).toMatchObject({
      status: "deleting",
      deleteAfter: "2027-01-01T08:00:00.000Z",
      latestJob: { kind: "delete", status: "queued" },
    });
    const [job] = await t.db
      .select()
      .from(jobs)
      .where(and(eq(jobs.customerId, "acme"), eq(jobs.kind, "delete")));
    expect(job?.runAfter.toISOString()).toBe("2027-01-01T08:00:00.000Z");
  });

  it("resumes during the grace period and cancels the scheduled deletion", async () => {
    const resumed = await support("POST", "/v1/admin/customers/acme/resume");
    expect(resumed.body).toMatchObject({
      status: "active",
      deleteAfter: null,
      latestJob: { kind: "delete", status: "cancelled" },
    });
  });

  it("keeps deleted customers read-only", async () => {
    await setStatus(["zeta"], "deleted");
    const patch = await support("PATCH", "/v1/admin/customers/zeta", {
      body: { name: "z" },
      headers: { "if-match": await etagOf("zeta") },
    });
    expect(patch.status).toBe(409);
    expect(
      (await support("POST", "/v1/admin/customers/zeta/domains", { body: { hostname: "z.com" } }))
        .status,
    ).toBe(409);
  });

  it("retries provisioning for failed customers", async () => {
    expect((await support("POST", "/v1/admin/customers/nova/retry-provisioning")).status).toBe(409);
    await finishJobs("nova");
    await setStatus(["nova"], "failed");
    const response = await support("POST", "/v1/admin/customers/nova/retry-provisioning");
    expect(response.status).toBe(202);
    expectContract("retryProvisioning", 202, response.body);
    expect(response.body).toMatchObject({
      status: "provisioning",
      latestJob: { kind: "provision", status: "queued" },
    });
  });
});

describe("bulk", () => {
  beforeAll(async () => {
    await create("bulk-a");
    await create("bulk-b");
    await finishJobs("bulk-a");
    await finishJobs("bulk-b");
    await setStatus(["bulk-a", "bulk-b"], "active");
  });
  const bulk = (customerIds: string[], action: Record<string, unknown>) =>
    support("POST", "/v1/admin/customers/bulk", { body: { customerIds, action } });

  it("suspends and resumes many customers in one request", async () => {
    const suspended = await bulk(["bulk-b", "bulk-a"], { type: "suspend", reason: "audit" });
    expect(suspended.status).toBe(200);
    expectContract("bulkUpdateCustomers", 200, suspended.body);
    const items = (suspended.body as { items: Customer[] }).items;
    expect(items.map((item) => [item.id, item.status])).toEqual([
      ["bulk-b", "suspended"],
      ["bulk-a", "suspended"],
    ]);
    const resumed = await bulk(["bulk-a", "bulk-b"], { type: "resume" });
    expect(
      (resumed.body as { items: Customer[] }).items.every((item) => item.status === "active"),
    ).toBe(true);
  });

  it("changes nothing when any customer cannot take the action", async () => {
    const response = await bulk(["bulk-a", "ghost", "nova"], { type: "suspend" });
    expect(response.status).toBe(422);
    expectContract("bulkUpdateCustomers", 422, response.body);
    expect(
      (response.body as { issues: { path: string }[] }).issues.map((issue) => issue.path),
    ).toEqual(["customerIds.1", "customerIds.2"]);
    const [row] = await t.db.select().from(customers).where(eq(customers.id, "bulk-a"));
    expect(row?.status).toBe("active");
    expect((await bulk(["zeta"], { type: "setPlan", planId: pro })).status).toBe(422);
    expect((await bulk(["bulk-a"], { type: "setPlan", planId: otherPlan })).status).toBe(422);
    expect((await bulk(["bulk-a"], { type: "setPlan", planId: newId("pln") })).status).toBe(422);
    expect((await bulk(["bulk-a"], { type: "addModules", modules: ["spa"] })).status).toBe(422);
    expect((await bulk([], { type: "resume" })).status).toBe(422);
  });

  it("sets plans and adds or removes modules", async () => {
    const plan = await bulk(["bulk-a", "bulk-b"], { type: "setPlan", planId: pro });
    expect((plan.body as { items: Customer[] }).items[0]?.modules).toEqual(["kitchen", "delivery"]);
    const added = await bulk(["bulk-a", "bulk-b"], { type: "addModules", modules: ["loyalty"] });
    expect((added.body as { items: Customer[] }).items[1]?.modules).toEqual([
      "kitchen",
      "delivery",
      "loyalty",
    ]);
    const removed = await bulk(["bulk-a"], {
      type: "removeModules",
      modules: ["kitchen", "loyalty"],
    });
    expect((removed.body as { items: Customer[] }).items[0]?.modules).toEqual(["delivery"]);
    const [row] = await t.db.select().from(customers).where(eq(customers.id, "bulk-a"));
    expect(row?.moduleOverrides).toEqual({ add: [], remove: ["kitchen", "loyalty"] });
    const readded = await bulk(["bulk-a"], { type: "addModules", modules: ["kitchen"] });
    expect((readded.body as { items: Customer[] }).items[0]?.modules).toEqual([
      "kitchen",
      "delivery",
    ]);
  });
});
