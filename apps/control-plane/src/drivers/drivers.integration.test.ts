// Runs the real drivers against real servers, each when its URL is set (skipped otherwise):
//   CONTROL_PLANE_TEST_CUSTOMERS_POSTGRES_URL  e.g. postgres://provisioner:provisioner@127.0.0.1:5441/postgres
//   CONTROL_PLANE_TEST_SQLSERVER_URL           e.g. Server=127.0.0.1,14330;User Id=sa;Password=…;TrustServerCertificate=true
// `pnpm platform:up` starts the PostgreSQL one; SQL Server needs `--profile sqlserver`.
import { randomBytes } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import { connectPostgres, connectSqlServer } from "./connect";
import { customerDatabaseNames, newDatabasePassword } from "./names";
import { createPostgresDriver } from "./postgres";
import { connectionSettings, createSqlServerDriver } from "./sqlserver";
import type { DatabaseDriver, DatabaseServerTarget } from "./types";

const postgresUrl = process.env["CONTROL_PLANE_TEST_CUSTOMERS_POSTGRES_URL"];
const sqlServerUrl = process.env["CONTROL_PLANE_TEST_SQLSERVER_URL"];

function postgresTarget(url: string): DatabaseServerTarget {
  const parsed = new URL(url);
  return { host: parsed.hostname, port: Number(parsed.port || 5432), adminConnection: url };
}

function sqlServerTarget(connection: string): DatabaseServerTarget {
  const [host = "", port] = (connectionSettings(connection).get("server") ?? "").split(",");
  return { host, port: port === undefined ? null : Number(port), adminConnection: connection };
}

const cases = [
  {
    engine: "postgres",
    url: postgresUrl,
    driver: () => createPostgresDriver(connectPostgres),
    target: postgresTarget,
    /** A statement only the database owner may run. */
    write: async (connection: string) => {
      const session = await connectPostgres(connection);
      try {
        await session.query("create table bk_probe (id int primary key)");
        await session.query("insert into bk_probe values (1)");
      } finally {
        await session.close();
      }
    },
  },
  {
    engine: "sqlserver",
    url: sqlServerUrl,
    driver: () => createSqlServerDriver(connectSqlServer),
    target: sqlServerTarget,
    write: async (connection: string) => {
      const session = await connectSqlServer(connection);
      try {
        await session.query(
          "create table bk_probe (id int primary key); insert into bk_probe values (1)",
        );
      } finally {
        await session.close();
      }
    },
  },
] as const;

describe.each(cases)("$engine driver (real server)", ({ url, driver: make, target, write }) => {
  const suffix = randomBytes(4).toString("hex");
  const a = { ...customerDatabaseNames(`it-a-${suffix}`), password: newDatabasePassword() };
  const b = { ...customerDatabaseNames(`it-b-${suffix}`), password: newDatabasePassword() };
  let driver: DatabaseDriver;
  let server: DatabaseServerTarget;

  afterAll(async () => {
    if (url === undefined) return;
    await driver.dropDatabase(server, a);
    await driver.dropDatabase(server, b);
  });

  it.skipIf(url === undefined)(
    "creates isolated databases the customer login owns",
    async () => {
      driver = make();
      server = target(url ?? "");
      expect(await driver.health(server.adminConnection)).toBe("ok");
      await driver.createDatabase(server, a);
      await driver.createDatabase(server, b);

      const connectionA = driver.connectionString(server, a);
      expect(await driver.health(connectionA)).toBe("ok");
      await write(connectionA);

      // A's login cannot open B's database.
      const crossed = driver.connectionString(server, {
        ...b,
        login: a.login,
        password: a.password,
      });
      expect(await driver.health(crossed)).toBe("unreachable");
    },
    120_000,
  );

  it.skipIf(url === undefined)(
    "is idempotent: a second create replaces the password and keeps the data",
    async () => {
      const next = { ...a, password: newDatabasePassword() };
      await driver.createDatabase(server, next);
      expect(await driver.health(driver.connectionString(server, a))).toBe("unreachable");
      const connection = driver.connectionString(server, next);
      expect(await driver.health(connection)).toBe("ok");
      // The table from the first run is still there, so `write` now fails on the duplicate.
      await expect(write(connection)).rejects.toThrow();
      a.password = next.password;
    },
    120_000,
  );

  it.skipIf(url === undefined)(
    "drops database and login, twice without error",
    async () => {
      const connection = driver.connectionString(server, b);
      await driver.dropDatabase(server, b);
      await driver.dropDatabase(server, b);
      expect(await driver.health(connection)).toBe("unreachable");
    },
    120_000,
  );
});
