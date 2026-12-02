import { validate } from "@readme/openapi-parser";
import { describe, expect, it } from "vitest";

import { PlatformErrorCode, isPlatformErrorCode, PLATFORM_API_VERSION } from "./index";
import {
  brandSchema,
  bundled,
  operations,
  platformDoc,
  resolveRef,
  source,
  type Json,
} from "./test-document";

const ops = operations();
const isUnsafe = (method: string) => method !== "get";
const refs = (parameters: { $ref?: string }[] | undefined) =>
  (parameters ?? []).map((parameter) => parameter.$ref);

describe("openapi.yaml", () => {
  it("is a valid OpenAPI 3.1 document, as written and as bundled", async () => {
    for (const document of [source, bundled]) {
      const result = await validate(structuredClone(document) as never);
      expect(result.valid, JSON.stringify(result, null, 2)).toBe(true);
    }
    expect(source["openapi"]).toMatch(/^3\.1\./);
    // Full schema validation of two large documents is slow on a loaded CI runner.
  }, 30_000);

  it("uses a validator that does reject a broken document (sanity check)", async () => {
    const broken = structuredClone(source) as Json;
    delete (broken["info"] as Json)["title"];
    ((broken["paths"] as Json)["/healthz"] as Json)["get"] = { operationId: "login" };
    const result = await validate(broken as never);
    expect(result.valid).toBe(false);
  }, 30_000);

  it("versions every path except the health check", () => {
    for (const { path } of ops) {
      if (path === "/healthz") continue;
      expect(path).toMatch(new RegExp(`^/v${PLATFORM_API_VERSION}/(admin|runtime|one-time)/`));
    }
  });

  it("gives every operation a unique operationId, a summary and a tag", () => {
    const ids = ops.map(({ operation }) => operation.operationId);
    expect(new Set(ids).size).toBe(ops.length);
    for (const { path, method, operation } of ops) {
      expect(operation.operationId, `${method} ${path}`).toMatch(/^[a-z][A-Za-z]+$/);
      expect(operation["summary"], `${method} ${path}`).toEqual(expect.any(String));
      expect(operation.tags, `${method} ${path}`).toHaveLength(1);
    }
  });

  it("protects admin paths with the session, a role and CSRF on unsafe methods", () => {
    for (const { path, method, operation } of ops.filter((op) => op.path.startsWith("/v1/admin"))) {
      const label = `${method} ${path}`;
      if (operation.operationId === "login") {
        expect(operation.security, label).toEqual([]);
        continue;
      }
      expect(operation.security, label).toEqual([{ adminSession: [] }]);
      expect(["support", "owner"], label).toContain(operation["x-brandkit-role"]);
      expect(operation.responses, label).toHaveProperty("401");
      // Any signed-in admin may read or end their own session; everything else checks a role.
      if (operation.tags?.[0] !== "session") {
        expect(operation.responses, label).toHaveProperty("403");
      }
      if (isUnsafe(method)) {
        expect(refs(operation.parameters), label).toContain("#/components/parameters/Csrf");
      }
    }
  });

  it("protects runtime paths with a service token and declares the scopes", () => {
    for (const { path, method, operation } of ops.filter((op) =>
      op.path.startsWith("/v1/runtime"),
    )) {
      const label = `${method} ${path}`;
      expect(operation.security, label).toEqual([{ serviceToken: [] }]);
      expect(operation["x-brandkit-scopes"], label).toEqual(expect.any(Array));
      expect(operation.responses, label).toHaveProperty("401");
      expect(operation.responses, label).toHaveProperty("429");
    }
    const scopes = (id: string) =>
      ops.find((op) => op.operation.operationId === id)?.operation["x-brandkit-scopes"];
    expect(scopes("resolveCustomer")).toEqual(["runtime:resolve"]);
    expect(scopes("resolveCustomerById")).toEqual(["runtime:resolve"]);
    expect(scopes("getCustomerConnection")).toEqual(["runtime:connection"]);
  });

  it("leaves only login, health and one-time links without authentication", () => {
    const open = ops
      .filter(({ operation }) => (operation.security ?? []).length === 0)
      .map(({ operation }) => operation.operationId)
      .sort();
    expect(open).toEqual(["downloadOneTimeBundle", "getHealth", "getOneTimeConnection", "login"]);
  });

  it("requires If-Match on every change to a customer, its brand or a product", () => {
    for (const id of ["updateCustomer", "putCustomerBrand", "updateProduct"]) {
      const op = ops.find(({ operation }) => operation.operationId === id);
      expect(refs(op?.operation.parameters), id).toContain("#/components/parameters/IfMatch");
      expect(op?.operation.responses, id).toHaveProperty("412");
    }
  });

  it("never extends a closed schema with allOf (no object could satisfy both)", () => {
    const schemas = (source["components"] as Json)["schemas"] as Record<string, Json>;
    for (const [name, schema] of Object.entries(schemas)) {
      for (const part of (schema["allOf"] ?? []) as Json[]) {
        const target =
          typeof part["$ref"] === "string" ? (resolveRef(source, part["$ref"]) as Json) : part;
        expect(target["additionalProperties"], `${name} extends a closed schema`).not.toBe(false);
      }
    }
  });

  it("paginates every list endpoint with limit and cursor (lists, never a request per row)", () => {
    for (const { path, method, operation } of ops) {
      const ok = (operation.responses?.["200"] ?? {}) as Json;
      const schema = (
        (ok["content"] as Json | undefined)?.["application/json"] as Json | undefined
      )?.["schema"] as Json | undefined;
      const paged = JSON.stringify(schema ?? {}).includes("#/components/schemas/Page");
      if (!paged) continue;
      expect(method, path).toBe("get");
      expect(refs(operation.parameters), path).toEqual(
        expect.arrayContaining(["#/components/parameters/Limit", "#/components/parameters/Cursor"]),
      );
    }
    expect(ops.map(({ operation }) => operation.operationId)).toContain("bulkUpdateCustomers");
  });

  it("returns the full row data in customer lists (status, hosting, modules, domains, release)", () => {
    const summary = resolveRef(source, "#/components/schemas/CustomerSummary") as Json;
    expect(summary["required"]).toEqual(
      expect.arrayContaining(["status", "hosting", "modules", "domains", "schemaRelease"]),
    );
  });
});

