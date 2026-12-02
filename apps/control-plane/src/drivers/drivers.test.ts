import { describe, expect, it } from "vitest";

import { createDrivers, withBackup } from ".";
import { customerDatabaseNames, newDatabasePassword } from "./names";
import { createPostgresDriver, type PgSession, quoteIdent, quoteLiteral } from "./postgres";
import { connectionSettings, createSqlServerDriver, type SqlServerSession } from "./sqlserver";
import type { DatabaseDriver, DatabaseServerTarget } from "./types";

const spec = { name: "bk_acme", login: "bk_acme_app", password: "Pw0rd-x_Y" };

describe("names", () => {
  it("derives bk_<id> and bk_<id>_app, hyphens to underscores", () => {
    expect(customerDatabaseNames("acme-eu")).toEqual({
      name: "bk_acme_eu",
      login: "bk_acme_eu_app",
    });
  });

  it("shortens long IDs to 63 characters with a hash, keeping them distinct", () => {
    const id = "a".repeat(63);
    const long = customerDatabaseNames(id);
    const other = customerDatabaseNames(`${"a".repeat(62)}b`);
    expect(long.name).toHaveLength(63);
    expect(long.login).toHaveLength(63);
    expect(long.login.endsWith("_app")).toBe(true);
    expect(long.name).not.toBe(other.name);
    expect(long.login).not.toBe(other.login);
    expect(customerDatabaseNames(id)).toEqual(long);
    // Exactly at the limit: no hash.
    expect(customerDatabaseNames("b".repeat(60)).name).toBe(`bk_${"b".repeat(60)}`);
  });

  it("makes 43-character passwords with lower, upper case and digits", () => {
    const passwords = new Set(Array.from({ length: 50 }, newDatabasePassword));
    expect(passwords.size).toBe(50);
    for (const password of passwords) {
      expect(password).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(password).toMatch(/[a-z]/);
      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/[0-9]/);
    }
  });
});

/** A fake session that records statements and answers catalog lookups from `existing`. */
function fakePg(existing: { roles?: string[]; databases?: string[]; fail?: boolean } = {}) {
  const log: string[] = [];
  const connections: string[] = [];
  let closed = 0;
  const connect = (connection: string): Promise<PgSession> => {
    connections.push(connection);
    if (existing.fail === true) return Promise.reject(new Error("ECONNREFUSED"));
    return Promise.resolve({
      query: (text: string, params: unknown[] = []) => {
        log.push(params.length === 0 ? text : `${text} ${JSON.stringify(params)}`);
        const [value] = params;
        const rows =
          (text.includes("pg_roles") && existing.roles?.includes(String(value))) ||
          (text.includes("pg_database") && existing.databases?.includes(String(value)))
            ? [{ "?column?": 1 }]
            : [];
        return Promise.resolve({ rows });
      },
      close: () => {
        closed += 1;
        return Promise.resolve();
      },
    });
  };
  return { connect, log, connections, closed: () => closed };
}

const pgServer: DatabaseServerTarget = {
  host: "db.internal",
  port: 5441,
  adminConnection:
    "postgres://provisioner:pw@10.0.0.5:5432/postgres?sslmode=require&application_name=bk",
};

