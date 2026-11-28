/**
 * @brandkit/core/validate — runtime validation entry. The only place Zod is imported (plan G-11).
 */

export { BRAND_SCHEMA_VERSION } from "./index";
export {
  BrandKitError,
  BrandKitErrorCode,
  BrandKitValidationError,
  formatIssue,
  formatPath,
} from "./errors";
export type { BrandKitIssue, BrandKitPath } from "./errors";
export type { AssetPolicyOptions } from "./policy";
export {
  brandAssetsSchema,
  brandColorsSchema,
  brandCompanySchema,
  brandConfigInputSchema,
  brandConfigSchema,
  brandFontSchema,
  brandHeadSchema,
  brandIdSchema,
  brandLayoutConfigSchema,
  brandLinkSchema,
  brandLocaleSchema,
  brandLoginConfigSchema,
  brandMetadataValueSchema,
  brandNavigationItemSchema,
  brandRegistrySchema,
  brandThemeModeSchema,
  brandThemeSchema,
  colorModePreferenceSchema,
  createBrandSchemas,
  resolvedColorModeSchema,
} from "./schema/brand";
export type { BrandSchemaOptions, BrandSchemas } from "./schema/brand";
export {
  safeValidateBrand,
  safeValidateRegistry,
  validateBrand,
  validateRegistry,
} from "./schema/validate";
export type { SafeValidateResult, ValidateOptions } from "./schema/validate";
export { createBrandJsonSchema, createRegistryJsonSchema } from "./schema/json-schema";
