// Test helper: the app on PGlite with two admins, signed-in requests, and a contract check that
// validates every response body against the published OpenAPI document.
import { createRequire } from "node:module";

import { Ajv2020 } from "ajv/dist/2020.js";
import { expect } from "vitest";

import { createAdmin } from "./admin/admins.routes";
import { createApp } from "./app";
import { TEST_PASSWORD_COST } from "./auth/password";
import { createRateLimiter, type RateLimiter } from "./auth/rate-limit";
import type { DatabaseEngine } from "./db/enums";
import type { DatabaseDriver, DatabaseDrivers } from "./drivers/types";
import { createSecretBox, parseSecretKeys } from "./secrets";
import { createTestDatabase } from "./test-db";

const require = createRequire(import.meta.url);

type Json = Record<string, unknown>;
const contract = require("@brandkit/platform-contract/openapi.json") as {
  paths: Record<string, Record<string, Json & { operationId?: string; responses?: Json }>>;
  components: Json;
};

export const TEST_KEYS = "test=" + Buffer.alloc(32, 7).toString("base64");
export const OWNER = { email: "owner@example.com", password: "owner-password-1" };
export const SUPPORT = { email: "support@example.com", password: "support-password-1" };

const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
ajv.addSchema({ $id: "contract", components: contract.components });

const operations = new Map(
  Object.values(contract.paths).flatMap((item) =>
    Object.values(item).flatMap((operation) =>
      typeof operation.operationId === "string"
        ? [[operation.operationId, operation] as const]
        : [],
    ),
  ),
);

/** Rewrites `#/components/...` refs so the schema resolves against the registered contract. */
function rebase(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(rebase);
  if (node === null || typeof node !== "object") return node;
  return Object.fromEntries(
    Object.entries(node).map(([key, value]) => [
      key,
      key === "$ref" && typeof value === "string" && value.startsWith("#/")
        ? `contract${value}`
        : rebase(value),
    ]),
  );
}

function resolve(node: Json): Json {
  const ref = node["$ref"];
  if (typeof ref !== "string") return node;
  return ref
    .replace(/^#\//, "")
    .split("/")
    .reduce<Json>((current, key) => current[key] as Json, contract as unknown as Json);
}

/** Asserts that `body` is a valid `status` response of `operationId` in the contract. */
export function expectContract(operationId: string, status: number, body: unknown) {
  const operation = operations.get(operationId);
  expect(operation, `unknown operation ${operationId}`).toBeDefined();
  const declared = operation?.responses?.[String(status)];
  expect(declared, `${operationId} does not declare ${status}`).toBeDefined();
  const response = resolve(declared as Json);
  const content = response["content"] as Record<string, { schema: Json }> | undefined;
  if (content === undefined) {
    expect(body, `${operationId} ${status} has no body`).toBeNull();
    return;
  }
  const [media] = Object.values(content);
  const validate = ajv.compile(rebase(media?.schema) as Json);
  const valid = validate(body);
  expect(valid, `${operationId} ${status}: ${ajv.errorsText(validate.errors)}`).toBe(true);
}

/**
 * Drivers that touch no server: an admin connection containing `unreachable` fails its health
 * check, everything else succeeds.
 */
export function fakeDrivers(): DatabaseDrivers {
  const fake = (engine: DatabaseEngine): DatabaseDriver => ({
    engine,
    createDatabase: () => Promise.resolve(),
    dropDatabase: () => Promise.resolve(),
    connectionString: (server, spec) => `${engine}://${spec.login}@${server.host}/${spec.name}`,
    health: (connection) =>
      Promise.resolve(connection.includes("unreachable") ? "unreachable" : "ok"),
  });
  return { postgres: fake("postgres"), sqlserver: fake("sqlserver") };
}

export interface TestResponse {
  status: number;
  headers: Headers;
  body: unknown;
}

export async function createTestApp(
  options: {
    now?: () => Date;
    runtimeLimiter?: RateLimiter;
    allowPrivateWebhooks?: boolean;
    drivers?: DatabaseDrivers;
    publicUrl?: string;
  } = {},
) {
  const database = await createTestDatabase();
  const secrets = createSecretBox(parseSecretKeys(TEST_KEYS));
  const loginLimiter = createRateLimiter();
  const drivers = options.drivers ?? fakeDrivers();
  const app = createApp({
    db: database.db,
    secrets,
    loginLimiter,
    passwordCost: TEST_PASSWORD_COST,
    trustedProxyHeader: "x-forwarded-for",
    drivers,
    ...(options.now === undefined ? {} : { now: options.now }),
    ...(options.publicUrl === undefined ? {} : { publicUrl: options.publicUrl }),
    ...(options.runtimeLimiter === undefined ? {} : { runtimeLimiter: options.runtimeLimiter }),
    ...(options.allowPrivateWebhooks === undefined
      ? {}
      : { allowPrivateWebhooks: options.allowPrivateWebhooks }),
  });
  const owner = await createAdmin(database.db, { ...OWNER, role: "owner" }, TEST_PASSWORD_COST);
  const support = await createAdmin(
    database.db,
    { ...SUPPORT, role: "support" },
    TEST_PASSWORD_COST,
  );

  async function call(
    method: string,
    path: string,
    init: { body?: unknown; headers?: Record<string, string>; rawBody?: string } = {},
  ): Promise<TestResponse> {
    const response = await app.request(path, {
      method,
      headers: {
        ...(init.body === undefined ? {} : { "content-type": "application/json" }),
        "x-forwarded-for": "203.0.113.7",
        ...init.headers,
      },
      ...(init.rawBody !== undefined
        ? { body: init.rawBody }
        : init.body === undefined
          ? {}
          : { body: JSON.stringify(init.body) }),
    });
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      body: text === "" ? null : JSON.parse(text),
    };
  }

  /** Signs in and returns a client that sends the session cookie and CSRF header. */
  async function signIn(who: { email: string; password: string }) {
    const login = await call("POST", "/v1/admin/session", {
      body: { email: who.email, password: who.password },
    });
    expect(login.status).toBe(200);
    const cookie = /bk_session=([^;]+)/.exec(login.headers.get("set-cookie") ?? "")?.[1] ?? "";
    const { csrfToken } = login.body as { csrfToken: string };
    const client = (
      method: string,
      path: string,
      init: { body?: unknown; headers?: Record<string, string>; rawBody?: string } = {},
    ) =>
      call(method, path, {
        ...init,
        headers: { cookie: `bk_session=${cookie}`, "x-bk-csrf": csrfToken, ...init.headers },
      });
    return Object.assign(client, { cookie, csrfToken });
  }

  return { ...database, app, secrets, drivers, loginLimiter, owner, support, call, signIn };
}

/** A valid brand config for a customer. */
export const brandFor = (id: string, name = id) => ({ id, company: { name } });
