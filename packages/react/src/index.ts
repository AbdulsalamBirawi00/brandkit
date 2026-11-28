/**
 * @brandkit/react — client runtime (plan §9.2). Every chunk starts with `"use client"`.
 */
export { BrandProvider } from "./BrandProvider";
export type { BrandProviderProps } from "./BrandProvider";
export type { BrandContextValue, ModeContextValue } from "./context";
export {
  useBrand,
  useBrandAssets,
  useBrandFeatures,
  useBrandNavigation,
  useBrandTheme,
  useBrandValue,
  useFeature,
} from "./hooks";
export type { UseBrandFeaturesResult, UseBrandResult, UseBrandThemeResult } from "./hooks";
export type { BrandPath, BrandPathValue } from "./path";
