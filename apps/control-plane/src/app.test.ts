import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createApp } from "./app";
import type { Database } from "./db/client";
import { createTestDatabase, PGLITE_SETUP_TIMEOUT } from "./test-db";

describe("GET /healthz", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  beforeAll(async () => {
    database = await createTestDatabase();
  }, PGLITE_SETUP_TIMEOUT);
  afterAll(() => database.close());

  it("answers ok when the database responds", async () => {
    const response = await createApp({ db: database.db }).request("/healthz");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("answers a 503 problem document when the database is unreachable", async () => {
    const broken = {
      execute: () => Promise.reject(new Error("connection refused")),
    } as unknown as Database;
    const response = await createApp({ db: broken }).request("/healthz");
    expect(response.status).toBe(503);
    expect(response.headers.get("content-type")).toBe("application/problem+json");
    expect(await response.json()).toMatchObject({ status: 503, code: "BK_P_INTERNAL" });
    // The cause stays in server logs, never in the response.
    expect(
      JSON.stringify(await (await createApp({ db: broken }).request("/healthz")).json()),
    ).not.toContain("connection refused");
  });
});