describe("secrets", () => {
  const SECRET_NAMES = /^(password|connectionString|adminConnection|secret|token)$/;

  /** Walks a schema (following local refs) and reports secret-named properties that are readable. */
  function readableSecrets(node: unknown, path: string, seen = new Set<string>()): string[] {
    if (Array.isArray(node)) {
      return node.flatMap((item, index) => readableSecrets(item, `${path}[${index}]`, seen));
    }
    if (node === null || typeof node !== "object") return [];
    const object = node as Json;
    if (typeof object["$ref"] === "string") {
      const ref = object["$ref"];
      if (seen.has(ref)) return [];
      return readableSecrets(resolveRef(source, ref), ref, new Set([...seen, ref]));
    }
    const found: string[] = [];
    for (const [name, value] of Object.entries((object["properties"] ?? {}) as Json)) {
      const property = value as Json;
      const target = (
        typeof property["$ref"] === "string" ? resolveRef(source, property["$ref"]) : property
      ) as Json;
      const marked =
        target["writeOnly"] === true ||
        property["x-brandkit-secret-once"] === true ||
        property["x-brandkit-runtime-secret"] === true;
      if (SECRET_NAMES.test(name) && !marked) found.push(`${path}.${name}`);
    }
    for (const key of ["properties", "items", "allOf", "oneOf", "anyOf"]) {
      if (key in object) found.push(...readableSecrets(object[key], `${path}.${key}`, seen));
    }
    if (typeof object["additionalProperties"] === "object") {
      found.push(...readableSecrets(object["additionalProperties"], path, seen));
    }
    return found;
  }

  it("marks every secret-named property write-only, shown-once or runtime-only", () => {
    expect(readableSecrets(source["components"], "#/components")).toEqual([]);
  });

  it("returns stored secrets only from the runtime connection and one-time links", () => {
    const returnsConnection = ops
      .filter(({ operation }) =>
        JSON.stringify(operation.responses ?? {}).includes("RuntimeConnection"),
      )
      .map(({ operation }) => operation.operationId)
      .sort();
    expect(returnsConnection).toEqual(["getCustomerConnection", "getOneTimeConnection"]);
  });

  it("never lets the admin API read a customer's connection string", () => {
    const database = JSON.stringify(resolveRef(source, "#/components/schemas/CustomerDatabase"));
    expect(database).not.toContain("connectionString");
    const customer = JSON.stringify(resolveRef(source, "#/components/schemas/Customer"));
    expect(customer).not.toContain("RuntimeConnection");
  });

  it("sends Cache-Control: no-store with every response that carries a secret", () => {
    for (const id of [
      "getCustomerConnection",
      "getOneTimeConnection",
      "getDeploymentBundle",
      "downloadOneTimeBundle",
      "createInstanceToken",
      "createWebhook",
    ]) {
      const op = ops.find(({ operation }) => operation.operationId === id);
      const success = Object.entries(op?.operation.responses ?? {}).find(([status]) =>
        status.startsWith("2"),
      )?.[1] as Json;
      expect((success["headers"] as Json)["Cache-Control"], id).toEqual({
        schema: { type: "string", const: "no-store" },
      });
    }
  });
});

