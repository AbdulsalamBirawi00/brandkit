/**
 * SQL Server driver (P8-10). Each customer gets a server login mapped to a user that is
 * `db_owner` of its own database only; the login has no other server rights.
 *
 * Names travel as bind parameters and are quoted on the server with `QUOTENAME`, so no
 * identifier is spliced into SQL text here.
 */
import type { DatabaseDriver } from "./types";

export interface SqlServerSession {
  query(text: string, params?: Record<string, string>): Promise<unknown>;
  close(): Promise<void>;
}
export type SqlServerConnector = (connectionString: string) => Promise<SqlServerSession>;

/** `key=value;…` settings, keys lower-cased. */
export function connectionSettings(connection: string) {
  return new Map(
    connection
      .split(";")
      .map((part) => part.split("="))
      .filter((pair) => pair.length >= 2)
      .map(([key = "", ...value]) => [key.trim().toLowerCase(), value.join("=").trim()]),
  );
}

const CREATE = `
if db_id(@name) is null exec(N'create database ' + quotename(@name));
declare @pw nvarchar(256) = replace(@password, N'''', N'''''');
if suser_id(@login) is null
  exec(N'create login ' + quotename(@login) + N' with password = N''' + @pw + N''', check_policy = on, default_database = ' + quotename(@name));
else
  exec(N'alter login ' + quotename(@login) + N' with password = N''' + @pw + N'''');
exec(N'use ' + quotename(@name) + N';
  if user_id(' + quotename(@login, '''') + N') is null
    create user ' + quotename(@login) + N' for login ' + quotename(@login) + N';
  alter role db_owner add member ' + quotename(@login) + N';');
`;

const DROP = `
declare @kill nvarchar(max) = N'';
select @kill += N'kill ' + cast(session_id as nvarchar(10)) + N';'
  from sys.dm_exec_sessions where login_name = @login and session_id <> @@spid;
exec(@kill);
if db_id(@name) is not null
  exec(N'alter database ' + quotename(@name) + N' set single_user with rollback immediate;
    drop database ' + quotename(@name) + N';');
if suser_id(@login) is not null exec(N'drop login ' + quotename(@login));
`;

async function withSession<T>(
  connect: SqlServerConnector,
  connection: string,
  run: (session: SqlServerSession) => Promise<T>,
) {
  const session = await connect(connection);
  try {
    return await run(session);
  } finally {
    await session.close();
  }
}

/** A value for a `key=value;` string, braced when it holds a separator. */
const value = (text: string) => (/[;{}=\s]/.test(text) ? `{${text.replace(/}/g, "}}")}}` : text);

export function createSqlServerDriver(connect: SqlServerConnector): DatabaseDriver {
  return {
    engine: "sqlserver",

    async createDatabase(server, spec) {
      await withSession(connect, server.adminConnection, (session) =>
        session.query(CREATE, { ...spec }),
      );
    },

    async dropDatabase(server, { name, login }) {
      await withSession(connect, server.adminConnection, (session) =>
        session.query(DROP, { name, login }),
      );
    },

    connectionString(server, { name, login, password }) {
      const admin = connectionSettings(server.adminConnection);
      const address = server.port === null ? server.host : `${server.host},${server.port}`;
      return [
        `Server=${value(address)}`,
        `Database=${value(name)}`,
        `User Id=${value(login)}`,
        `Password=${value(password)}`,
        `Encrypt=${admin.get("encrypt") ?? "true"}`,
        `TrustServerCertificate=${admin.get("trustservercertificate") ?? "false"}`,
      ].join(";");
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
