// Runs against a real PostgreSQL server when CONTROL_PLANE_TEST_DATABASE_URL is set: the local
// platform stack (`pnpm platform:up`) or the CI service container. Skipped otherwise.
import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createApp } from "../app";
import { pgCode, pgConstraint } from "../http/helpers";
import { newId } from "../ids";
import { createSecretBox, parseSecretKeys } from "../secrets";
import { TEST_KEYS } from "../test-app";
import { connect, migrate } from "./client";
import { rotateSecrets } from "./rotate-secrets";
import { databaseServers } from "./schema";

const url = process.env["CONTROL_PLANE_TEST_DATABASE_URL"];

describe.skipIf(url === undefined)("node-postgres client (real server)", () => {
  const database = `cp_test_${process.pid}_${Date.now()}`;
  let testUrl = "";

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query(`create database ${database}`);
    await admin.end();
    const parsed = new URL(url ?? "");
    parsed.pathname = `/${database}`;
    testUrl = parsed.toString();
  });

  afterAll(async () => {
    const admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query(`drop database if exists ${database} with (force)`);
    await admin.end();
  });

  it("applies migrations twice without error and serves /healthz", async () => {
    await migrate(testUrl);
    await migrate(testUrl);
    const { db, close } = connect(testUrl);
    try {
      const result = (await db.execute(
        sql`select count(*)::int as n from information_schema.tables where table_schema = 'public'`,
      )) as unknown as { rows: { n: number }[] };
      expect(result.rows[0]?.n).toBe(14); // drizzle keeps its own table in the "drizzle" schema
      const response = await createApp({
        db,
        secrets: createSecretBox(parseSecretKeys(TEST_KEYS)),
      }).request("/healthz");
      expect(response.status).toBe(200);
    } finally {
      await close();
    }
  });

  it("reports constraint names and rotates secrets on node-postgres", async () => {
    const { db, close } = connect(testUrl);
    try {
      const oldBox = createSecretBox(parseSecretKeys(TEST_KEYS));
      const id = newId("srv");
      const at = { table: "database_servers", column: "admin_connection", recordId: id };
      const values = { id, name: "pg", engine: "postgres", host: "db" };
      await db
        .insert(databaseServers)
        .values({ ...values, adminConnection: oldBox.encrypt("postgres://a@db", at) });
      const duplicate = await db
        .insert(databaseServers)
        .values({ ...values, adminConnection: oldBox.encrypt("x", at) })
        .then(
          () => undefined,
          (error: unknown) => error,
        );
      expect(pgCode(duplicate)).toBe("23505");
      expect(pgConstraint(duplicate)).toBe("database_servers_pkey");

      const newBox = createSecretBox(
        parseSecretKeys(`next=${Buffer.alloc(32, 9).toString("base64")},${TEST_KEYS}`),
      );
      const [result] = await rotateSecrets(db, newBox);
      expect(result).toMatchObject({ reencrypted: 1, total: 1 });
      const [row] = await db.select().from(databaseServers);
      expect(newBox.keyIdOf(row?.adminConnection ?? "")).toBe("next");
      expect(newBox.decrypt(row?.adminConnection ?? "", at)).toBe("postgres://a@db");
    } finally {
      await close();
    }
  });
});
