/**
 * Response shapes of the admin API (OpenAPI `Customer`, `CustomerSummary`, `Product`, …).
 * List screens get everything in one call: related rows are loaded with one query per table for
 * the whole page, never one per row (PLATFORM.md §9 rule 1). Secret columns are never selected.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";

import type { Database } from "../db/client";
import { single } from "../http/helpers";
import type { admins } from "../db/schema";
import {
  customerDatabases,
  customers,
  domains,
  instances,
  jobs,
  plans,
  products,
} from "../db/schema";

type CustomerRow = typeof customers.$inferSelect;
type ProductRow = typeof products.$inferSelect;
type PlanRow = typeof plans.$inferSelect;
type JobRow = typeof jobs.$inferSelect;
type AdminRow = typeof admins.$inferSelect;

const iso = (date: Date | null) => (date === null ? null : date.toISOString());

/** Copies only defined, non-null optional fields (the contract's optional fields are not nullable). */
function optional<T extends Record<string, unknown>>(fields: T) {
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== null && value !== undefined),
  ) as { [K in keyof T]?: NonNullable<T[K]> };
}

export const adminView = (row: AdminRow) => ({
  id: row.id,
  email: row.email,
  role: row.role,
  disabled: row.disabledAt !== null,
  createdAt: row.createdAt.toISOString(),
  lastLoginAt: iso(row.lastLoginAt),
});

/** Customers per product or plan, one grouped query. */
async function countCustomers(db: Database, column: "productId" | "planId", ids: string[]) {
  if (ids.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ id: customers[column], count: sql<number>`count(*)::int` })
    .from(customers)
    .where(and(inArray(customers[column], ids), sql`${customers.status} <> 'deleted'`))
    .groupBy(customers[column]);
  return new Map(rows.map((row) => [row.id, row.count]));
}

export async function productViews(db: Database, rows: ProductRow[]) {
  const counts = await countCustomers(
    db,
    "productId",
    rows.map((row) => row.id),
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    modules: row.modules,
    migration: row.migration,
    databaseEngine: row.databaseEngine,
    deletionGraceDays: row.deletionGraceDays,
    ...optional({
      defaultServerId: row.defaultServerId,
      currentRelease: row.currentRelease,
      composeTemplate: row.composeTemplate,
    }),
    createdAt: row.createdAt.toISOString(),
    customerCount: counts.get(row.id) ?? 0,
  }));
}

export async function planViews(db: Database, rows: PlanRow[]) {
  const counts = await countCustomers(
    db,
    "planId",
    rows.map((row) => row.id),
  );
  return rows.map((row) => ({
    id: row.id,
    productId: row.productId,
    name: row.name,
    modules: row.modules,
    limits: row.limits,
    customerCount: counts.get(row.id) ?? 0,
  }));
}

export const instanceView = (instance: typeof instances.$inferSelect) => ({
  id: instance.id,
  productId: instance.productId,
  kind: instance.kind,
  name: instance.name,
  customerId: instance.customerId,
  lastHeartbeat:
    instance.lastHeartbeatAt === null
      ? null
      : {
          release: instance.lastHeartbeatRelease,
          health: instance.lastHeartbeatHealth,
          at: instance.lastHeartbeatAt.toISOString(),
        },
});

export const jobView = (row: JobRow) => ({
  id: row.id,
  kind: row.kind,
  status: row.status,
  productId: row.productId,
  customerId: row.customerId,
  parentId: row.parentId,
  ...optional({ release: row.release }),
  steps: row.steps,
  attempts: row.attempts,
  error: row.error,
  createdAt: row.createdAt.toISOString(),
  finishedAt: iso(row.finishedAt),
});

/** Effective modules: plan modules + `add` − `remove`, limited to the product catalog. */
export function effectiveModules(
  catalog: readonly { key: string }[],
  planModules: readonly string[],
  overrides: { add: readonly string[]; remove: readonly string[] },
): string[] {
  const removed = new Set(overrides.remove);
  const wanted = new Set([...planModules, ...overrides.add]);
  return catalog.map((module) => module.key).filter((key) => wanted.has(key) && !removed.has(key));
}

