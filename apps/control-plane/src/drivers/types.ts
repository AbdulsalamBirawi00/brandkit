/**
 * Database drivers (P8-10, PLATFORM.md §6.1): one interface per customer-database engine.
 *
 * A driver creates and drops one customer database with its own least-privilege login on a
 * registered server, builds the connection string the product uses, and checks a connection.
 * Server admin credentials stay inside the control plane; products only ever get the customer's
 * own connection string.
 */
import type { DatabaseEngine } from "../db/enums";

/** A registered server, with its admin connection already decrypted. */
export interface DatabaseServerTarget {
  /** Address products use to reach the server. */
  host: string;
  port: number | null;
  /** Admin connection string (postgres:// URL or `Server=…;User Id=…;Password=…`). */
  adminConnection: string;
}

/** One customer database and its login. */
export interface CustomerDatabaseSpec {
  name: string;
  login: string;
  password: string;
}

export type DatabaseHealth = "ok" | "unreachable";

export interface DatabaseDriver {
  engine: DatabaseEngine;
  /** Creates the login and the database, or brings existing ones in line (new password). */
  createDatabase(server: DatabaseServerTarget, spec: CustomerDatabaseSpec): Promise<void>;
  /** Drops the database and its login; nothing happens when they are already gone. */
  dropDatabase(
    server: DatabaseServerTarget,
    spec: Omit<CustomerDatabaseSpec, "password">,
  ): Promise<void>;
  /** The connection string a product uses for this customer. */
  connectionString(server: DatabaseServerTarget, spec: CustomerDatabaseSpec): string;
  /** Opens `connection` and runs `SELECT 1`. Never throws. */
  health(connection: string): Promise<DatabaseHealth>;
}

/**
 * Runs before a customer database is dropped, e.g. to dump it to the owner's storage. Throwing
 * stops the drop, so a failed backup never loses data.
 */
export type BackupHook = (target: {
  engine: DatabaseEngine;
  server: DatabaseServerTarget;
  name: string;
}) => Promise<void>;

export type DatabaseDrivers = Record<DatabaseEngine, DatabaseDriver>;
