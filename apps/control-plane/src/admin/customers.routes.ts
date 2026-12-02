/**
 * `/v1/admin/customers` (P8-06): create, list, read, change, brand, domains, lifecycle and bulk
 * actions. Lifecycle: PLATFORM.md §3.1. Jobs are queued here and run by the worker (P8-11).
 */
import { and, eq, exists, gt, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Hono } from "hono";

import { audit, changesOf, type Tx } from "../audit";
import type { Database } from "../db/client";
import type { CustomerStatus, JobKind } from "../db/enums";
import { customers, databaseServers, domains, jobs, plans, products } from "../db/schema";
import { newId } from "../ids";
import type { AppContext, AppEnv } from "../http/context";
import {
  decodeCursor,
  etagOf,
  ifMatchVersion,
  page,
  param,
  pgCode,
  pgConstraint,
  single,
  stale,
  UNIQUE_VIOLATION,
} from "../http/helpers";
import { conflict, invalid, notFound, validationError, type ProblemIssue } from "../http/problem";
import { adminRoute } from "../http/router";
import { body, parseOrThrow } from "../http/validation";

import { emitEvents, type WebhookEvent } from "../webhooks";

import { checkBrand } from "./brand";
import { customerSummaries, customerView } from "./read-models";
import {
  BrandBody,
  BulkInput,
  CustomerInput,
  CustomerListQuery,
  CustomerPatch,
  DeleteInput,
  DomainInput,
  hostname as hostnameSchema,
  PageQuery,
  SuspendInput,
} from "./schemas";

type CustomerRow = typeof customers.$inferSelect;
type CustomerChange = Partial<typeof customers.$inferInsert>;

const DAY_MS = 86_400_000;

async function loadCustomer(db: Database | Tx, customerId: string) {
  const [row] = await db.select().from(customers).where(eq(customers.id, customerId));
  if (row === undefined) throw notFound("Customer");
  return row;
}

/** Deleted customers are tombstones: readable, never changed again. */
function assertNotDeleted(row: CustomerRow) {
  if (row.status === "deleted") throw conflict("The customer is deleted.");
}

/** Updates one customer and bumps its version; with `version`, only if nobody changed it since. */
async function updateCustomer(
  db: Database | Tx,
  customerId: string,
  change: CustomerChange,
  now: Date,
  version?: number,
) {
  const [row] = await db
    .update(customers)
    .set({ ...change, version: sql`${customers.version} + 1`, updatedAt: now })
    .where(
      and(
        eq(customers.id, customerId),
        version === undefined ? undefined : eq(customers.version, version),
      ),
    )
    .returning();
  if (row === undefined) {
    await loadCustomer(db, customerId);
    throw stale();
  }
  return row;
}

/** Queues a job; a customer has at most one open job (database index). */
async function enqueueJob(
  db: Database | Tx,
  customer: Pick<CustomerRow, "id" | "productId">,
  kind: JobKind,
  at: Date,
  options: { params?: Record<string, unknown>; runAfter?: Date } = {},
) {
  try {
    await db.insert(jobs).values({
      id: newId("job", at.getTime()),
      kind,
      productId: customer.productId,
      customerId: customer.id,
      params: options.params ?? {},
      // The app clock, like every other timestamp the API writes.
      runAfter: options.runAfter ?? at,
      createdAt: at,
    });
  } catch (error) {
    if (pgCode(error) === UNIQUE_VIOLATION) {
      throw conflict("Another job is still open for this customer. Wait for it or cancel it.");
    }
    throw error;
  }
}

async function respond(c: AppContext, row: CustomerRow, status: 200 | 201 | 202 = 200) {
  return c.json(await customerView(c.get("deps").db, row), status, { ETag: etagOf(row.version) });
}

/** The fields a bulk action can change, as they were before it. */
const pick = (row: CustomerRow | undefined) =>
  row === undefined
    ? {}
    : {
        status: row.status,
        planId: row.planId,
        moduleOverrides: row.moduleOverrides,
        suspendedReason: row.suspendedReason,
      };

