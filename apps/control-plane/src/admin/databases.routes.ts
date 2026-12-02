/**
 * `/v1/admin/customers/{id}/database` (P8-05): database status, and bring-your-own connection
 * strings. The connection string is write-only: it is encrypted before it reaches the database
 * and no admin response ever contains it (PLATFORM.md §7.1, §7.3).
 */
import { eq, sql } from "drizzle-orm";
import type { Hono } from "hono";

import { audit, REDACTED } from "../audit";
import { customerDatabases, customers, products } from "../db/schema";
import type { AppEnv } from "../http/context";
import { param, single } from "../http/helpers";
import { conflict, invalid, notFound } from "../http/problem";
import { adminRoute } from "../http/router";
import { body } from "../http/validation";

import { customerDatabaseColumns, customerDatabaseView } from "./read-models";
import { DatabaseInput } from "./schemas";

/** Database name from a connection string, or undefined when the string is not usable. */
export function databaseNameOf(engine: "postgres" | "sqlserver", connection: string) {
  if (engine === "postgres") {
    if (!/^postgres(ql)?:\/\//.test(connection)) return undefined;
    try {
      const name = decodeURIComponent(new URL(connection).pathname.replace(/^\//, ""));
      return name === "" ? undefined : name;
    } catch {
      return undefined;
    }
  }
  const settings = new Map(
    connection
      .split(";")
      .map((part) => part.split("="))
      .filter((pair) => pair.length >= 2)
      .map(([key = "", ...value]) => [key.trim().toLowerCase(), value.join("=").trim()]),
  );
  const server = settings.get("server") ?? settings.get("data source");
  const name = settings.get("database") ?? settings.get("initial catalog");
  return server && name ? name : undefined;
}

export function databaseRoutes(app: Hono<AppEnv>) {
  adminRoute(app, "get", "/v1/admin/customers/:customerId/database", "support", async (c) => {
    const { db } = c.get("deps");
    const [row] = await db
      .select(customerDatabaseColumns)
      .from(customerDatabases)
      .where(eq(customerDatabases.customerId, param(c, "customerId")));
    if (row === undefined) throw notFound("Customer database");
    return c.json(customerDatabaseView(row));
  });

  adminRoute(app, "put", "/v1/admin/customers/:customerId/database", "owner", async (c) => {
    const { db, secrets, now } = c.get("deps");
    const customerId = param(c, "customerId");
    const input = await body(c, DatabaseInput);
    const [customer] = await db
      .select({ status: customers.status, engine: products.databaseEngine })
      .from(customers)
      .innerJoin(products, eq(products.id, customers.productId))
      .where(eq(customers.id, customerId));
    if (customer === undefined) throw notFound("Customer");
    if (customer.status === "deleted" || customer.status === "deleting") {
      throw conflict(`The customer is ${customer.status}.`);
    }
    if (input.engine !== customer.engine) {
      throw invalid("engine", `The customer's product runs on ${customer.engine}`);
    }
    const name = databaseNameOf(input.engine, input.connectionString);
    if (name === undefined) {
      throw invalid(
        "connectionString",
        input.engine === "postgres"
          ? "Expected postgres://user:password@host:port/database"
          : "Expected Server=…;Database=…;User Id=…;Password=…",
      );
    }
    const connection = secrets.encrypt(input.connectionString, {
      table: "customer_databases",
      column: "connection",
      recordId: customerId,
    });
    const row = await db.transaction(async (tx) => {
      const saved = await tx
        .insert(customerDatabases)
        .values({ customerId, engine: input.engine, name, connection, status: "ready" })
        .onConflictDoUpdate({
          target: customerDatabases.customerId,
          set: {
            engine: input.engine,
            name,
            connection,
            serverId: null,
            login: null,
            status: "ready",
            connectionVersion: sql`${customerDatabases.connectionVersion} + 1`,
          },
        })
        .returning(customerDatabaseColumns);
      await tx
        .update(customers)
        .set({ version: sql`${customers.version} + 1`, updatedAt: now() })
        .where(eq(customers.id, customerId));
      await audit(tx, c, {
        action: "customer.database.put",
        target: { type: "customer", id: customerId },
        changes: { engine: input.engine, name, connection: REDACTED },
      });
      return single(saved);
    });
    c.header("Cache-Control", "no-store");
    return c.json(customerDatabaseView(row));
  });
}
