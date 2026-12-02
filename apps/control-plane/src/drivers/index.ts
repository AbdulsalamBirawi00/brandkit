/** The driver set the control plane uses, with the optional backup hook wired into drops. */
import { connectPostgres, connectSqlServer } from "./connect";
import { createPostgresDriver } from "./postgres";
import { createSqlServerDriver } from "./sqlserver";
import type { BackupHook, DatabaseDriver, DatabaseDrivers } from "./types";

export { customerDatabaseNames, newDatabasePassword } from "./names";
export type * from "./types";

/** Runs `backup` before every drop; a failing backup stops the drop. */
export function withBackup(driver: DatabaseDriver, backup: BackupHook | undefined): DatabaseDriver {
  if (backup === undefined) return driver;
  return {
    ...driver,
    async dropDatabase(server, spec) {
      await backup({ engine: driver.engine, server, name: spec.name });
      await driver.dropDatabase(server, spec);
    },
  };
}

export function createDrivers(
  options: {
    backup?: BackupHook;
    postgres?: DatabaseDriver;
    sqlserver?: DatabaseDriver;
  } = {},
): DatabaseDrivers {
  return {
    postgres: withBackup(options.postgres ?? createPostgresDriver(connectPostgres), options.backup),
    sqlserver: withBackup(
      options.sqlserver ?? createSqlServerDriver(connectSqlServer),
      options.backup,
    ),
  };
}
