// Test helper: the source openapi.yaml, and the bundle the build publishes (brand schema inlined).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { parse } from "yaml";

import { bundleOpenApi } from "../scripts/bundle-openapi.mjs";

const require = createRequire(import.meta.url);

export type Json = Record<string, unknown>;

export const source = parse(
  readFileSync(new URL("../openapi.yaml", import.meta.url), "utf8"),
) as Json;

export const brandSchema = JSON.parse(
  readFileSync(require.resolve("@brandkit/core/brand.schema.json"), "utf8"),
) as Json;

export const bundled = bundleOpenApi(source, brandSchema);

export const platformDoc = readFileSync(
  new URL("../../../docs/planning/PLATFORM.md", import.meta.url),
  "utf8",
);

export const HTTP_METHODS = ["get", "put", "post", "delete", "patch"] as const;

export interface Operation {
  path: string;
  method: (typeof HTTP_METHODS)[number];
  operation: Json & {
    operationId?: string;
    security?: Record<string, string[]>[];
    parameters?: { $ref?: string; name?: string; in?: string }[];
    responses?: Record<string, unknown>;
    tags?: string[];
    "x-brandkit-role"?: string;
    "x-brandkit-scopes"?: string[];
  };
  pathParameters: { $ref?: string; name?: string; in?: string }[];
}

/** Every operation of the source document. */
export function operations(document: Json = source): Operation[] {
  const paths = document["paths"] as Record<string, Json>;
  return Object.entries(paths).flatMap(([path, item]) =>
    HTTP_METHODS.filter((method) => method in item).map((method) => ({
      path,
      method,
      operation: item[method] as Operation["operation"],
      pathParameters: (item["parameters"] ?? []) as Operation["pathParameters"],
    })),
  );
}

/** Follows a local `#/...` reference. */
export function resolveRef(document: Json, ref: string): unknown {
  return ref
    .replace(/^#\//, "")
    .split("/")
    .reduce<unknown>((node, key) => (node as Json | undefined)?.[key], document);
}
