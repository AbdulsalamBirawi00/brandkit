/**
 * Layout and login presentation with defaults applied (P3-04, P3-08; G-01). Pure data, shared
 * by the React hooks and the Next.js server helpers.
 */
import type { BrandLink, ResolvedBrand } from "./types";

export interface ResolvedBrandLayout {
  /** Host-defined layout name, e.g. `"sidebar"` or `"topbar"`; `undefined` when not set. */
  variant: string | undefined;
  header: { enabled: boolean; showLogo: boolean; sticky: boolean };
  sidebar: {
    enabled: boolean;
    /** Logical side, so RTL brands flip automatically (A-01). */
    position: "start" | "end";
    collapsible: boolean;
    /** Always `false` when the sidebar is not collapsible. */
    defaultCollapsed: boolean;
  };
  footer: { enabled: boolean; text: string | undefined; links: readonly BrandLink[] };
}

/**
 * The brand's layout with every default filled in: header on with logo, not sticky; sidebar on
 * at `start`, not collapsible; footer on only when it has text or links.
 */
export function getBrandLayout(brand: Pick<ResolvedBrand, "layout">): ResolvedBrandLayout {
  const { variant, header = {}, sidebar = {}, footer = {} } = brand.layout ?? {};
  const collapsible = sidebar.collapsible ?? false;
  const links = footer.links ?? [];
  const text = footer.text;
  return {
    variant,
    header: {
      enabled: header.enabled ?? true,
      showLogo: header.showLogo ?? true,
      sticky: header.sticky ?? false,
    },
    sidebar: {
      enabled: sidebar.enabled ?? true,
      position: sidebar.position ?? "start",
      collapsible,
      defaultCollapsed: collapsible && (sidebar.defaultCollapsed ?? false),
    },
    footer: {
      enabled: footer.enabled ?? (text !== undefined || links.length > 0),
      text,
      links,
    },
  };
}

export interface ResolvedBrandLogin {
  /** `login.logo`, falling back to `assets.logo`. */
  logo: string | undefined;
  /** `login.title`, falling back to `company.name`. */
  title: string;
  subtitle: string | undefined;
  backgroundImage: string | undefined;
  /** Default `"centered"`. */
  layout: "centered" | "split" | "minimal";
  links: readonly BrandLink[];
}

/** The brand's login presentation with fallbacks applied. The login logic stays in the host. */
export function getBrandLogin(
  brand: Pick<ResolvedBrand, "login" | "assets" | "company">,
): ResolvedBrandLogin {
  const login = brand.login ?? {};
  return {
    logo: login.logo ?? brand.assets?.logo,
    title: login.title ?? brand.company.name,
    subtitle: login.subtitle,
    backgroundImage: login.backgroundImage,
    layout: login.layout ?? "centered",
    links: login.links ?? [],
  };
}
