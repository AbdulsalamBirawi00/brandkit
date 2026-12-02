/**
 * Real connections for the drivers: node-postgres and mssql (tedious). Covered by
 * `drivers.integration.test.ts` against the local platform stack; unit tests inject fakes.
 */
import sql from "mssql";
import pg from "pg";

import type { PgConnector } from "./postgres";
import type { SqlServerConnector } from "./sqlserver";

const CONNECT_TIMEOUT_MS = 10_000;

export const connectPostgres: PgConnector = async (connectionString) => {
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: CONNECT_TIMEOUT_MS });
  // A failed connect leaves no socket to close; errors after it surface on the next query.
  client.on("error", () => undefined);
  await client.connect();
  return {
    query: async (text, params) => ({ rows: (await client.query(text, params)).rows }),
    close: () => client.end(),
  };
};

export const connectSqlServer: SqlServerConnector = async (connectionString) => {
  const pool = new sql.ConnectionPool(connectionString);
  pool.on("error", () => undefined);
  await pool.connect();
  return {
    query: async (text, params = {}) => {
      const request = pool.request();
      for (const [name, value] of Object.entries(params)) {
        request.input(name, sql.NVarChar, value);
      }
      return request.query(text);
    },
    close: () => pool.close(),
  };
};
