/**
 * Brand hooks (P2-08). Each one reads only the context it needs, so brand-only hooks do not
 * rerender on mode changes (P2-09).
 */
import {
  createThemeTokens,
  filterNavigation,
  isFeatureEnabled,
  supportsDarkMode,
} from "@brandkit/core";
import type {
  BrandAssets,
  BrandNavigationItem,
  BrandTokens,
  ColorModePreference,
  ResolvedBrand,
  ResolvedColorMode,
} from "@brandkit/core";
import { useMemo } from "react";

import { useBrandContext, useModeContext } from "./context";
import { getAtPath } from "./path";
import type { RegisteredBrandId, RegisteredFeatureKey } from "./register";
import type { BrandPath, BrandPathValue } from "./path";

export interface UseBrandResult {
  brand: ResolvedBrand;
  brandId: RegisteredBrandId;
  setBrand: (brandId: RegisteredBrandId) => void;
  mode: ColorModePreference;
  resolvedMode: ResolvedColorMode;
  setMode: (mode: ColorModePreference) => void;
  /** False when the brand has no dark theme; dark mode then shows the light theme (G-02). */
  supportsDarkMode: boolean;
}

/** The active brand and mode with their setters. */
export function useBrand(): UseBrandResult {
  const { brand, brandId, setBrand } = useBrandContext("useBrand");
  const { mode, resolvedMode, setMode } = useModeContext("useBrand");
  return useMemo(
    () => ({
      brand,
      brandId,
      setBrand,
      mode,
      resolvedMode,
      setMode,
      supportsDarkMode: supportsDarkMode(brand),
    }),
    [brand, brandId, setBrand, mode, resolvedMode, setMode],
  );
}

export interface UseBrandThemeResult {
  /** CSS custom properties for the shown mode, e.g. `{"--bk-color-primary": "#0b5fff"}`. */
  tokens: BrandTokens;
  mode: ColorModePreference;
  resolvedMode: ResolvedColorMode;
  setMode: (mode: ColorModePreference) => void;
}

/** Theme tokens for the shown mode plus the mode controls. */
export function useBrandTheme(): UseBrandThemeResult {
  const { brand } = useBrandContext("useBrandTheme");
  const { mode, resolvedMode, setMode } = useModeContext("useBrandTheme");
  return useMemo(
    () => ({ tokens: createThemeTokens(brand, resolvedMode), mode, resolvedMode, setMode }),
    [brand, mode, resolvedMode, setMode],
  );
}

/** The value at a dot path in the active brand, e.g. `useBrandValue("company.name")`. */
export function useBrandValue<P extends BrandPath>(path: P): BrandPathValue<ResolvedBrand, P> {
  const { brand } = useBrandContext("useBrandValue");
  return getAtPath(brand, path) as BrandPathValue<ResolvedBrand, P>;
}

const NO_ASSETS: BrandAssets = Object.freeze({});

/** The active brand's assets (logos, favicon, images); an empty object when it has none. */
export function useBrandAssets(): BrandAssets {
  return useBrandContext("useBrandAssets").brand.assets ?? NO_ASSETS;
}

export interface UseBrandFeaturesResult {
  features: Readonly<Record<string, boolean>>;
  /** True only when the key is set to `true` (G-08). Presentation only, never authorization. */
  isEnabled: (key: RegisteredFeatureKey) => boolean;
}

const NO_FEATURES: Readonly<Record<string, boolean>> = Object.freeze({});

/** The active brand's feature flags. Presentation only, never authorization (plan §21 rule 5). */
export function useBrandFeatures(): UseBrandFeaturesResult {
  const { brand } = useBrandContext("useBrandFeatures");
  return useMemo(
    () => ({
      features: brand.features ?? NO_FEATURES,
      isEnabled: (key: RegisteredFeatureKey) => isFeatureEnabled(brand, key),
    }),
    [brand],
  );
}

/** True when the active brand turns `key` on. Presentation only, never authorization. */
export function useFeature(key: RegisteredFeatureKey): boolean {
  return isFeatureEnabled(useBrandContext("useFeature").brand, key);
}

/** The active brand's navigation with hidden items removed (G-08). */
export function useBrandNavigation(): BrandNavigationItem[] {
  const { brand } = useBrandContext("useBrandNavigation");
  return useMemo(() => filterNavigation(brand.layout?.navigation, brand.features), [brand]);
}
