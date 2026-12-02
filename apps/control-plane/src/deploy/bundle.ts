/**
 * Dedicated deployment bundles (P8-13, PLATFORM.md §4.1): a zip with `.env`, `brand.json` and,
 * when the product has a compose template, `compose.yaml`.
 *
 * Every bundle carries a **new** service token for the customer's dedicated instance (created with
 * the first bundle), scoped to that customer only. Earlier bundle tokens keep working until the
 * owner revokes them, so a running deployment is not cut off before its redeploy.
 */
import { createHash, randomBytes } from "node:crypto";

import { toClientBrand, type ResolvedBrand } from "@brandkit/core";
import { and, eq, inArray } from "drizzle-orm";

import { effectiveModules } from "../admin/read-models";
import type { Tx } from "../audit";
import type { Database } from "../db/client";
import {
  customerDatabases,
  customers,
  instances,
  jobs,
  oneTimeLinks,
  plans,
  products,
  serviceTokens,
} from "../db/schema";
import { newId } from "../ids";
import { newServiceToken } from "../runtime/tokens";
import type { SecretBox } from "../secrets";

import { createZip } from "./zip";

/** One-time bundle links from `deployment.requested` (PLATFORM.md §4.1). */
export const BUNDLE_LINK_MS = 10 * 60_000;

/** Why a bundle cannot be made; the admin API answers 409 with it, the worker fails the step. */
export class BundleError extends Error {}

export interface BundleDependencies {
  secrets: SecretBox;
  /** Public base URL of the control plane (`BRANDKIT_CONTROL_PLANE_URL`). */
  publicUrl?: string | undefined;
}

/** A `.env` value: single-quoted (literal for Docker Compose), double-quoted when it has a `'`. */
function envValue(value: string) {
  if (!value.includes("'")) return `'${value}'`;
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** Whether the customer runs, or is switching, on a dedicated deployment. */
async function wantsDedicated(db: Database | Tx, customer: typeof customers.$inferSelect) {
  if (customer.hosting === "dedicated") return true;
  const open = await db
    .select({ params: jobs.params })
    .from(jobs)
    .where(
      and(
        eq(jobs.customerId, customer.id),
        eq(jobs.kind, "switch-hosting"),
        inArray(jobs.status, ["queued", "running", "paused"]),
      ),
    );
  return open.some((job) => job.params["to"] === "dedicated");
}

/** Loads what a bundle needs and checks it can be made; throws {@link BundleError} if not. */
export async function bundleSource(
  db: Database | Tx,
  deps: BundleDependencies,
  customerId: string,
) {
  if (deps.publicUrl === undefined) {
    throw new BundleError(
      "Set PUBLIC_URL: the bundle tells the deployment where to reach the control plane.",
    );
  }
  const [row] = await db
    .select({ customer: customers, product: products, plan: plans, database: customerDatabases })
    .from(customers)
    .innerJoin(products, eq(products.id, customers.productId))
    .innerJoin(plans, eq(plans.id, customers.planId))
    .leftJoin(customerDatabases, eq(customerDatabases.customerId, customers.id))
    .where(eq(customers.id, customerId));
  if (row === undefined) throw new BundleError("The customer no longer exists.");
  const { customer, product, plan, database } = row;
  if (customer.status !== "active" && customer.status !== "suspended") {
    throw new BundleError(
      `The customer is ${customer.status}; bundles are for active or suspended customers.`,
    );
  }
  if (!(await wantsDedicated(db, customer))) {
    throw new BundleError("The customer is on shared hosting. Switch it to dedicated first.");
  }
  if (database === null || database.status === "dropped") {
    throw new BundleError("The customer has no database yet.");
  }
  if (product.composeTemplate !== null && product.currentRelease === null) {
    throw new BundleError("Set the product's currentRelease: compose.yaml needs an image tag.");
  }
  return { customer, product, plan, database, publicUrl: deps.publicUrl };
}

/**
 * Builds the bundle of one customer, creating its dedicated instance on first use and a new
 * service token every time. Run it inside the caller's transaction, next to its audit entry.
 */
export async function buildBundle(
  db: Database | Tx,
  deps: BundleDependencies,
  customerId: string,
  at: Date,
): Promise<{ zip: Buffer; instanceId: string; tokenId: string; release: string | null }> {
  const { customer, product, plan, database, publicUrl } = await bundleSource(db, deps, customerId);
  const release = product.currentRelease;

  await db
    .insert(instances)
    .values({
      id: newId("ins", at.getTime()),
      productId: product.id,
      kind: "dedicated",
      customerId,
      name: `${customerId} (dedicated)`,
      createdAt: at,
    })
    .onConflictDoNothing();
  const [instance] = await db
    .select({ id: instances.id })
    .from(instances)
    .where(and(eq(instances.customerId, customerId), eq(instances.kind, "dedicated")));
  if (instance === undefined) throw new Error("The dedicated instance was not created.");
  const tokenId = newId("tok", at.getTime());
  const { token, secretHash } = newServiceToken(tokenId);
  await db.insert(serviceTokens).values({
    id: tokenId,
    instanceId: instance.id,
    scopes: ["runtime:resolve", "runtime:connection"],
    label: `bundle ${at.toISOString()}`,
    secretHash,
    createdAt: at,
  });

  const connection = deps.secrets.decrypt(database.connection, {
    table: "customer_databases",
    column: "connection",
    recordId: customerId,
  });
  const env = [
    "# BrandKit dedicated deployment. Contains secrets: keep it out of version control.",
    `DATABASE_URL=${envValue(connection)}`,
    `BRANDKIT_CUSTOMER_ID=${envValue(customerId)}`,
    `BRANDKIT_MODULES=${envValue(effectiveModules(product.modules, plan.modules, customer.moduleOverrides).join(","))}`,
    `BRANDKIT_PLAN_LIMITS=${envValue(JSON.stringify(plan.limits))}`,
    `BRANDKIT_CONTROL_PLANE_URL=${envValue(publicUrl.replace(/\/$/, ""))}`,
    `BRANDKIT_SERVICE_TOKEN=${envValue(token)}`,
    "",
  ].join("\n");
  const brand = `${JSON.stringify(toClientBrand(customer.brand as unknown as ResolvedBrand), null, 2)}\n`;
  const entries = [
    { name: ".env", content: env },
    { name: "brand.json", content: brand },
    ...(product.composeTemplate === null || release === null
      ? []
      : [
          {
            name: "compose.yaml",
            content: product.composeTemplate.replaceAll("${IMAGE_TAG}", release),
          },
        ]),
  ];
  return { zip: createZip(entries, at), instanceId: instance.id, tokenId, release };
}

/** A one-time link to the bundle (10 minutes, used once); only its SHA-256 is stored. */
export async function createBundleLink(
  db: Database | Tx,
  input: { customerId: string; jobId: string },
  at: Date,
) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(at.getTime() + BUNDLE_LINK_MS);
  await db.insert(oneTimeLinks).values({
    tokenHash: createHash("sha256").update(token).digest("hex"),
    kind: "bundle",
    customerId: input.customerId,
    jobId: input.jobId,
    expiresAt,
    createdAt: at,
  });
  return { token, expiresAt };
}
