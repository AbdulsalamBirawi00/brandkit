/**
 * One-time links. No session or token: the URL is the key, and only its SHA-256 is stored.
 *
 * - `GET /v1/one-time/connections/{token}` (P8-11): a webhook migration runner fetches the
 *   customer's connection, once, within 5 minutes.
 * - `GET /v1/one-time/bundles/{token}` (P8-13): the owner's pipeline downloads the dedicated
 *   deployment bundle named by `deployment.requested`, once, within 10 minutes.
 */
import { createHash } from "node:crypto";

import { and, eq, gt, isNull } from "drizzle-orm";
import type { Hono } from "hono";

import { bundleResponse } from "./admin/instances.routes";
import { auditSystem } from "./audit";
import { customerDatabases, oneTimeLinks } from "./db/schema";
import { BundleError, buildBundle } from "./deploy/bundle";
import type { AppEnv } from "./http/context";
import { param } from "./http/helpers";
import { notFound } from "./http/problem";

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

export function oneTimeRoutes(app: Hono<AppEnv>) {
  app.get("/v1/one-time/bundles/:oneTimeToken", async (c) => {
    const deps = c.get("deps");
    const at = deps.now();
    try {
      // Using the link and building the bundle share one transaction: a bundle that cannot be
      // built leaves the link unused.
      const bundle = await deps.db.transaction(async (tx) => {
        const [link] = await tx
          .update(oneTimeLinks)
          .set({ usedAt: at })
          .where(
            and(
              eq(oneTimeLinks.tokenHash, hashOf(param(c, "oneTimeToken"))),
              eq(oneTimeLinks.kind, "bundle"),
              isNull(oneTimeLinks.usedAt),
              gt(oneTimeLinks.expiresAt, at),
            ),
          )
          .returning();
        if (link === undefined) throw notFound("Link");
        const built = await buildBundle(tx, deps, link.customerId, at);
        await auditSystem(
          tx,
          [
            {
              action: "bundle.download",
              target: { type: "customer", id: link.customerId },
              changes: {
                via: "one-time link",
                jobId: link.jobId,
                instanceId: built.instanceId,
                tokenId: built.tokenId,
                release: built.release,
              },
            },
          ],
          at,
        );
        return { customerId: link.customerId, zip: built.zip };
      });
      return bundleResponse(c, bundle.customerId, bundle.zip);
    } catch (error) {
      // The contract answers only 404 here: a link never says why it does not work.
      if (error instanceof BundleError) throw notFound("Link");
      throw error;
    }
  });

  app.get("/v1/one-time/connections/:oneTimeToken", async (c) => {
    const { db, secrets, now } = c.get("deps");
    const tokenHash = hashOf(param(c, "oneTimeToken"));
    const at = now();
    // Using the link and checking it are one statement, so two requests cannot both win.
    const [link] = await db
      .update(oneTimeLinks)
      .set({ usedAt: at })
      .where(
        and(
          eq(oneTimeLinks.tokenHash, tokenHash),
          eq(oneTimeLinks.kind, "connection"),
          isNull(oneTimeLinks.usedAt),
          gt(oneTimeLinks.expiresAt, at),
        ),
      )
      .returning();
    const [database] =
      link === undefined
        ? []
        : await db
            .select()
            .from(customerDatabases)
            .where(eq(customerDatabases.customerId, link.customerId));
    if (link === undefined || database === undefined || database.status === "dropped") {
      throw notFound("Link");
    }
    const connectionString = secrets.decrypt(database.connection, {
      table: "customer_databases",
      column: "connection",
      recordId: link.customerId,
    });
    return c.json(
      { engine: database.engine, connectionString, connectionVersion: database.connectionVersion },
      200,
      { "Cache-Control": "no-store" },
    );
  });
}
