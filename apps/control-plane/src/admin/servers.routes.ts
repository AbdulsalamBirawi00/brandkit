/**
 * `/v1/admin/database-servers` (P8-10): servers where customer databases are created. Owners
 * register them; the admin connection is tested first, stored encrypted and never returned.
 */
import { isIP } from "node:net";

import { and, count, eq, gt, inArray, ne } from "drizzle-orm";
import type { Hono } from "hono";
import { z } from "zod";

import { audit, changesOf } from "../audit";
import type { Database } from "../db/client";
import { DATABASE_ENGINES, type DatabaseEngine } from "../db/enums";
import { customerDatabases, databaseServers, products } from "../db/schema";
import type { AppContext, AppEnv } from "../http/context";
import { decodeCursor, page, param, pgCode, single, UNIQUE_VIOLATION } from "../http/helpers";
import { conflict, invalid, notFound } from "../http/problem";
import { adminRoute } from "../http/router";
import { body, parseOrThrow } from "../http/validation";
import { newId } from "../ids";

import { databaseNameOf } from "./databases.routes";
import { HOSTNAME, PageQuery } from "./schemas";

const name = z.string().trim().min(1).max(100);
const adminConnection = z.string().min(1).max(4096);
const host = z
  .string()
  .trim()
  .toLowerCase()
  .refine((value) => HOSTNAME.test(value) || isIP(value) !== 0, "Not a valid hostname or IP");

const ServerInput = z.strictObject({
  name,
  engine: z.enum(DATABASE_ENGINES),
  host,
  port: z.number().int().min(1).max(65_535).optional(),
  adminConnection,
});
const ServerPatch = z
  .strictObject({ name, adminConnection })
  .partial()
  .refine((value) => Object.keys(value).length > 0, "Change at least one field");

const location = (id: string) => ({
  table: "database_servers",
  column: "admin_connection",
  recordId: id,
});

type ServerRow = typeof databaseServers.$inferSelect;

const serverView = (row: ServerRow, databaseCount: number) => ({
  id: row.id,
  name: row.name,
  engine: row.engine,
  host: row.host,
  ...(row.port === null ? {} : { port: row.port }),
  databaseCount,
  createdAt: row.createdAt.toISOString(),
});

/** Live customer databases per server, for the given servers (one query). */
async function databaseCounts(db: Database, ids: string[]) {
  if (ids.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ serverId: customerDatabases.serverId, n: count() })
    .from(customerDatabases)
    .where(and(inArray(customerDatabases.serverId, ids), ne(customerDatabases.status, "dropped")))
    .groupBy(customerDatabases.serverId);
  return new Map(rows.map((row) => [row.serverId ?? "", row.n]));
}

/** Refuses an admin connection of the wrong shape, or one the driver cannot open. */
async function checkConnection(c: AppContext, engine: DatabaseEngine, connection: string) {
  // Both engines' strings must name a server; PostgreSQL URLs also need a database to log into.
  const shape =
    engine === "postgres"
      ? databaseNameOf("postgres", connection) !== undefined
      : /(^|;)\s*(server|data source)\s*=/i.test(connection);
  if (!shape) {
    throw invalid(
      "adminConnection",
      engine === "postgres"
        ? "Expected postgres://user:password@host:port/database"
        : "Expected Server=…;User Id=…;Password=…",
    );
  }
  const health = await c.get("deps").drivers[engine].health(connection);
  if (health !== "ok") {
    throw invalid("adminConnection", "Could not connect to the server with this connection");
  }
}

const nameTaken = (error: unknown) => {
  if (pgCode(error) === UNIQUE_VIOLATION) return invalid("name", "A server with this name exists");
  return error;
};

