/**
 * @brandkit/core/validate — runtime validation entry. The only place Zod is imported (plan G-11).
 * Value rules and validate* functions land here in P1-11 … P1-12.
 */

export { BRAND_SCHEMA_VERSION } from "./index";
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
  resolvedColorModeSchema,
} from "./schema/brand";
