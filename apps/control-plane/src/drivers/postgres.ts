/**
 * PostgreSQL driver (P8-10). The login owns its database and nothing else; `CONNECT` and `TEMP`
 * are revoked from `PUBLIC`, so other logins on the server cannot reach it. The provisioner can be
 * a superuser or a role with only `CREATEROLE CREATEDB`.
 *
 * DDL cannot take bind parameters, so identifiers and the password are quoted here. Names come
 * from {@link customerDatabaseNames} and passwords are base64url, but quoting does not rely on it.
 */
import type { DatabaseDriver, DatabaseServerTarget } from "./types";

export interface PgSession {
  query(text: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
  close(): Promise<void>;
}
export type PgConnector = (connectionString: string) => Promise<PgSession>;

export const quoteIdent = (value: string) => `"${value.replace(/"/g, '""')}"`;
export const quoteLiteral = (value: string) => {
  if (value.includes("\\") || value.includes("\0")) {
    throw new Error("Backslashes and NUL are not allowed in a PostgreSQL literal here.");
  }
  return `'${value.replace(/'/g, "''")}'`;
};

/** SSL settings of the admin URL that the customer's connection should keep. */
const SSL_PARAMS = ["sslmode", "sslrootcert", "ssl"];

async function withSession<T>(
  connect: PgConnector,
  connection: string,
  run: (session: PgSession) => Promise<T>,
) {
  const session = await connect(connection);
  try {
    return await run(session);
  } finally {
    await session.close();
  }
}

export function createPostgresDriver(connect: PgConnector): DatabaseDriver {
  return {
    engine: "postgres",

    async createDatabase(server, { name, login, password }) {
      await withSession(connect, server.adminConnection, async (session) => {
        const role = await session.query("select 1 from pg_roles where rolname = $1", [login]);
        // An existing login gets the new password: a retried job always ends with the stored one.
        await session.query(
          `${role.rows.length === 0 ? "create" : "alter"} role ${quoteIdent(login)} with login password ${quoteLiteral(password)}`,
        );
        // PostgreSQL 16+: a non-superuser provisioner (CREATEROLE CREATEDB) may only make the login
        // a database owner, and later drop it, when it can SET ROLE to it.
        await session.query(`grant ${quoteIdent(login)} to current_user`);
        const database = await session.query("select 1 from pg_database where datname = $1", [
          name,
        ]);
        if (database.rows.length === 0) {
          await session.query(`create database ${quoteIdent(name)} owner ${quoteIdent(login)}`);
        } else {
          await session.query(`alter database ${quoteIdent(name)} owner to ${quoteIdent(login)}`);
        }
        await session.query(`revoke all on database ${quoteIdent(name)} from public`);
      });
    },

    async dropDatabase(server, { name, login }) {
      await withSession(connect, server.adminConnection, async (session) => {
        // FORCE ends open sessions (PostgreSQL 13+).
        await session.query(`drop database if exists ${quoteIdent(name)} with (force)`);
        await session.query(`drop role if exists ${quoteIdent(login)}`);
      });
    },

    connectionString(server, { name, login, password }) {
      const url = new URL("postgres://placeholder");
      url.hostname = server.host.includes(":") ? `[${server.host}]` : server.host;
      if (server.port !== null) url.port = String(server.port);
      url.username = encodeURIComponent(login);
      url.password = encodeURIComponent(password);
      url.pathname = `/${encodeURIComponent(name)}`;
      const admin = adminUrl(server);
      for (const key of SSL_PARAMS) {
        const value = admin?.searchParams.get(key);
        if (value !== null && value !== undefined) url.searchParams.set(key, value);
      }
      return url.toString();
    },

    async health(connection) {
      try {
        await withSession(connect, connection, (session) => session.query("select 1"));
        return "ok";
      } catch {
        return "unreachable";
      }
    },
  };
}

function adminUrl(server: DatabaseServerTarget) {
  try {
    return new URL(server.adminConnection);
  } catch {
    return undefined;
  }
}
