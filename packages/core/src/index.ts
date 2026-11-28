/**
 * @brandkit/core — framework-free entry (no Zod; see plan G-11).
 * Tokens, CSS and feature helpers land here from P1-19 on.
 */

export type * from "./types";
export { mergeBrandConfig } from "./merge";
export { defineBrand, defineBrandRegistry, getLineage, MAX_INHERITANCE_DEPTH } from "./registry";
export type { BrandIdOf, BrandMap, FeatureKeyOf } from "./registry";
export { getDefaultBrand, resolveBrand } from "./resolve";
export {
  BrandKitError,
  BrandKitErrorCode,
  BrandKitValidationError,
  BrandNotFoundError,
  CircularInheritanceError,
  formatIssue,
  formatPath,
} from "./errors";
export type { BrandKitIssue, BrandKitPath } from "./errors";

/** Version of the brand configuration schema this build understands (plan A-05). */
export const BRAND_SCHEMA_VERSION = 1 as const;
