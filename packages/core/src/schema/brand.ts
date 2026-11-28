/**
 * Zod 4 schemas for the §8 types (P1-10) with the §11 value policies layered on (P1-11).
 * Only `@brandkit/core/validate` imports this file, so the root entry never ships Zod (G-11).
 *
 * Objects are strict: an unknown key is an error, which catches typos such as `primay` in
 * hand-written JSON (D-32). Token groups, assets, features and metadata accept any key.
 *
 * Policy failures carry a BrandKit error code in `params.bkCode`; `toBrandKitIssues` maps them.
 */
import { z } from "zod";

import { BrandKitErrorCode } from "../errors";
import {
  BRAND_ID_PATTERN,
  TOKEN_KEY_PATTERN,
  isAllowedAssetUrl,
  isAllowedHref,
  isUnsafeTokenValue,
  isValidBrandId,
  isValidColor,
  isValidTokenKey,
} from "../policy";
import type { AssetPolicyOptions } from "../policy";
import type { BrandNavigationItem } from "../types";

/** Options that change what counts as valid. */
export interface BrandSchemaOptions {
  /** Asset URL policy options (G-05). */
  assets?: AssetPolicyOptions;
}

type Ctx = z.RefinementCtx;

function policyIssue(
  ctx: Ctx,
  bkCode: BrandKitErrorCode,
  message: string,
  input: unknown,
  path: (string | number)[] = [],
): void {
  ctx.addIssue({ code: "custom", message, input, path, params: { bkCode } });
}

const brandIdSchema = z
  .string()
  .superRefine((value, ctx) => {
    if (!isValidBrandId(value)) {
      policyIssue(
        ctx,
        BrandKitErrorCode.InvalidBrandId,
        "Expected a brand ID matching ^[a-z0-9][a-z0-9-]{0,62}$.",
        value,
      );
    }
  })
  // JSON Schema only (P1-31): the superRefine above is what runs.
  .meta({ pattern: BRAND_ID_PATTERN.source });

/** JSON Schema hint for token groups (P1-31): keys must be valid token keys. */
const tokenKeyMeta = { propertyNames: { pattern: TOKEN_KEY_PATTERN.source } };

const hrefSchema = z.string().superRefine((value, ctx) => {
  if (!isAllowedHref(value)) {
    policyIssue(
      ctx,
      BrandKitErrorCode.InvalidHref,
      "Expected a relative URL or an https:, http:, mailto: or tel: link.",
      value,
    );
  }
});

const colorSchema = z.string().superRefine((value, ctx) => {
  if (!isValidColor(value)) {
    policyIssue(ctx, BrandKitErrorCode.InvalidColor, "Expected a valid color value.", value);
  }
});

/** Checks every key of a token group, and every value with `checkValue`. */
function checkTokenGroup(
  group: Record<string, unknown>,
  ctx: Ctx,
  checkValue: (value: string, key: string) => void,
): void {
  for (const [key, value] of Object.entries(group)) {
    if (!isValidTokenKey(key)) {
      policyIssue(
        ctx,
        BrandKitErrorCode.InvalidTokenKey,
        "Expected a token key matching ^[a-zA-Z][a-zA-Z0-9]*$.",
        key,
        [key],
      );
    }
    if (typeof value === "string") checkValue(value, key);
  }
}

function safeTokenValues(group: Record<string, unknown>, ctx: Ctx): void {
  checkTokenGroup(group, ctx, (value, key) => {
    if (isUnsafeTokenValue(value)) {
      policyIssue(
        ctx,
        BrandKitErrorCode.UnsafeToken,
        'Expected a token value of at most 128 characters without ; { } < > \\ " newlines, url(, expression( or /*.',
        value,
        [key],
      );
    }
  });
}

function colorValues(group: Record<string, unknown>, ctx: Ctx): void {
  checkTokenGroup(group, ctx, (value, key) => {
    if (!isValidColor(value)) {
      policyIssue(ctx, BrandKitErrorCode.InvalidColor, "Expected a valid color value.", value, [
        key,
      ]);
    }
  });
}

