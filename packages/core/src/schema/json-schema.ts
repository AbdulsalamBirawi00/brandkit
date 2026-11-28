/**
 * JSON Schema export (P1-31, A-06). Gives editors autocomplete and checks for JSON brand files,
 * and lets non-TypeScript backends validate configs.
 *
 * The JSON Schema covers structure, enums, brand ID and token key patterns. Value policies that
 * need code (colors, asset URLs, hrefs, unsafe token values) are only enforced by
 * `validateBrand` / `validateRegistry`.
 */
import { z } from "zod";

import { brandConfigInputSchema, brandRegistrySchema } from "./brand";

type JsonSchema = Record<string, unknown>;

function toJsonSchema(schema: z.ZodType, title: string, description: string): JsonSchema {
  const { $schema, ...rest } = z.toJSONSchema(schema, { target: "draft-2020-12", io: "input" });
  return { $schema, title, description, ...rest };
}

/** JSON Schema for one brand file (`@brandkit/core/brand.schema.json`). */
export function createBrandJsonSchema(): JsonSchema {
  return toJsonSchema(
    brandConfigInputSchema,
    "BrandKit brand",
    "One BrandKit brand. Child brands may omit fields their parent provides. Validate with validateBrand from @brandkit/core/validate for color, asset and link policies.",
  );
}

/** JSON Schema for a whole registry file (`@brandkit/core/registry.schema.json`). */
export function createRegistryJsonSchema(): JsonSchema {
  return toJsonSchema(
    brandRegistrySchema,
    "BrandKit registry",
    "Every brand an app knows about. Keys of `brands` must equal each brand's `id`. Validate with validateRegistry from @brandkit/core/validate for value policies.",
  );
}
