/**
 * Zod 4 schemas mirroring the §8 types (P1-10). Only `@brandkit/core/validate` imports this file,
 * so the root entry never ships Zod (G-11).
 *
 * These schemas check structure only. Value rules (brand ID pattern, color and asset policies,
 * token key/value safety, href policy) are layered on in P1-11.
 *
 * Objects are strict: an unknown key is an error, which catches typos such as `primay` in
 * hand-written JSON. Token groups and assets accept extra keys by design.
 */
import { z } from "zod";

import type { BrandNavigationItem } from "../types";

const optionalString = z.string().optional();

export const brandIdSchema = z.string();

export const colorModePreferenceSchema = z.enum(["light", "dark", "system"]);
export const resolvedColorModeSchema = z.enum(["light", "dark"]);

export const brandLinkSchema = z.strictObject({
  label: z.string(),
  href: z.string(),
  external: z.boolean().optional(),
});

export const brandCompanySchema = z.strictObject({
  name: z.string(),
  legalName: optionalString,
  description: optionalString,
  website: optionalString,
  supportEmail: optionalString,
});

export const brandLocaleSchema = z.strictObject({
  lang: optionalString,
  dir: z.enum(["ltr", "rtl"]).optional(),
});

export const brandAssetsSchema = z
  .object({
    logo: optionalString,
    logoDark: optionalString,
    logoCompact: optionalString,
    favicon: optionalString,
  })
  .catchall(optionalString);

export const brandColorsSchema = z
  .object({
    primary: optionalString,
    onPrimary: optionalString,
    secondary: optionalString,
    onSecondary: optionalString,
    background: optionalString,
    foreground: optionalString,
    surface: optionalString,
    surfaceForeground: optionalString,
    border: optionalString,
    muted: optionalString,
    mutedForeground: optionalString,
    danger: optionalString,
    onDanger: optionalString,
    success: optionalString,
    onSuccess: optionalString,
    warning: optionalString,
    onWarning: optionalString,
  })
  .catchall(optionalString);

export const brandFontSchema = z
  .object({
    family: optionalString,
    headingFamily: optionalString,
    monoFamily: optionalString,
  })
  .catchall(optionalString);

const tokenGroupSchema = z.record(z.string(), z.string());

export const brandThemeModeSchema = z.strictObject({
  colors: brandColorsSchema.optional(),
  font: brandFontSchema.optional(),
  radius: tokenGroupSchema.optional(),
  space: tokenGroupSchema.optional(),
  shadow: tokenGroupSchema.optional(),
});

const brandThemeModesSchema = z.strictObject({
  light: brandThemeModeSchema,
  dark: brandThemeModeSchema.optional(),
});

export const brandThemeSchema = z.strictObject({
  defaultMode: resolvedColorModeSchema.optional(),
  modes: brandThemeModesSchema,
});

export const brandNavigationItemSchema: z.ZodType<BrandNavigationItem> = z.strictObject({
  id: z.string(),
  label: z.string(),
  href: optionalString,
  icon: optionalString,
  get children() {
    return z.array(brandNavigationItemSchema).optional();
  },
  feature: optionalString,
  visible: z.boolean().optional(),
  external: z.boolean().optional(),
});

export const brandLayoutConfigSchema = z.strictObject({
  variant: optionalString,
  header: z
    .strictObject({
      enabled: z.boolean().optional(),
      showLogo: z.boolean().optional(),
      sticky: z.boolean().optional(),
    })
    .optional(),
  sidebar: z
    .strictObject({
      enabled: z.boolean().optional(),
      position: z.enum(["start", "end"]).optional(),
      collapsible: z.boolean().optional(),
      defaultCollapsed: z.boolean().optional(),
    })
    .optional(),
  footer: z
    .strictObject({
      enabled: z.boolean().optional(),
      text: optionalString,
      links: z.array(brandLinkSchema).optional(),
    })
    .optional(),
  navigation: z.array(brandNavigationItemSchema).optional(),
});

export const brandLoginConfigSchema = z.strictObject({
  logo: optionalString,
  title: optionalString,
  subtitle: optionalString,
  backgroundImage: optionalString,
  layout: z.enum(["centered", "split", "minimal"]).optional(),
  links: z.array(brandLinkSchema).optional(),
});

export const brandHeadSchema = z.strictObject({
  titleTemplate: optionalString,
  themeColor: optionalString,
});

export const brandMetadataValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);

/** A complete brand (every brand after inheritance is resolved). */
export const brandConfigSchema = z.strictObject({
  schemaVersion: z.literal(1).optional(),
  id: brandIdSchema,
  extends: brandIdSchema.optional(),
  company: brandCompanySchema,
  locale: brandLocaleSchema.optional(),
  assets: brandAssetsSchema.optional(),
  theme: brandThemeSchema,
  layout: brandLayoutConfigSchema.optional(),
  login: brandLoginConfigSchema.optional(),
  head: brandHeadSchema.optional(),
  features: z.record(z.string(), z.boolean()).optional(),
  metadata: z.record(z.string(), brandMetadataValueSchema).optional(),
});

/** A brand as written in a registry: child brands may omit what their parent provides. */
export const brandConfigInputSchema = brandConfigSchema.extend({
  company: brandCompanySchema.partial().optional(),
  theme: z
    .strictObject({
      defaultMode: resolvedColorModeSchema.optional(),
      modes: brandThemeModesSchema.partial().optional(),
    })
    .optional(),
});

/** Every brand an app knows about. */
export const brandRegistrySchema = z.strictObject({
  defaultBrand: brandIdSchema,
  brands: z.record(z.string(), brandConfigInputSchema),
});