describe("error codes", () => {
  const enumCodes = (
    (resolveRef(source, "#/components/schemas/Problem") as Json)["properties"] as Json
  )["code"] as { enum: string[] };

  it("match PlatformErrorCode", () => {
    expect([...enumCodes.enum].sort()).toEqual(Object.values(PlatformErrorCode).sort());
  });

  it("match the table in PLATFORM.md §8", () => {
    const section = platformDoc.split("## 8. Errors")[1]?.split("\n## ")[0] ?? "";
    const documented = [...section.matchAll(/^\| `(BK_P_[A-Z_]+)` \|/gm)].map((match) => match[1]);
    expect(documented.sort()).toEqual(Object.values(PlatformErrorCode).sort());
  });

  it("narrows unknown values", () => {
    expect(isPlatformErrorCode("BK_P_CONFLICT")).toBe(true);
    expect(isPlatformErrorCode("BK_E_INVALID_COLOR")).toBe(false);
    expect(isPlatformErrorCode(404)).toBe(false);
  });
});

describe("bundle", () => {
  const schemas = (bundled["components"] as Json)["schemas"] as Json;

  it("inlines the brand schema from @brandkit/core and keeps the contract's description", () => {
    const brand = schemas["BrandConfig"] as Json;
    const expected = JSON.stringify(brandSchema["properties"]).replaceAll(
      '"#/$defs/',
      '"#/components/schemas/BrandConfig_',
    );
    expect(JSON.stringify(brand["properties"])).toBe(expected);
    expect(brand["description"]).toContain("validateBrand");
    expect(brand).not.toHaveProperty("$schema");
    expect(brand).not.toHaveProperty("$defs");
  });

  it("moves the brand schema's $defs into components and rewrites their refs", () => {
    const json = JSON.stringify(bundled);
    expect(json).not.toContain("#/$defs/");
    for (const name of Object.keys((brandSchema["$defs"] ?? {}) as Json)) {
      expect(schemas).toHaveProperty(`BrandConfig_${name}`);
    }
  });

  it("does not modify the source document", () => {
    expect((source["components"] as Json)["schemas"]).toHaveProperty("BrandConfig.type", "object");
  });
});
