/**
 * `GET /v1/one-time/connections/{token}` (P8-11): a webhook migration runner fetches the
 * customer's connection here, once, within 5 minutes. No session or token: the URL is the key,
 * and only its SHA-256 is stored.
 */
import { createHash } from "node:crypto";

import { and, eq, gt, isNull } from "drizzle-orm";
import type { Hono } from "hono";

import { customerDatabases, oneTimeLinks } from "./db/schema";
import type { AppEnv } from "./http/context";
import { param } from "./http/helpers";
import { notFound } from "./http/problem";

export function oneTimeRoutes(app: Hono<AppEnv>) {
  app.get("/v1/one-time/connections/:oneTimeToken", async (c) => {
    const { db, secrets, now } = c.get("deps");
    const tokenHash = createHash("sha256").update(param(c, "oneTimeToken")).digest("hex");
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