export function serverRoutes(app: Hono<AppEnv>) {
  adminRoute(app, "get", "/v1/admin/database-servers", "support", async (c) => {
    const { db } = c.get("deps");
    const { limit, cursor } = parseOrThrow(PageQuery, c.req.query());
    const after = decodeCursor(cursor);
    const rows = await db
      .select()
      .from(databaseServers)
      .where(after === undefined ? undefined : gt(databaseServers.id, after))
      .orderBy(databaseServers.id)
      .limit(limit + 1);
    const result = page(rows, limit, (row) => row.id);
    const counts = await databaseCounts(
      db,
      result.items.map((row) => row.id),
    );
    return c.json({
      items: result.items.map((row) => serverView(row, counts.get(row.id) ?? 0)),
      nextCursor: result.nextCursor,
    });
  });

  adminRoute(app, "post", "/v1/admin/database-servers", "owner", async (c) => {
    const { db, secrets } = c.get("deps");
    const input = await body(c, ServerInput);
    await checkConnection(c, input.engine, input.adminConnection);
    const id = newId("srv");
    try {
      const row = await db.transaction(async (tx) => {
        const created = single(
          await tx
            .insert(databaseServers)
            .values({
              id,
              name: input.name,
              engine: input.engine,
              host: input.host,
              port: input.port ?? null,
              adminConnection: secrets.encrypt(input.adminConnection, location(id)),
            })
            .returning(),
        );
        await audit(tx, c, {
          action: "database-server.create",
          target: { type: "database-server", id },
          changes: input,
        });
        return created;
      });
      return c.json(serverView(row, 0), 201);
    } catch (error) {
      throw nameTaken(error);
    }
  });

  adminRoute(app, "patch", "/v1/admin/database-servers/:serverId", "owner", async (c) => {
    const { db, secrets } = c.get("deps");
    const serverId = param(c, "serverId");
    const input = await body(c, ServerPatch);
    const [current] = await db
      .select()
      .from(databaseServers)
      .where(eq(databaseServers.id, serverId));
    if (current === undefined) throw notFound("Database server");
    if (input.adminConnection !== undefined) {
      await checkConnection(c, current.engine as DatabaseEngine, input.adminConnection);
    }
    try {
      const row = await db.transaction(async (tx) => {
        const updated = single(
          await tx
            .update(databaseServers)
            .set({
              ...(input.name === undefined ? {} : { name: input.name }),
              ...(input.adminConnection === undefined
                ? {}
                : { adminConnection: secrets.encrypt(input.adminConnection, location(serverId)) }),
            })
            .where(eq(databaseServers.id, serverId))
            .returning(),
        );
        await audit(tx, c, {
          action: "database-server.update",
          target: { type: "database-server", id: serverId },
          changes: changesOf(current, input),
        });
        return updated;
      });
      const counts = await databaseCounts(db, [serverId]);
      return c.json(serverView(row, counts.get(serverId) ?? 0));
    } catch (error) {
      throw nameTaken(error);
    }
  });

  adminRoute(app, "delete", "/v1/admin/database-servers/:serverId", "owner", async (c) => {
    const { db } = c.get("deps");
    const serverId = param(c, "serverId");
    await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(databaseServers)
        .where(eq(databaseServers.id, serverId))
        .for("update");
      if (current === undefined) throw notFound("Database server");
      // Dropped databases still point at their server (history), so any row keeps it.
      const [usedBy] = await tx
        .select({ id: customerDatabases.customerId })
        .from(customerDatabases)
        .where(eq(customerDatabases.serverId, serverId))
        .limit(1);
      const [defaultOf] = await tx
        .select({ id: products.id })
        .from(products)
        .where(eq(products.defaultServerId, serverId))
        .limit(1);
      if (usedBy !== undefined) throw conflict("The server holds customer databases.");
      if (defaultOf !== undefined) throw conflict("The server is a product's default server.");
      await tx.delete(databaseServers).where(eq(databaseServers.id, serverId));
      await audit(tx, c, {
        action: "database-server.delete",
        target: { type: "database-server", id: serverId },
        changes: { name: current.name, engine: current.engine, host: current.host },
      });
    });
    return c.body(null, 204);
  });
}
