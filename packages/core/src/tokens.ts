/**
 * Theme tokens → CSS custom properties (P1-19; contract in docs/tokens.md, D-06, D-31).
 *
 * `--bk-{group}-{kebab-key}`; groups in the order color, font, radius, space, shadow; keys
 * sorted by config key; dark values merged over light (G-02); missing standard `on*` colors
 * derived by contrast (A-02). Every key and value is re-checked before it is emitted (G-06).
 */
import { deriveOnColor } from "./color";
import { BrandKitError, BrandKitErrorCode } from "./errors";
import { mergeDeep } from "./merge";
import { isUnsafeTokenValue, isValidTokenKey } from "./policy";
import type { BrandThemeMode, ResolvedBrand, ResolvedColorMode } from "./types";

/** A CSS custom property name produced by BrandKit. */
export type BrandTokenName = `--bk-${string}`;

/** Token name → value for one brand and mode, in emission order. */
export type BrandTokens = Readonly<Record<BrandTokenName, string>>;

/** Config group → CSS group, in emission order (plan §10). */
const GROUPS = [
  ["colors", "color"],
  ["font", "font"],
  ["radius", "radius"],
  ["space", "space"],
  ["shadow", "shadow"],
] as const satisfies readonly (readonly [keyof BrandThemeMode, string])[];

/** Standard colors whose `on*` partner is derived when omitted (A-02). */
const ON_COLOR_PAIRS = ["primary", "secondary", "danger", "success", "warning"] as const;

/** `surfaceForeground` → `surface-foreground` (D-31). */
export function toKebabCase(key: string): string {
  return key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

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

function withDerivedOnColors(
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

function assertSafe(brandId: string, group: string, key: string, value: string): void {
  if (!isValidTokenKey(key)) {
    throw new BrandKitError(
      BrandKitErrorCode.InvalidTokenKey,
      `Brand "${brandId}": token key "${group}.${key}" must match ^[a-zA-Z][a-zA-Z0-9]*$.`,
    );
  }
  if (isUnsafeTokenValue(value)) {
    throw new BrandKitError(
      BrandKitErrorCode.UnsafeToken,
      `Brand "${brandId}": token "${group}.${key}" has a value that is unsafe in CSS. Validate configs with validateBrand before resolving them.`,
    );
  }
}

const cache = new WeakMap<object, Partial<Record<ResolvedColorMode, BrandTokens>>>();

/**
 * Creates the CSS custom properties for one brand and mode. The result is frozen and memoized
 * per brand object, and identical input always gives identical output (plan §10 rule 5).
 *
 * @throws {BrandKitError} `BK_E_INVALID_TOKEN_KEY` or `BK_E_UNSAFE_TOKEN` for values that
 * could break out of CSS (G-06).
 */
export function createThemeTokens(
  brand: Pick<ResolvedBrand, "id" | "theme">,
  mode: ResolvedColorMode,
): BrandTokens {
  const cached = cache.get(brand)?.[mode];
  if (cached !== undefined) return cached;

  const theme = getThemeMode(brand, mode);
  const tokens: Record<BrandTokenName, string> = {};
  for (const [configGroup, cssGroup] of GROUPS) {
    const rawGroup = theme[configGroup] as Record<string, string | undefined> | undefined;
    if (rawGroup === undefined) continue;
    const group = configGroup === "colors" ? withDerivedOnColors(rawGroup) : rawGroup;
    for (const key of Object.keys(group).sort()) {
      const value = group[key];
      if (value === undefined) continue;
      assertSafe(brand.id, configGroup, key, value);
      tokens[`--bk-${cssGroup}-${toKebabCase(key)}`] = value.trim();
    }
  }

  const frozen = Object.freeze(tokens);
  cache.set(brand, { ...cache.get(brand), [mode]: frozen });
  return frozen;
}
