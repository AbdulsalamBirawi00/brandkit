/**
 * Effective theme for a brand and mode (G-02) and derived `on*` colors (A-02).
 * Shared by tokens and contrast checks.
 */
import { deriveOnColor } from "./color";
import { mergeDeep } from "./merge";
import type { BrandThemeMode, ResolvedBrand, ResolvedColorMode } from "./types";

/** Standard colors whose `on*` partner is derived when omitted (A-02). */
const ON_COLOR_PAIRS = ["primary", "secondary", "danger", "success", "warning"] as const;

/** True when the brand defines a dark theme (G-02). Apps can hide the mode toggle otherwise. */
export function supportsDarkMode(brand: Pick<ResolvedBrand, "theme">): boolean {
  return brand.theme.modes.dark !== undefined;
}

/** The effective theme for a mode: light, or light with dark merged over it (G-02). */
export function getThemeMode(
  brand: Pick<ResolvedBrand, "theme">,
  mode: ResolvedColorMode,
): BrandThemeMode {
  const { light, dark } = brand.theme.modes;
  return (
    mode === "dark" && dark !== undefined ? mergeDeep(light, dark) : mergeDeep(light, undefined)
  ) as BrandThemeMode;
}

export function withDerivedOnColors(
  colors: Record<string, string | undefined>,
): Record<string, string | undefined> {
  const out = { ...colors };
  for (const name of ON_COLOR_PAIRS) {
    const onName = `on${name[0]?.toUpperCase() ?? ""}${name.slice(1)}`;
    const base = out[name];
    if (base !== undefined && out[onName] === undefined) {
      const derived = deriveOnColor(base);
      if (derived !== null) out[onName] = derived;
    }
  }
  return out;
}

/**
 * The effective colors for a mode, with missing standard `on*` colors derived (A-02).
 * This is what `createThemeTokens` emits for the color group.
 */
export function getThemeColors(
  brand: Pick<ResolvedBrand, "theme">,
  mode: ResolvedColorMode,
): Record<string, string | undefined> {
  return withDerivedOnColors(getThemeMode(brand, mode).colors ?? {});
}