/** `CustomerSummary` for each row, with 4 queries for the whole list. */
export async function customerSummaries(db: Database, rows: CustomerRow[]) {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const [domainRows, planRows, productRows, databaseRows] = await Promise.all([
    db
      .select()
      .from(domains)
      .where(inArray(domains.customerId, ids))
      .orderBy(desc(domains.primary), domains.hostname),
    db
      .select({ id: plans.id, modules: plans.modules })
      .from(plans)
      .where(inArray(plans.id, [...new Set(rows.map((row) => row.planId))])),
    db
      .select({ id: products.id, modules: products.modules })
      .from(products)
      .where(inArray(products.id, [...new Set(rows.map((row) => row.productId))])),
    db
      .select({
        customerId: customerDatabases.customerId,
        schemaRelease: customerDatabases.schemaRelease,
      })
      .from(customerDatabases)
      .where(inArray(customerDatabases.customerId, ids)),
  ]);
  const planModules = new Map(planRows.map((row) => [row.id, row.modules]));
  const catalogs = new Map(productRows.map((row) => [row.id, row.modules]));
  const releases = new Map(databaseRows.map((row) => [row.customerId, row.schemaRelease]));
  const domainsOf = Map.groupBy(domainRows, (row) => row.customerId);

  return rows.map((row) => ({
    id: row.id,
    productId: row.productId,
    name: row.name,
    status: row.status,
    hosting: row.hosting,
    planId: row.planId,
    modules: effectiveModules(
      catalogs.get(row.productId) ?? [],
      planModules.get(row.planId) ?? [],
      row.moduleOverrides,
    ),
    domains: (domainsOf.get(row.id) ?? []).map((domain) => ({
      hostname: domain.hostname,
      primary: domain.primary,
    })),
    schemaRelease: releases.get(row.id) ?? null,
    createdAt: row.createdAt.toISOString(),
  }));
}

export const customerDatabaseView = (
  row: Omit<typeof customerDatabases.$inferSelect, "connection">,
) => ({
  engine: row.engine,
  serverId: row.serverId,
  name: row.name,
  connectionVersion: row.connectionVersion,
  schemaRelease: row.schemaRelease,
  status: row.status,
  lastCheckedAt: iso(row.lastCheckedAt),
});

/** Database status columns only: the encrypted connection is never read here. */
export const customerDatabaseColumns = {
  customerId: customerDatabases.customerId,
  engine: customerDatabases.engine,
  serverId: customerDatabases.serverId,
  name: customerDatabases.name,
  login: customerDatabases.login,
  connectionVersion: customerDatabases.connectionVersion,
  schemaRelease: customerDatabases.schemaRelease,
  status: customerDatabases.status,
  lastCheckedAt: customerDatabases.lastCheckedAt,
};

/** The full `Customer`. */
export async function customerView(db: Database, row: CustomerRow) {
  const [summaries, [database], instanceRows, [latestJob]] = await Promise.all([
    customerSummaries(db, [row]),
    db
      .select(customerDatabaseColumns)
      .from(customerDatabases)
      .where(eq(customerDatabases.customerId, row.id)),
    db.select().from(instances).where(eq(instances.customerId, row.id)).orderBy(instances.id),
    db
      .select()
      .from(jobs)
      .where(eq(jobs.customerId, row.id))
      .orderBy(desc(jobs.createdAt), desc(jobs.id))
      .limit(1),
  ]);
  return {
    ...single(summaries),
    moduleOverrides: row.moduleOverrides,
    brand: row.brand,
    metadata: row.metadata,
    database: database === undefined ? null : customerDatabaseView(database),
    instances: instanceRows.map(instanceView),
    latestJob: latestJob === undefined ? null : jobView(latestJob),
    suspendedReason: row.suspendedReason,
    deleteAfter: iso(row.deleteAfter),
    updatedAt: row.updatedAt.toISOString(),
  };
}