/** Webhook data of customer events (also sent by the worker's hosting switch). */
export const eventData = (row: CustomerRow) => ({
  customer: {
    id: row.id,
    productId: row.productId,
    name: row.name,
    status: row.status,
    hosting: row.hosting,
    planId: row.planId,
  },
});

/** Audit event + webhook event for one customer change, inside the write's transaction. */
async function record(
  tx: Tx,
  c: AppContext,
  row: CustomerRow,
  action: string,
  changes: Record<string, unknown>,
  event?: WebhookEvent,
) {
  await audit(tx, c, { action, target: { type: "customer", id: row.id }, changes });
  if (event !== undefined) {
    await emitEvents(
      tx,
      [{ type: event, productId: row.productId, data: eventData(row) }],
      c.get("deps").now(),
    );
  }
}

/** Loads the product and plan a customer would use; the plan must belong to the product. */
async function productAndPlan(db: Database | Tx, productId: string, planId: string) {
  const [product] = await db.select().from(products).where(eq(products.id, productId));
  if (product === undefined) throw invalid("productId", "No product with this ID");
  const [plan] = await db
    .select({ id: plans.id })
    .from(plans)
    .where(and(eq(plans.id, planId), eq(plans.productId, productId)));
  if (plan === undefined) throw invalid("planId", "No plan with this ID in the customer's product");
  return product;
}

function checkOverrides(
  catalog: readonly { key: string }[],
  overrides: { add: string[]; remove: string[] },
  prefix: string,
) {
  const keys = new Set(catalog.map((module) => module.key));
  const issues: ProblemIssue[] = (["add", "remove"] as const).flatMap((side) =>
    overrides[side]
      .map((key, index) => ({ key, index }))
      .filter(({ key }) => !keys.has(key))
      .map(({ key, index }) => ({
        path: `${prefix}.${side}.${index}`,
        code: "BK_P_VALIDATION",
        message: `"${key}" is not in the product's module catalog`,
      })),
  );
  if (issues.length > 0) throw validationError(issues);
}

function hostnameConflict(error: unknown) {
  if (pgCode(error) !== UNIQUE_VIOLATION) return error;
  const constraint = pgConstraint(error);
  if (constraint === "domains_pkey")
    return conflict("This hostname belongs to a customer already.");
  if (constraint === "domains_one_primary_per_customer")
    return conflict("The customer already has a primary hostname.");
  if (constraint === "customers_pkey")
    return conflict("A customer with this ID exists (IDs are never reused).");
  return conflict("The change conflicts with an existing record.");
}

/** Escapes `%`, `_` and `\` for `ILIKE`. */
const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