describe("PostgreSQL driver", () => {
  it("creates the login and its database, closed to everyone else", async () => {
    const fake = fakePg();
    await createPostgresDriver(fake.connect).createDatabase(pgServer, spec);
    expect(fake.connections).toEqual([pgServer.adminConnection]);
    expect(fake.log).toEqual([
      'select 1 from pg_roles where rolname = $1 ["bk_acme_app"]',
      `create role "bk_acme_app" with login password 'Pw0rd-x_Y'`,
      'grant "bk_acme_app" to current_user',
      'select 1 from pg_database where datname = $1 ["bk_acme"]',
      'create database "bk_acme" owner "bk_acme_app"',
      'revoke all on database "bk_acme" from public',
    ]);
    expect(fake.closed()).toBe(1);
  });

  it("is idempotent: existing login and database are brought in line", async () => {
    const fake = fakePg({ roles: ["bk_acme_app"], databases: ["bk_acme"] });
    await createPostgresDriver(fake.connect).createDatabase(pgServer, spec);
    expect(fake.log).toContain(`alter role "bk_acme_app" with login password 'Pw0rd-x_Y'`);
    expect(fake.log).toContain('alter database "bk_acme" owner to "bk_acme_app"');
    expect(fake.log.some((line) => line.startsWith("create"))).toBe(false);
  });

  it("drops the database (ending sessions) and the login", async () => {
    const fake = fakePg();
    await createPostgresDriver(fake.connect).dropDatabase(pgServer, spec);
    expect(fake.log).toEqual([
      'drop database if exists "bk_acme" with (force)',
      'drop role if exists "bk_acme_app"',
    ]);
  });

  it("builds the customer URL on the server's public address, keeping SSL settings", () => {
    const driver = createPostgresDriver(fakePg().connect);
    expect(driver.connectionString(pgServer, { ...spec, password: "p@ss/word" })).toBe(
      "postgres://bk_acme_app:p%40ss%2Fword@db.internal:5441/bk_acme?sslmode=require",
    );
    expect(
      driver.connectionString({ host: "::1", port: null, adminConnection: "not a url" }, spec),
    ).toBe("postgres://bk_acme_app:Pw0rd-x_Y@[::1]/bk_acme");
  });

  it("reports health without throwing, and closes the session", async () => {
    const up = fakePg();
    expect(await createPostgresDriver(up.connect).health("postgres://x")).toBe("ok");
    expect(up.log).toEqual(["select 1"]);
    expect(up.closed()).toBe(1);
    const down = fakePg({ fail: true });
    expect(await createPostgresDriver(down.connect).health("postgres://x")).toBe("unreachable");
  });

  it("quotes identifiers and literals, refusing backslashes", () => {
    expect(quoteIdent('a"b')).toBe('"a""b"');
    expect(quoteLiteral("it's")).toBe("'it''s'");
    expect(() => quoteLiteral("a\\b")).toThrow(/Backslashes/);
  });
});

function fakeSqlServer(fail = false) {
  const calls: { text: string; params: Record<string, string> | undefined }[] = [];
  let closed = 0;
  const connect = (): Promise<SqlServerSession> =>
    fail
      ? Promise.reject(new Error("ESOCKET"))
      : Promise.resolve({
          query: (text: string, params?: Record<string, string>) => {
            calls.push({ text, params });
            return Promise.resolve({});
          },
          close: () => {
            closed += 1;
            return Promise.resolve();
          },
        });
  return { connect, calls, closed: () => closed };
}

const sqlServer: DatabaseServerTarget = {
  host: "sql.internal",
  port: 14330,
  adminConnection:
    "Server=10.0.0.6,1433;User Id=sa;Password=x;Encrypt=true;TrustServerCertificate=true",
};

