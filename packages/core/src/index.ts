/**
 * @brandkit/core — framework-free entry (no Zod; see plan G-11).
 * Everything here is safe to import on the client.
 */

export type * from "./types";
export { mergeBrandConfig } from "./merge";
export { defineBrand, defineBrandRegistry, getLineage, MAX_INHERITANCE_DEPTH } from "./registry";
export type { BrandIdOf, BrandMap, FeatureKeyOf } from "./registry";
export { getDefaultBrand, resolveBrand } from "./resolve";
export { isValidBrandId } from "./policy";
export { deriveOnColor, getContrastRatio, parseColor } from "./color";
export type { Rgba } from "./color";
export { createThemeTokens, toKebabCase } from "./tokens";
export { getThemeColors, getThemeMode, supportsDarkMode } from "./theme";
export type { BrandTokenName, BrandTokens } from "./tokens";
export { createThemeCss, getModeScript, MODE_COOKIE } from "./css";
export { getContrastWarnings, MIN_TEXT_CONTRAST } from "./contrast";
export type { ContrastWarning } from "./contrast";
export { filterNavigation, isFeatureEnabled } from "./features";
export { CLIENT_BRAND_WARN_BYTES, toClientBrand } from "./client";
export { formatBrandTitle, getBrandHead } from "./head";
export { getBrandLayout, getBrandLogin } from "./presentation";
export type { ResolvedBrandLayout, ResolvedBrandLogin } from "./presentation";
export type { BrandHeadInfo } from "./head";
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
