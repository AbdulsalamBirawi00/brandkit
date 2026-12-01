import { existsSync } from "node:fs";

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate as migrateNodePostgres } from "drizzle-orm/node-postgres/migrator";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import pg from "pg";

import * as schema from "./schema";

/** Any Drizzle Postgres database with the control-plane schema (node-postgres in production, PGlite in tests). */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

/**
 * Folder with the generated SQL migrations (`drizzle/`, next to `src/` and `dist/`). This module
 * runs from `src/db/` with tsx and from the bundled `dist/main.js`, so both depths are tried.
 */
export const MIGRATIONS_FOLDER = ["../../drizzle/", "../drizzle/"]
  .map((relative) => new URL(relative, import.meta.url))
  .find((folder) => existsSync(new URL("meta/_journal.json", folder)))?.pathname;

export interface DatabaseConnection {
  db: Database;
  close(): Promise<void>;
}

/** Opens a pooled connection to the control-plane database. */
export function connect(databaseUrl: string): DatabaseConnection {
  // Fail fast when the database is down, so /healthz answers 503 instead of hanging.
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: 10,
    connectionTimeoutMillis: 3_000,
  });
  // An idle client whose server went away emits "error" on the pool; without a listener Node
  // crashes the whole process. The next query reconnects, and /healthz reports the outage.
  pool.on("error", (error) => {
    console.error(`control-plane: idle database connection lost: ${error.message}`);
  });
  const db = drizzle(pool, { schema });
  return { db, close: () => pool.end() };
}

/** Applies every pending migration (idempotent). */
export async function migrate(databaseUrl: string, migrationsFolder = MIGRATIONS_FOLDER) {
  if (migrationsFolder === undefined)
    throw new Error("control-plane: drizzle/ migrations not found");
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  try {
    await migrateNodePostgres(drizzle(pool, { schema }), { migrationsFolder });
  } finally {
    await pool.end();
  }
}