describe("SQL Server driver", () => {
  it("creates database, login and db_owner user with names as parameters", async () => {
    const fake = fakeSqlServer();
    await createSqlServerDriver(fake.connect).createDatabase(sqlServer, spec);
    const [call] = fake.calls;
    expect(call?.params).toEqual(spec);
    // exec() takes only variables and literals: a real server refuses `exec(N'…' + quotename(…))`.
    expect(call?.text).not.toMatch(/exec\([^)]*quotename/);
    expect(call?.text).toContain("declare @db nvarchar(300) = quotename(@name)");
    expect(call?.text).toContain("set @sql = N'create database ' + @db;");
    expect(call?.text).toContain("if suser_id(@login) is null");
    expect(call?.text).toContain("check_policy = on");
    expect(call?.text).toContain("alter role db_owner add member");
    // No name or password is ever part of the SQL text.
    expect(call?.text).not.toContain("bk_acme");
    expect(call?.text).not.toContain(spec.password);
    expect(fake.closed()).toBe(1);
  });

  it("drops the database and login after ending the login's sessions", async () => {
    const fake = fakeSqlServer();
    await createSqlServerDriver(fake.connect).dropDatabase(sqlServer, spec);
    const [call] = fake.calls;
    expect(call?.params).toEqual({ name: "bk_acme", login: "bk_acme_app" });
    expect(call?.text).toContain("sys.dm_exec_sessions where login_name = @login");
    expect(call?.text).toContain("set single_user with rollback immediate");
    expect(call?.text).toContain("drop login");
    expect(call?.text).not.toMatch(/exec\([^)]*quotename/);
  });

  it("builds an ADO connection string, keeping the admin's TLS settings", () => {
    const driver = createSqlServerDriver(fakeSqlServer().connect);
    expect(driver.connectionString(sqlServer, spec)).toBe(
      "Server=sql.internal,14330;Database=bk_acme;User Id=bk_acme_app;Password=Pw0rd-x_Y;Encrypt=true;TrustServerCertificate=true",
    );
    expect(
      driver.connectionString(
        { host: "sql.internal", port: null, adminConnection: "Server=x" },
        { ...spec, password: "a;b}c" },
      ),
    ).toBe(
      "Server=sql.internal;Database=bk_acme;User Id=bk_acme_app;Password={a;b}}c};Encrypt=true;TrustServerCertificate=false",
    );
  });

  it("reports health without throwing", async () => {
    expect(await createSqlServerDriver(fakeSqlServer().connect).health("Server=x")).toBe("ok");
    expect(await createSqlServerDriver(fakeSqlServer(true).connect).health("Server=x")).toBe(
      "unreachable",
    );
  });

  it("parses key=value settings case-insensitively", () => {
    expect(connectionSettings("Server=a;PASSWORD=b=c; ;Encrypt = yes")).toEqual(
      new Map([
        ["server", "a"],
        ["password", "b=c"],
        ["encrypt", "yes"],
      ]),
    );
  });
});

describe("backup hook", () => {
  const recorder = () => {
    const events: string[] = [];
    const driver: DatabaseDriver = {
      engine: "postgres",
      createDatabase: () => Promise.resolve(),
      dropDatabase: (_server, { name }) => {
        events.push(`drop ${name}`);
        return Promise.resolve();
      },
      connectionString: () => "",
      health: () => Promise.resolve("ok"),
    };
    return { driver, events };
  };

  it("runs before every drop", async () => {
    const { driver, events } = recorder();
    const wrapped = withBackup(driver, ({ engine, name }) => {
      events.push(`backup ${engine} ${name}`);
      return Promise.resolve();
    });
    await wrapped.dropDatabase(pgServer, spec);
    expect(events).toEqual(["backup postgres bk_acme", "drop bk_acme"]);
  });

  it("stops the drop when the backup fails", async () => {
    const { driver, events } = recorder();
    const wrapped = withBackup(driver, () => Promise.reject(new Error("disk full")));
    await expect(wrapped.dropDatabase(pgServer, spec)).rejects.toThrow("disk full");
    expect(events).toEqual([]);
  });

  it("leaves drivers alone without a hook, and wires it into both engines", async () => {
    const { driver } = recorder();
    expect(withBackup(driver, undefined)).toBe(driver);
    const seen: string[] = [];
    const drivers = createDrivers({
      postgres: driver,
      sqlserver: { ...driver, engine: "sqlserver" },
      backup: ({ engine }) => {
        seen.push(engine);
        return Promise.resolve();
      },
    });
    await drivers.postgres.dropDatabase(pgServer, spec);
    await drivers.sqlserver.dropDatabase(sqlServer, spec);
    expect(seen).toEqual(["postgres", "sqlserver"]);
    expect(Object.keys(createDrivers())).toEqual(["postgres", "sqlserver"]);
  });
});
