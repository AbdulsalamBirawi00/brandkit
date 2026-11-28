/**
 * Document head details per brand (A-13): page title, favicon and `theme-color`. Shared by
 * `useBrandHead` (SPAs) and the Next.js metadata helper (P4-08).
 */
import { getThemeColors } from "./theme";
import type { ResolvedBrand } from "./types";

export interface BrandHeadInfo {
  /** Full page title. */
  title: string;
  /** Favicon URL, when the brand has one. */
  favicon?: string;
  /** `<meta name="theme-color">` value, when one is known. */
  themeColor?: string;
}

/**
 * Formats a page title with the brand's `head.titleTemplate` (`%s` is the page title). Without
 * a page title, or without a template, it falls back to the page title or the company name.
 */
export function formatBrandTitle(
  brand: Pick<ResolvedBrand, "company" | "head">,
  pageTitle?: string,
): string {
  if (pageTitle === undefined || pageTitle === "") return brand.company.name;
  const template = brand.head?.titleTemplate;
  return template?.includes("%s") ? template.replace("%s", () => pageTitle) : pageTitle;
}

/** Title, favicon and theme color for a brand. `themeColor` defaults to the light primary color. */
export function getBrandHead(
  brand: Pick<ResolvedBrand, "company" | "head" | "assets" | "theme">,
  pageTitle?: string,
): BrandHeadInfo {
  const info: BrandHeadInfo = { title: formatBrandTitle(brand, pageTitle) };
  const favicon = brand.assets?.favicon;
  if (favicon !== undefined) info.favicon = favicon;
  const themeColor = brand.head?.themeColor ?? getThemeColors(brand, "light").primary;
  if (themeColor !== undefined) info.themeColor = themeColor;
  return info;
}
