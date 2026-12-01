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
import { ID_PREFIXES, PREFIXED_ID_PATTERN } from "./ids";

const require = createRequire(import.meta.url);
const contract = parse(
  readFileSync(require.resolve("@brandkit/platform-contract/openapi.yaml"), "utf8"),
) as {
  paths: Record<string, Record<string, unknown>>;
  components: { schemas: Record<string, { enum?: string[]; pattern?: string }> };
};
const schemas = contract.components.schemas;

describe("server ↔ OpenAPI contract", () => {
  it("implements only routes the contract declares (Hono :param → {param})", () => {
    const app = createApp({ db: {} as Database });
    for (const route of app.routes) {
      const path = route.path.replace(/:([A-Za-z]+)/g, "{$1}");
      expect(contract.paths, `${route.method} ${route.path}`).toHaveProperty([path]);
      expect(contract.paths[path], `${route.method} ${route.path}`).toHaveProperty([
        route.method.toLowerCase(),
      ]);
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
