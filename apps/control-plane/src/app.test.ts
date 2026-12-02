import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createApp } from "./app";
import { createSecretBox, parseSecretKeys } from "./secrets";
import { TEST_KEYS } from "./test-app";
import type { Database } from "./db/client";
import { createTestDatabase, PGLITE_SETUP_TIMEOUT } from "./test-db";

const secrets = createSecretBox(parseSecretKeys(TEST_KEYS));

describe("GET /healthz", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  beforeAll(async () => {
    database = await createTestDatabase();
  }, PGLITE_SETUP_TIMEOUT);
  afterAll(() => database.close());

  it("answers ok when the database responds", async () => {
    const response = await createApp({ db: database.db, secrets }).request("/healthz");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("answers a 503 problem document when the database is unreachable", async () => {
    const broken = {
      execute: () => Promise.reject(new Error("connection refused")),
    } as unknown as Database;
    const response = await createApp({ db: broken, secrets }).request("/healthz");
    expect(response.status).toBe(503);
    expect(response.headers.get("content-type")).toBe("application/problem+json");
    expect(await response.json()).toMatchObject({ status: 503, code: "BK_P_INTERNAL" });
    // The cause stays in server logs, never in the response.
    expect(
      JSON.stringify(await (await createApp({ db: broken, secrets }).request("/healthz")).json()),
    ).not.toContain("connection refused");
  });
});

describe("unknown routes and errors", () => {
  it("answers problem documents", async () => {
    const app = createApp({ db: {} as Database, secrets });
    const response = await app.request("/nope");
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: "BK_P_NOT_FOUND" });
  });

  it("hides unexpected errors behind BK_P_INTERNAL", async () => {
    const broken = {
      select: () => {
        throw new Error("secret detail");
      },
    } as unknown as Database;
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const app = createApp({ db: broken, secrets });
    const response = await app.request("/v1/admin/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "a@example.com", password: "x" }),
    });
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(JSON.parse(text)).toMatchObject({ code: "BK_P_INTERNAL" });
    expect(text).not.toContain("secret detail");
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
