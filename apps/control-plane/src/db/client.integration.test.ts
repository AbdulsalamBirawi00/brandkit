// Runs against a real PostgreSQL server when CONTROL_PLANE_TEST_DATABASE_URL is set: the local
// platform stack (`pnpm platform:up`) or the CI service container. Skipped otherwise.
import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createApp } from "../app";
import { connect, migrate } from "./client";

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
      const response = await createApp({ db }).request("/healthz");
      expect(response.status).toBe(200);
    } finally {
      await close();
    }
  });
});
