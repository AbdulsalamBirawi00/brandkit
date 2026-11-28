/**
 * BrandKit configuration model (plan §8). This is the public contract for brand configs.
 *
 * Runtime rules (patterns, URL policies, merge behavior) are enforced by the validators and
 * the registry, not by these types; the comments point to the plan section that defines each rule.
 */

/** Brand identifier. Must match `^[a-z0-9][a-z0-9-]{0,62}$` and equal its registry key (G-22). */
export type BrandId = string;

/** Color mode a user or app asks for. `"system"` follows `prefers-color-scheme` (G-03). */
export type ColorModePreference = "light" | "dark" | "system";

/** Color mode actually applied to the page. */
export type ResolvedColorMode = "light" | "dark";

/** A link shown by the footer or the login page (G-01). */
export interface BrandLink {
  label: string;
  /** Relative path, `https:`, `http:`, `mailto:` or `tel:` only; never `javascript:` (plan §11). */
  href: string;
  /** Open in a new tab with `rel="noopener noreferrer"`. */
  external?: boolean;
}

/** Company identity shown across the UI. */
export interface BrandCompany {
  name: string;
  legalName?: string;
  description?: string;
  website?: string;
  supportEmail?: string;
}

/** Language and text direction for a brand (A-01). */
export interface BrandLocale {
  /** BCP-47 language tag, e.g. `"ar-SA"`. */
  lang?: string;
  /** Text direction. Defaults to `"ltr"`. */
  dir?: "ltr" | "rtl";
}

/** Named image assets. Every URL follows the asset policy (G-05). */
export interface BrandAssets {
  logo?: string;
  logoDark?: string;
  logoCompact?: string;
  favicon?: string;
  [assetName: string]: string | undefined;
}

/**
 * Color tokens. Values follow the color policy (G-04); custom keys must match
 * `^[a-zA-Z][a-zA-Z0-9]*$`. `on*` colors are derived by contrast when omitted (A-02).
 */
export interface BrandColors {
  primary?: string;
  onPrimary?: string;
  secondary?: string;
  onSecondary?: string;
  background?: string;
  foreground?: string;
  surface?: string;
  surfaceForeground?: string;
  border?: string;
  muted?: string;
  mutedForeground?: string;
  danger?: string;
  onDanger?: string;
  success?: string;
  onSuccess?: string;
  warning?: string;
  onWarning?: string;
  [token: string]: string | undefined;
}

/** Font tokens, emitted as `--bk-font-*`. */
export interface BrandFont {
  family?: string;
  headingFamily?: string;
  monoFamily?: string;
  [token: string]: string | undefined;
}

/** Design tokens for one color mode. Emitted as `--bk-{group}-{kebab-key}` (plan §10). */
export interface BrandThemeMode {
  colors?: BrandColors;
  font?: BrandFont;
  radius?: Record<string, string>;
  space?: Record<string, string>;
  shadow?: Record<string, string>;
}

/** Light and optional dark tokens. Dark values are merged over light (G-02). */
export interface BrandTheme {
  /** Mode used when the user has no preference. Defaults to `"light"`. */
  defaultMode?: ResolvedColorMode;
  modes: {
    light: BrandThemeMode;
    dark?: BrandThemeMode;
  };
}

/** One navigation entry. Visibility here is presentation only, never authorization. */
export interface BrandNavigationItem {
  id: string;
  label: string;
  /** Same policy as {@link BrandLink.href}. */
  href?: string;
  /** Key into the icon map the host app registers. */
  icon?: string;
  children?: BrandNavigationItem[];
  /**
   * Feature flag that must be `true` for this item to show. A key missing from
   * `features` hides the item (G-08). Presentation visibility only; never an authorization rule.
   */
  feature?: string;
  /** Set `false` to hide the item and its subtree. */
  visible?: boolean;
  /** Open in a new tab. */
  external?: boolean;
}

/** App shell presentation. The host app maps `variant` to its own components. */
export interface BrandLayoutConfig {
  variant?: string;
  header?: {
    enabled?: boolean;
    showLogo?: boolean;
    sticky?: boolean;
  };
  sidebar?: {
    enabled?: boolean;
    /** Logical side, so RTL brands flip automatically (A-01). */
    position?: "start" | "end";
    collapsible?: boolean;
    defaultCollapsed?: boolean;
  };
  footer?: {
    enabled?: boolean;
    text?: string;
    links?: BrandLink[];
  };
  navigation?: BrandNavigationItem[];
}

/** Login page presentation. The login logic itself belongs to the host app. */
export interface BrandLoginConfig {
  /** Falls back to `assets.logo`. */
  logo?: string;
  /** Falls back to `company.name`. */
  title?: string;
  subtitle?: string;
  backgroundImage?: string;
  layout?: "centered" | "split" | "minimal";
  links?: BrandLink[];
}

/** Document head details (A-13). */
export interface BrandHead {
  /** Page title template; `%s` is replaced with the page title, e.g. `"%s · Acme"`. */
  titleTemplate?: string;
  /** `<meta name="theme-color">`. Defaults to the light `primary` color. */
  themeColor?: string;
}

/** JSON-safe metadata value (G-18). */
export type BrandMetadataValue = string | number | boolean | null;

/** A complete brand: what every brand looks like after inheritance is resolved. */
export interface BrandConfig {
  /** Config schema version (A-05). Defaults to `1`. */
  schemaVersion?: 1;
  id: BrandId;
  /** Parent brand to inherit from (plan §8 inheritance rules). */
  extends?: BrandId;
  company: BrandCompany;
  locale?: BrandLocale;
  assets?: BrandAssets;
  theme: BrandTheme;
  layout?: BrandLayoutConfig;
  login?: BrandLoginConfig;
  head?: BrandHead;
  /** UI capabilities only, not security permissions. */
  features?: Record<string, boolean>;
  /** JSON primitives only. Keys starting with `_` are server-only and stripped by `toClientBrand`. */
  metadata?: Record<string, BrandMetadataValue>;
}

/**
 * A brand as written in a registry. Child brands may omit anything their parent provides;
 * the resolved brand must still be a complete {@link BrandConfig} (inheritance rule 10).
 */
export type BrandConfigInput = Omit<BrandConfig, "company" | "theme"> & {
  company?: Partial<BrandCompany>;
  theme?: Partial<Omit<BrandTheme, "modes">> & { modes?: Partial<BrandTheme["modes"]> };
};

/** A brand after its `extends` chain is applied. Frozen in development (A-09). */
export interface ResolvedBrand extends Readonly<Omit<BrandConfig, "extends">> {
  readonly id: BrandId;
  /** Brand IDs from root ancestor to this brand, e.g. `["acme", "acme-premium"]`. */
  readonly lineage: readonly BrandId[];
}

/** Every brand an app knows about. Record keys must equal each brand's `id` (G-22). */
export interface BrandRegistry<Ids extends string = string> {
  defaultBrand: Ids;
  brands: Record<Ids, BrandConfigInput>;
}

/** Request data a resolver can use to pick a tenant. All of it is untrusted input. */
export interface BrandResolutionInput {
  hostname?: string;
  pathname?: string;
  headers?: Readonly<Record<string, string | undefined>>;
  cookies?: Readonly<Record<string, string | undefined>>;
}

/** Maps a request to a brand ID. Return `null` for an unknown tenant (G-12). */
export type BrandResolver = (
  input: BrandResolutionInput,
) => BrandId | null | Promise<BrandId | null>;
