/**
 * Next.js metadata per brand (P4-08, A-13). Next reads `themeColor` from the `viewport` export,
 * so it has its own helper.
 */
import { formatBrandTitle, getBrandHead } from "@brandkit/core";
import type { ResolvedBrand } from "@brandkit/core";
import type { Metadata, Viewport } from "next";

type HeadBrand = Pick<ResolvedBrand, "company" | "head" | "assets" | "theme">;

export interface BrandMetadataOptions {
  /** Page title. Without it, the title is the company name. */
  title?: string;
}

/**
 * Metadata for `generateMetadata` in a layout: title (with the brand's `titleTemplate` as
 * Next's `title.template`, so child pages get it too), application name, description and favicon.
 */
export function getBrandMetadata(brand: HeadBrand, options: BrandMetadataOptions = {}): Metadata {
  const title = formatBrandTitle(brand, options.title);
  const template = brand.head?.titleTemplate;
  const metadata: Metadata = {
    title: template?.includes("%s") ? { default: title, template } : title,
    applicationName: brand.company.name,
  };
  if (brand.company.description !== undefined) metadata.description = brand.company.description;
  const { favicon } = getBrandHead(brand);
  if (favicon !== undefined) metadata.icons = { icon: favicon };
  return metadata;
}

/** Viewport for `generateViewport`: `themeColor` from `head.themeColor` or the light primary color. */
export function getBrandViewport(brand: HeadBrand): Viewport {
  const { themeColor } = getBrandHead(brand);
  return themeColor === undefined ? {} : { themeColor };
}
