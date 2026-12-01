/**
 * Root layout helpers (P4-06, A-03): the mode to render on the server and the `<html>`
 * attributes for a brand, so the server HTML already matches what the browser shows.
 */
import { MODE_COOKIE, supportsDarkMode } from "@brandkit/core";
import type { ColorModePreference, ResolvedBrand, ResolvedColorMode } from "@brandkit/core";

export interface InitialMode {
  /**
   * The user's saved preference, else the brand's `theme.defaultMode`, else `"system"`. Pass it to
   * `BrandProvider` as `defaultMode` so the server render and hydration agree.
   */
  preference: ColorModePreference;
  /**
   * Mode for `<html data-bk-mode>`, and `BrandProvider`'s `initialResolvedMode`. Under
   * `"system"` it is the client hint when the browser sent one, else `"light"`;
   * `BrandModeScript` corrects `<html>` before first paint either way.
   */
  resolved: ResolvedColorMode;
}

const isPreference = (value: unknown): value is ColorModePreference =>
  value === "light" || value === "dark" || value === "system";

/**
 * Request header in which Chromium browsers send the OS color scheme once the server asks for it
 * (`createBrandProxy` does). Read it with `(await headers()).get(COLOR_SCHEME_HINT)`.
 */
export const COLOR_SCHEME_HINT = "sec-ch-prefers-color-scheme";

/**
 * Initial mode from the `bk-mode` cookie value (`(await cookies()).get(MODE_COOKIE)?.value`).
 * Under `"system"`, the optional {@link COLOR_SCHEME_HINT} header value (`"dark"` / `"light"`)
 * tells the server the OS mode; without it the server renders light and the client follows
 * right after hydration. A brand without a dark theme always renders light (G-02).
 */
export function getInitialMode(
  brand: Pick<ResolvedBrand, "theme">,
  cookieValue: string | null | undefined,
  colorSchemeHint?: string | null,
): InitialMode {
  const preference = isPreference(cookieValue)
    ? cookieValue
    : (brand.theme.defaultMode ?? "system");
  const wantsDark =
    preference === "dark" || (preference === "system" && colorSchemeHint === "dark");
  return { preference, resolved: wantsDark && supportsDarkMode(brand) ? "dark" : "light" };
}

/** Attributes for the root `<html>` element. */
export interface BrandHtmlProps {
  lang: string;
  dir: "ltr" | "rtl";
  "data-bk-brand": string;
  "data-bk-mode": ResolvedColorMode;
  /** The mode script may change `data-bk-mode` before React hydrates. */
  suppressHydrationWarning: true;
}

/**
 * `<html {...getBrandHtmlProps(brand, mode.resolved)}>`: `lang`, `dir` and the BrandKit
 * attributes. `lang` defaults to `fallbackLang` (`"en"`) when the brand has none.
 */
export function getBrandHtmlProps(
  brand: Pick<ResolvedBrand, "id" | "locale">,
  resolvedMode: ResolvedColorMode,
  fallbackLang = "en",
): BrandHtmlProps {
  return {
    lang: brand.locale?.lang ?? fallbackLang,
    dir: brand.locale?.dir ?? "ltr",
    "data-bk-brand": brand.id,
    "data-bk-mode": resolvedMode,
    suppressHydrationWarning: true,
  };
}

export { MODE_COOKIE };
