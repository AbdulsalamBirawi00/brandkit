/**
 * @brandkit/next/server — server-only helpers for the App Router (plan §9.3).
 */
import "server-only";

export { BrandModeScript, BrandStyles } from "./components";
export type { BrandModeScriptProps, BrandStylesProps } from "./components";
export { COLOR_SCHEME_HINT, getBrandHtmlProps, getInitialMode, MODE_COOKIE } from "./document";
export type { BrandHtmlProps, InitialMode } from "./document";
export { hostnameMap, normalizeHostname, readHostname } from "./hostname";
export type { HeaderReader, HostnameMapOptions } from "./hostname";
export { getBrandMetadata, getBrandViewport } from "./metadata";
export type { BrandMetadataOptions } from "./metadata";
export { createBrandProxy } from "./proxy";
export type { BrandProxyOptions } from "./proxy";
export { BRAND_HEADER, createBrandResolver } from "./resolver";
export type {
  BrandResolverInstance,
  BrandResolverOptions,
  UnknownTenantBehavior,
} from "./resolver";
