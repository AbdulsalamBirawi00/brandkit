import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { describe, expect, it } from "vitest";
import { parse } from "yaml";

import { createApp } from "./app";
import type { Database } from "./db/client";
import {
  ADMIN_ROLES,
  CUSTOMER_STATUSES,
  DATABASE_ENGINES,
  HOSTING_MODES,
  JOB_KINDS,
  JOB_STATUSES,
  RUNTIME_SCOPES,
} from "./db/enums";
import { routeRolesOf, routeScopesOf } from "./http/router";
import { ID_PREFIXES, PREFIXED_ID_PATTERN } from "./ids";
import { createSecretBox, parseSecretKeys } from "./secrets";
import { TEST_KEYS } from "./test-app";

const secrets = createSecretBox(parseSecretKeys(TEST_KEYS));

const require = createRequire(import.meta.url);
const contract = parse(
  readFileSync(require.resolve("@brandkit/platform-contract/openapi.yaml"), "utf8"),
) as {
  paths: Record<
    string,
    Record<string, { "x-brandkit-role"?: string; "x-brandkit-scopes"?: string[] }>
  >;
  components: { schemas: Record<string, { enum?: string[]; pattern?: string }> };
};
const schemas = contract.components.schemas;

describe("server ↔ OpenAPI contract", () => {
  it("implements only routes the contract declares (Hono :param → {param})", () => {
    const app = createApp({ db: {} as Database, secrets });
    // `ALL /*` is the dependency middleware, not an endpoint.
    for (const route of app.routes.filter((entry) => entry.method !== "ALL")) {
      const path = route.path.replace(/:([A-Za-z]+)/g, "{$1}");
      expect(contract.paths, `${route.method} ${route.path}`).toHaveProperty([path]);
      expect(contract.paths[path], `${route.method} ${route.path}`).toHaveProperty([
        route.method.toLowerCase(),
      ]);
    }
  });

  it("guards every admin route with the role the contract declares", () => {
    const app = createApp({ db: {} as Database, secrets });
    const roles = routeRolesOf(app);
    const adminPaths = new Set(
      app.routes
        .filter((route) => route.path.startsWith("/v1/admin"))
        .map((route) => `${route.method} ${route.path}`),
    );
    expect(roles.length).toBeGreaterThan(0);
    expect(new Set(roles.map((route) => `${route.method.toUpperCase()} ${route.path}`))).toEqual(
      adminPaths,
    );
    for (const { method, path, role } of roles) {
      const operation = contract.paths[path.replace(/:([A-Za-z]+)/g, "{$1}")]?.[method];
      expect(operation?.["x-brandkit-role"], `${method} ${path}`).toBe(role);
    }
  });

  it("guards every runtime route with the token scopes the contract declares", () => {
    const app = createApp({ db: {} as Database, secrets });
    const scopes = routeScopesOf(app);
    const runtimePaths = new Set(
      app.routes
        .filter((route) => route.path.startsWith("/v1/runtime"))
        .map((route) => `${route.method} ${route.path}`),
    );
    expect(scopes.length).toBeGreaterThan(0);
    expect(new Set(scopes.map((route) => `${route.method.toUpperCase()} ${route.path}`))).toEqual(
      runtimePaths,
    );
    for (const { method, path, scope } of scopes) {
      const operation = contract.paths[path.replace(/:([A-Za-z]+)/g, "{$1}")]?.[method];
      expect(operation?.["x-brandkit-scopes"], `${method} ${path}`).toEqual(
        scope === undefined ? [] : [scope],
      );
    }
  });

  it.each([
    ["CustomerStatus", CUSTOMER_STATUSES],
    ["Hosting", HOSTING_MODES],
    ["DatabaseEngine", DATABASE_ENGINES],
    ["AdminRole", ADMIN_ROLES],
    ["RuntimeScope", RUNTIME_SCOPES],
    ["JobKind", JOB_KINDS],
    ["JobStatus", JOB_STATUSES],
  ])("uses the same %s values as the contract", (name, values) => {
    expect(schemas[name]?.enum).toEqual([...values]);
  });

  it("uses the contract's prefixed-ID pattern and prefixes", () => {
    expect(schemas["PrefixedId"]?.pattern).toBe(PREFIXED_ID_PATTERN.source);
    expect(schemas["PrefixedId"]?.pattern).toContain(`(${ID_PREFIXES.join("|")})`);
  });
});
