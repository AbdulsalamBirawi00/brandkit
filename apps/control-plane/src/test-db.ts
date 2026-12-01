// Test helper: an in-memory PostgreSQL (PGlite) with every migration applied.
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import type { Database } from "./db/client";
import * as schema from "./db/schema";

/** Starting PGlite and migrating can take a while when every package tests in parallel. */
export const PGLITE_SETUP_TIMEOUT = 60_000;

export const MIGRATIONS = new URL("../drizzle", import.meta.url).pathname;

export async function createTestDatabase() {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return {
    db: db as unknown as Database,
    client,
    close: () => client.close(),
  };
}

/** A ciphertext-shaped placeholder (real encryption arrives with P8-05). */
export const CIPHERTEXT = "v1:test:aXY:Y2lwaGVy:dGFn";
