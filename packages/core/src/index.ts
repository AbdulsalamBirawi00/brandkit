/**
 * @brandkit/core — framework-free entry (no Zod; see plan G-11).
 * Feature, navigation and client-payload helpers land here in P1-22 … P1-23.
 */

export type * from "./types";
export { mergeBrandConfig } from "./merge";
export { defineBrand, defineBrandRegistry, getLineage, MAX_INHERITANCE_DEPTH } from "./registry";
export type { BrandIdOf, BrandMap, FeatureKeyOf } from "./registry";
export { getDefaultBrand, resolveBrand } from "./resolve";
export { deriveOnColor, getContrastRatio, parseColor } from "./color";
export type { Rgba } from "./color";
export { createThemeTokens, getThemeMode, supportsDarkMode, toKebabCase } from "./tokens";
export type { BrandTokenName, BrandTokens } from "./tokens";
export { createThemeCss, getModeScript, MODE_COOKIE } from "./css";
export type { ModeScriptOptions, ThemeCssOptions } from "./css";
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