export function customerRoutes(app: Hono<AppEnv>) {
  adminRoute(app, "get", "/v1/admin/customers", "support", async (c) => {
    const { db } = c.get("deps");
    const query = c.req.query();
    const { limit, cursor } = parseOrThrow(PageQuery, query);
    const filters = parseOrThrow(CustomerListQuery, query);
    const after = decodeCursor(cursor);
    const conditions: (SQL | undefined)[] = [
      after === undefined ? undefined : gt(customers.id, after),
      filters.productId === undefined ? undefined : eq(customers.productId, filters.productId),
      filters.status === undefined || filters.status.length === 0
        ? undefined
        : inArray(customers.status, filters.status),
      filters.hosting === undefined ? undefined : eq(customers.hosting, filters.hosting),
    ];
    const q = filters.q?.trim();
    if (q) {
      const pattern = likePattern(q);
      conditions.push(
        or(
          ilike(customers.id, pattern),
          ilike(customers.name, pattern),
          exists(
            db
              .select({ one: sql`1` })
              .from(domains)
              .where(and(eq(domains.customerId, customers.id), ilike(domains.hostname, pattern))),
          ),
        ),
      );
    }
    const rows = await db
      .select()
      .from(customers)
      .where(and(...conditions))
      .orderBy(customers.id)
      .limit(limit + 1);
    const result = page(rows, limit, (row) => row.id);
    return c.json({
      items: await customerSummaries(db, result.items),
      nextCursor: result.nextCursor,
    });
  });

  adminRoute(app, "post", "/v1/admin/customers", "owner", async (c) => {
    const { db, now } = c.get("deps");
    const input = await body(c, CustomerInput);
    const brand = checkBrand(input.brand, input.id, "brand");
    const product = await productAndPlan(db, input.productId, input.planId);
    checkOverrides(product.modules, input.moduleOverrides, "moduleOverrides");
    const hostnames = input.domains.map((domain) => domain.hostname);
    if (new Set(hostnames).size !== hostnames.length) {
      throw invalid("domains", "Each hostname may appear once");
    }
    if (input.domains.filter((domain) => domain.primary).length > 1) {
      throw invalid("domains", "At most one hostname can be primary");
    }
    const serverId = input.serverId ?? product.defaultServerId ?? undefined;
    if (input.serverId !== undefined) {
      const [server] = await db
        .select({ engine: databaseServers.engine })
        .from(databaseServers)
        .where(eq(databaseServers.id, input.serverId));
      if (server === undefined) throw invalid("serverId", "No database server with this ID");
      if (server.engine !== product.databaseEngine) {
        throw invalid(
          "serverId",
          `The server runs ${server.engine}, the product needs ${product.databaseEngine}`,
        );
      }
    }

    const at = now();
    try {
      const row = await db.transaction(async (tx) => {
        const created = single(
          await tx
            .insert(customers)
            .values({
              id: input.id,
              productId: input.productId,
              name: input.name,
              hosting: input.hosting,
              planId: input.planId,
              moduleOverrides: input.moduleOverrides,
              brand,
              metadata: input.metadata,
              createdAt: at,
              updatedAt: at,
            })
            .returning(),
        );
        if (input.domains.length > 0) {
          await tx
            .insert(domains)
            .values(input.domains.map((domain) => ({ ...domain, customerId: input.id })));
        }
        await enqueueJob(tx, created, "provision", now(), {
          params: serverId === undefined ? {} : { serverId },
        });
        await record(
          tx,
          c,
          created,
          "customer.create",
          {
            name: input.name,
            productId: input.productId,
            planId: input.planId,
            hosting: input.hosting,
            moduleOverrides: input.moduleOverrides,
            domains: input.domains,
            metadata: input.metadata,
          },
          "customer.created",
        );
        return created;
      });
      return await respond(c, row, 201);
    } catch (error) {
      throw hostnameConflict(error);
    }
  });

  adminRoute(app, "post", "/v1/admin/customers/bulk", "support", async (c) => {
    const { db, now } = c.get("deps");
    const { customerIds, action } = await body(c, BulkInput);
    const rows = await db.select().from(customers).where(inArray(customers.id, customerIds));
    const byId = new Map(rows.map((row) => [row.id, row]));
    const issues: ProblemIssue[] = [];
    const issue = (index: number, message: string) =>
      issues.push({ path: `customerIds.${index}`, code: "BK_P_VALIDATION", message });

    const allowed: Record<string, CustomerStatus[]> = {
      suspend: ["active"],
      resume: ["suspended"],
    };
    const catalogs = new Map(
      (
        await db
          .select({ id: products.id, modules: products.modules })
          .from(products)
          .where(inArray(products.id, [...new Set(rows.map((row) => row.productId))]))
      ).map((row) => [row.id, new Set(row.modules.map((module) => module.key))]),
    );
    let planProductId: string | undefined;
    if (action.type === "setPlan") {
      const [plan] = await db
        .select({ productId: plans.productId })
        .from(plans)
        .where(eq(plans.id, action.planId));
      if (plan === undefined) throw invalid("action.planId", "No plan with this ID");
      planProductId = plan.productId;
    }
    customerIds.forEach((id, index) => {
      const row = byId.get(id);
      if (row === undefined) return issue(index, `No customer "${id}"`);
      if (row.status === "deleted") return issue(index, `"${id}" is deleted`);
      const statuses = allowed[action.type];
      if (statuses !== undefined && !statuses.includes(row.status as CustomerStatus)) {
        return issue(
          index,
          `"${id}" is ${row.status}; ${action.type} needs ${statuses.join(" or ")}`,
        );
      }
      if (planProductId !== undefined && row.productId !== planProductId) {
        return issue(index, `The plan belongs to another product than "${id}"`);
      }
      if (action.type === "addModules" || action.type === "removeModules") {
        const missing = action.modules.filter((key) => !catalogs.get(row.productId)?.has(key));
        if (missing.length > 0)
          return issue(index, `Not in "${id}"'s catalog: ${missing.join(", ")}`);
      }
    });
    if (issues.length > 0) throw validationError(issues);

    // All or nothing: one statement per action, in one transaction.
    const at = now();
    const bump = { version: sql`${customers.version} + 1`, updatedAt: at };
    const updated = await db.transaction(async (tx) => {
      const changed = await applyBulk(tx);
      const event: WebhookEvent =
        action.type === "suspend"
          ? "customer.suspended"
          : action.type === "resume"
            ? "customer.resumed"
            : "customer.updated";
      await audit(
        tx,
        c,
        changed.map((row) => ({
          action: `customer.bulk.${action.type}`,
          target: { type: "customer", id: row.id },
          changes: { ...action, before: pick(byId.get(row.id)) },
        })),
      );
      await emitEvents(
        tx,
        changed.map((row) => ({ type: event, productId: row.productId, data: eventData(row) })),
        at,
      );
      return changed;
    });
    async function applyBulk(tx: Tx) {
      const where = inArray(customers.id, customerIds);
      if (action.type === "suspend") {
        return tx
          .update(customers)
          .set({ ...bump, status: "suspended", suspendedReason: action.reason ?? null })
          .where(where)
          .returning();
      }
      if (action.type === "resume") {
        return tx
          .update(customers)
          .set({ ...bump, status: "active", suspendedReason: null })
          .where(where)
          .returning();
      }
      if (action.type === "setPlan") {
        return tx
          .update(customers)
          .set({ ...bump, planId: action.planId })
          .where(where)
          .returning();
      }
      const values = rows.map((row) => {
        const { add, remove } = row.moduleOverrides;
        const next =
          action.type === "addModules"
            ? {
                add: [...new Set([...add, ...action.modules])],
                remove: remove.filter((key) => !action.modules.includes(key)),
              }
            : {
                add: add.filter((key) => !action.modules.includes(key)),
                remove: [...new Set([...remove, ...action.modules])],
              };
        return sql`(${row.id}, ${JSON.stringify(next)}::jsonb)`;
      });
      await tx.execute(
        sql`update ${customers} as t
            set module_overrides = v.overrides, version = t.version + 1, updated_at = ${at.toISOString()}
            from (values ${sql.join(values, sql`, `)}) as v(id, overrides)
            where t.id = v.id`,
      );
      return tx.select().from(customers).where(where);
    }
    const order = new Map(customerIds.map((id, index) => [id, index]));
    updated.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    return c.json({ items: await customerSummaries(db, updated) });
  });

  adminRoute(app, "get", "/v1/admin/customers/:customerId", "support", async (c) => {
    const row = await loadCustomer(c.get("deps").db, param(c, "customerId"));
    return respond(c, row);
  });

  adminRoute(app, "patch", "/v1/admin/customers/:customerId", "support", async (c) => {
    const { db, now } = c.get("deps");
    const customerId = param(c, "customerId");
    const version = ifMatchVersion(c);
    const input = await body(c, CustomerPatch);
    const current = await loadCustomer(db, customerId);
    assertNotDeleted(current);
    if (current.version !== version) throw stale();
    if (input.planId !== undefined) await productAndPlan(db, current.productId, input.planId);
    if (input.moduleOverrides !== undefined) {
      const product = single(
        await db
          .select({ modules: products.modules })
          .from(products)
          .where(eq(products.id, current.productId)),
      );
      checkOverrides(product.modules, input.moduleOverrides, "moduleOverrides");
    }
    const { hosting, ...change } = input;
    const switching = hosting !== undefined && hosting !== current.hosting;
    if (switching && current.status !== "active") {
      throw conflict("Only active customers can switch hosting mode.");
    }

    const row = await db.transaction(async (tx) => {
      // Switching hosting mode is a job (PLATFORM.md §4): the mode changes when it finishes.
      if (switching)
        await enqueueJob(tx, current, "switch-hosting", now(), { params: { to: hosting } });
      const updated = await updateCustomer(tx, customerId, change, now(), version);
      await record(
        tx,
        c,
        updated,
        "customer.update",
        {
          ...changesOf(current, change),
          ...(switching ? { hosting: { from: current.hosting, to: hosting, pending: true } } : {}),
        },
        "customer.updated",
      );
      return updated;
    });
    return respond(c, row);
  });

  adminRoute(app, "put", "/v1/admin/customers/:customerId/brand", "support", async (c) => {
    const { db, now } = c.get("deps");
    const customerId = param(c, "customerId");
    const version = ifMatchVersion(c);
    const brand = checkBrand(await body(c, BrandBody), customerId, "");
    const current = await loadCustomer(db, customerId);
    assertNotDeleted(current);
    const row = await db.transaction(async (tx) => {
      const updated = await updateCustomer(tx, customerId, { brand }, now(), version);
      await record(
        tx,
        c,
        updated,
        "customer.brand.update",
        changesOf(current.brand, brand),
        "customer.updated",
      );
      return updated;
    });
    return respond(c, row);
  });

  adminRoute(app, "post", "/v1/admin/customers/:customerId/domains", "support", async (c) => {
    const { db, now } = c.get("deps");
    const customerId = param(c, "customerId");
    const domain = await body(c, DomainInput);
    assertNotDeleted(await loadCustomer(db, customerId));
    try {
      await db.transaction(async (tx) => {
        if (domain.primary) {
          await tx
            .update(domains)
            .set({ primary: false })
            .where(and(eq(domains.customerId, customerId), eq(domains.primary, true)));
        }
        await tx.insert(domains).values({ ...domain, customerId });
        const updated = await updateCustomer(tx, customerId, {}, now());
        await record(tx, c, updated, "customer.domain.add", domain, "customer.updated");
      });
    } catch (error) {
      throw hostnameConflict(error);
    }
    return c.json(domain, 201);
  });

  adminRoute(
    app,
    "delete",
    "/v1/admin/customers/:customerId/domains/:hostname",
    "support",
    async (c) => {
      const { db, now } = c.get("deps");
      const customerId = param(c, "customerId");
      const hostname = parseOrThrow(hostnameSchema, param(c, "hostname"));
      assertNotDeleted(await loadCustomer(db, customerId));
      await db.transaction(async (tx) => {
        const removed = await tx
          .delete(domains)
          .where(and(eq(domains.customerId, customerId), eq(domains.hostname, hostname)))
          .returning({ hostname: domains.hostname });
        if (removed.length === 0) throw notFound("Hostname");
        const updated = await updateCustomer(tx, customerId, {}, now());
        await record(tx, c, updated, "customer.domain.remove", { hostname }, "customer.updated");
      });
      return c.body(null, 204);
    },
  );

  adminRoute(app, "post", "/v1/admin/customers/:customerId/suspend", "support", async (c) => {
    const { db, now } = c.get("deps");
    const customerId = param(c, "customerId");
    const { reason } = await body(c, SuspendInput, { optional: true });
    const current = await loadCustomer(db, customerId);
    if (current.status !== "active") {
      throw conflict(`Only active customers can be suspended (this one is ${current.status}).`);
    }
    const row = await db.transaction(async (tx) => {
      const updated = await updateCustomer(
        tx,
        customerId,
        { status: "suspended", suspendedReason: reason ?? null },
        now(),
        current.version,
      );
      await record(
        tx,
        c,
        updated,
        "customer.suspend",
        { status: { from: current.status, to: "suspended" }, reason: reason ?? null },
        "customer.suspended",
      );
      return updated;
    });
    return respond(c, row);
  });

  adminRoute(app, "post", "/v1/admin/customers/:customerId/resume", "support", async (c) => {
    const { db, now } = c.get("deps");
    const customerId = param(c, "customerId");
    const current = await loadCustomer(db, customerId);
    if (current.status !== "suspended" && current.status !== "deleting") {
      throw conflict(
        `Only suspended or deleting customers can be resumed (this one is ${current.status}).`,
      );
    }
    const at = now();
    const row = await db.transaction(async (tx) => {
      if (current.status === "deleting") {
        // Stop the scheduled drop; the database was kept during the grace period.
        await tx
          .update(jobs)
          .set({ status: "cancelled", finishedAt: at })
          .where(
            and(
              eq(jobs.customerId, customerId),
              eq(jobs.kind, "delete"),
              inArray(jobs.status, ["queued", "paused"]),
            ),
          );
      }
      const updated = await updateCustomer(
        tx,
        customerId,
        { status: "active", suspendedReason: null, deleteAfter: null },
        at,
        current.version,
      );
      await record(
        tx,
        c,
        updated,
        "customer.resume",
        { status: { from: current.status, to: "active" } },
        "customer.resumed",
      );
      return updated;
    });
    return respond(c, row);
  });

  adminRoute(app, "post", "/v1/admin/customers/:customerId/delete", "owner", async (c) => {
    const { db, now } = c.get("deps");
    const customerId = param(c, "customerId");
    const { confirm } = await body(c, DeleteInput);
    if (confirm !== customerId) throw invalid("confirm", "Type the customer ID to confirm");
    const current = await loadCustomer(db, customerId);
    if (current.status !== "suspended" && current.status !== "failed") {
      throw conflict(`Suspend the customer before deleting it (it is ${current.status}).`);
    }
    const product = single(
      await db
        .select({ grace: products.deletionGraceDays })
        .from(products)
        .where(eq(products.id, current.productId)),
    );
    const at = now();
    const deleteAfter = new Date(at.getTime() + product.grace * DAY_MS);
    const row = await db.transaction(async (tx) => {
      await enqueueJob(tx, current, "delete", at, { runAfter: deleteAfter });
      const updated = await updateCustomer(
        tx,
        customerId,
        { status: "deleting", deleteAfter },
        at,
        current.version,
      );
      await record(
        tx,
        c,
        updated,
        "customer.delete",
        { status: { from: current.status, to: "deleting" }, deleteAfter },
        "customer.deleting",
      );
      return updated;
    });
    return respond(c, row, 202);
  });

  adminRoute(
    app,
    "post",
    "/v1/admin/customers/:customerId/retry-provisioning",
    "support",
    async (c) => {
      const { db, now } = c.get("deps");
      const customerId = param(c, "customerId");
      const current = await loadCustomer(db, customerId);
      if (current.status !== "failed") {
        throw conflict(
          `Only failed customers can retry provisioning (this one is ${current.status}).`,
        );
      }
      const row = await db.transaction(async (tx) => {
        await enqueueJob(tx, current, "provision", now());
        const updated = await updateCustomer(
          tx,
          customerId,
          { status: "provisioning" },
          now(),
          current.version,
        );
        await record(tx, c, updated, "customer.retry-provisioning", {
          status: { from: "failed", to: "provisioning" },
        });
        return updated;
      });
      return respond(c, row, 202);
    },
  );
}
