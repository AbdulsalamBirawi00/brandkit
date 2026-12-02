/**
 * `/v1/runtime/*` (P8-08, PLATFORM.md §5): what product instances call per request.
 *
 * A shared instance reaches the shared customers of its product; a dedicated instance reaches its
 * own customer only. Anything else, deleted customers included, answers `404
 * BK_P_CUSTOMER_NOT_FOUND`, never another customer's data.
 */
import { createHash } from "node:crypto";

import { PlatformErrorCode } from "@brandkit/platform-contract";
import { toClientBrand, type ResolvedBrand } from "@brandkit/core";
import { and, eq, ne, type SQL } from "drizzle-orm";
import type { Hono } from "hono";
import { z } from "zod";

import { effectiveModules } from "../admin/read-models";
import { HOSTNAME } from "../admin/schemas";
import type { Database } from "../db/client";
import { customerDatabases, customers, domains, instances, plans, products } from "../db/schema";
import type { AppContext, AppEnv, RuntimeCaller } from "../http/context";
import { param } from "../http/helpers";
import { ProblemError } from "../http/problem";
import { runtimeRoute } from "../http/router";
import { body } from "../http/validation";

/** Fresh for 30 s; SDKs may serve a stale copy for 10 min when the control plane is down (§9). */
const CACHE_CONTROL = "private, max-age=30";

const notFound = () =>
  new ProblemError(PlatformErrorCode.CustomerNotFound, "No customer within this token's reach.");

/** The conditions that keep a caller inside its reach. */
function reach(caller: RuntimeCaller): SQL | undefined {
  const alive = ne(customers.status, "deleted");
  if (caller.kind === "dedicated") return and(alive, eq(customers.id, caller.customerId ?? ""));
  return and(alive, eq(customers.productId, caller.productId), eq(customers.hosting, "shared"));
}

/** Loads one reachable customer with its plan and the product catalog (one query). */
async function loadReachable(db: Database, caller: RuntimeCaller, where: SQL | undefined) {
  const [row] = await db
    .select({
      customer: customers,
      limits: plans.limits,
      planModules: plans.modules,
      catalog: products.modules,
    })
    .from(customers)
    .innerJoin(plans, eq(plans.id, customers.planId))
    .innerJoin(products, eq(products.id, customers.productId))
    .where(and(where, reach(caller)));
  if (row === undefined) throw notFound();
  return row;
}

function resolution(row: Awaited<ReturnType<typeof loadReachable>>) {
  const { customer } = row;
  return {
    customer: {
      id: customer.id,
      name: customer.name,
      status: customer.status,
      hosting: customer.hosting,
    },
    // Stored brands passed validateBrand and never extend another brand, so they are complete.
    brand: toClientBrand(customer.brand as unknown as ResolvedBrand),
    modules: effectiveModules(row.catalog, row.planModules, customer.moduleOverrides),
    plan: { id: customer.planId, limits: row.limits },
  };
}

/** Answers with an `ETag` of the body, or `304` when the client already has it. */
function respondCached(c: AppContext, value: unknown) {
  const json = JSON.stringify(value);
  const etag = `"${createHash("sha256").update(json).digest("base64url").slice(0, 27)}"`;
  const headers = { ETag: etag, "Cache-Control": CACHE_CONTROL };
  const known = (c.req.header("If-None-Match") ?? "")
    .split(",")
    .map((tag) => tag.trim().replace(/^W\//, ""));
  if (known.includes(etag)) return c.body(null, 304, headers);
  return c.body(json, 200, { ...headers, "Content-Type": "application/json" });
}

const HeartbeatInput = z.strictObject({
  release: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/, "Invalid release label"),
  health: z.enum(["ok", "degraded"]),
  details: z.string().max(1000).optional(),
});

export function runtimeRoutes(app: Hono<AppEnv>) {
  runtimeRoute(app, "get", "/v1/runtime/resolve", "runtime:resolve", async (c) => {
    const host = (c.req.query("host") ?? "").toLowerCase().replace(/\.$/, "");
    // An invalid host cannot belong to anyone: same answer as an unknown one.
    if (!HOSTNAME.test(host)) throw notFound();
    const { db } = c.get("deps");
    const [domain] = await db
      .select({ customerId: domains.customerId })
      .from(domains)
      .where(eq(domains.hostname, host));
    if (domain === undefined) throw notFound();
    const row = await loadReachable(db, c.get("caller"), eq(customers.id, domain.customerId));
    return respondCached(c, resolution(row));
  });

  runtimeRoute(app, "get", "/v1/runtime/customers/:customerId", "runtime:resolve", async (c) => {
    const row = await loadReachable(
      c.get("deps").db,
      c.get("caller"),
      eq(customers.id, param(c, "customerId")),
    );
    return respondCached(c, resolution(row));
  });

  runtimeRoute(
    app,
    "get",
    "/v1/runtime/customers/:customerId/connection",
    "runtime:connection",
    async (c) => {
      const { db, secrets } = c.get("deps");
      const customerId = param(c, "customerId");
      const { customer } = await loadReachable(db, c.get("caller"), eq(customers.id, customerId));
      if (customer.status !== "active") {
        throw new ProblemError(
          PlatformErrorCode.CustomerNotActive,
          `The customer is ${customer.status}; only active customers get a connection.`,
        );
      }
      const [database] = await db
        .select()
        .from(customerDatabases)
        .where(eq(customerDatabases.customerId, customerId));
      if (database === undefined || database.status === "dropped") {
        throw new ProblemError(
          PlatformErrorCode.CustomerNotActive,
          "The customer has no database.",
        );
      }
      const connectionString = secrets.decrypt(database.connection, {
        table: "customer_databases",
        column: "connection",
        recordId: customerId,
      });
      return c.json(
        {
          engine: database.engine,
          connectionString,
          connectionVersion: database.connectionVersion,
        },
        200,
        { "Cache-Control": "no-store" },
      );
    },
  );

  runtimeRoute(app, "post", "/v1/runtime/heartbeat", undefined, async (c) => {
    const { db, now } = c.get("deps");
    const input = await body(c, HeartbeatInput);
    await db
      .update(instances)
      .set({
        lastHeartbeatRelease: input.release,
        lastHeartbeatHealth: input.health,
        lastHeartbeatAt: now(),
      })
      .where(eq(instances.id, c.get("caller").instanceId));
    return c.body(null, 204);
  });
}