/** Builds the schema set for one set of options. */
export function createBrandSchemas(options: BrandSchemaOptions = {}) {
  const optionalString = z.string().optional();

  const assetSchema = z.string().superRefine((value, ctx) => {
    if (!isAllowedAssetUrl(value, options.assets)) {
      policyIssue(
        ctx,
        BrandKitErrorCode.InvalidAssetUrl,
        "Expected an asset URL that is root-relative, ./ or ../, https:, or a data:image URL (png, jpeg, webp, gif, avif) up to 64 kB.",
        value,
      );
    }
  });

  const brandLinkSchema = z.strictObject({
    label: z.string(),
    href: hrefSchema,
    external: z.boolean().optional(),
  });

  const brandCompanySchema = z.strictObject({
    name: z.string(),
    legalName: optionalString,
    description: optionalString,
    website: hrefSchema.optional(),
    supportEmail: optionalString,
  });

  const brandLocaleSchema = z.strictObject({
    lang: optionalString,
    dir: z.enum(["ltr", "rtl"]).optional(),
  });

  const brandAssetsSchema = z
    .object({
      logo: assetSchema.optional(),
      logoDark: assetSchema.optional(),
      logoCompact: assetSchema.optional(),
      favicon: assetSchema.optional(),
    })
    .catchall(assetSchema.optional());

  const brandColorsSchema = z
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
    .catchall(optionalString)
    .superRefine(colorValues)
    .meta(tokenKeyMeta);

  const brandFontSchema = z
    .object({
      family: optionalString,
      headingFamily: optionalString,
      monoFamily: optionalString,
    })
    .catchall(optionalString)
    .superRefine(safeTokenValues)
    .meta(tokenKeyMeta);

  const tokenGroupSchema = z
    .record(z.string(), z.string())
    .superRefine(safeTokenValues)
    .meta(tokenKeyMeta);

  const brandThemeModeSchema = z.strictObject({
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

  const resolvedColorModeSchema = z.enum(["light", "dark"]);

  const brandThemeSchema = z.strictObject({
    defaultMode: resolvedColorModeSchema.optional(),
    modes: brandThemeModesSchema,
  });

  const brandNavigationItemSchema: z.ZodType<BrandNavigationItem> = z.strictObject({
    id: z.string(),
    label: z.string(),
    href: hrefSchema.optional(),
    icon: optionalString,
    get children() {
      return z.array(brandNavigationItemSchema).optional();
    },
    feature: optionalString,
    visible: z.boolean().optional(),
    external: z.boolean().optional(),
  });

  const brandLayoutConfigSchema = z.strictObject({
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

  const brandLoginConfigSchema = z.strictObject({
    logo: assetSchema.optional(),
    title: optionalString,
    subtitle: optionalString,
    backgroundImage: assetSchema.optional(),
    layout: z.enum(["centered", "split", "minimal"]).optional(),
    links: z.array(brandLinkSchema).optional(),
  });

  const brandHeadSchema = z.strictObject({
    titleTemplate: optionalString,
    themeColor: colorSchema.optional(),
  });

  const brandMetadataValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);

  /** A complete brand (every brand after inheritance is resolved). */
  const brandConfigSchema = z.strictObject({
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
  const brandConfigInputSchema = brandConfigSchema.extend({
    company: brandCompanySchema.partial().optional(),
    theme: z
      .strictObject({
        defaultMode: resolvedColorModeSchema.optional(),
        modes: brandThemeModesSchema.partial().optional(),
      })
      .optional(),
  });

  /** Every brand an app knows about. */
  const brandRegistrySchema = z.strictObject({
    defaultBrand: brandIdSchema,
    brands: z.record(z.string(), brandConfigInputSchema),
  });

  return {
    brandAssetsSchema,
    brandColorsSchema,
    brandCompanySchema,
    brandConfigInputSchema,
    brandConfigSchema,
    brandFontSchema,
    brandHeadSchema,
    brandLayoutConfigSchema,
    brandLinkSchema,
    brandLocaleSchema,
    brandLoginConfigSchema,
    brandMetadataValueSchema,
    brandNavigationItemSchema,
    brandRegistrySchema,
    brandThemeModeSchema,
    brandThemeSchema,
    resolvedColorModeSchema,
  };
}

export type BrandSchemas = ReturnType<typeof createBrandSchemas>;

/** Schemas with the default (strictest) options. */
export const defaultBrandSchemas: BrandSchemas = createBrandSchemas();

export const {
  brandAssetsSchema,
  brandColorsSchema,
  brandCompanySchema,
  brandConfigInputSchema,
  brandConfigSchema,
  brandFontSchema,
  brandHeadSchema,
  brandLayoutConfigSchema,
  brandLinkSchema,
  brandLocaleSchema,
  brandLoginConfigSchema,
  brandMetadataValueSchema,
  brandNavigationItemSchema,
  brandRegistrySchema,
  brandThemeModeSchema,
  brandThemeSchema,
  resolvedColorModeSchema,
} = defaultBrandSchemas;

export { brandIdSchema };
export const colorModePreferenceSchema = z.enum(["light", "dark", "system"]);
