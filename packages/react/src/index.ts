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
export { BrandScope, useBrandScopeProps } from "./scope";
export type { BrandScopeComponentProps, BrandScopeProps } from "./scope";
export type { RegisteredBrandId, RegisteredFeatureKey, Register } from "./register";
export { BrandImage, BrandLogo, BrandText, Feature } from "./components";
export type { BrandImageProps, BrandLogoProps, BrandTextProps, FeatureProps } from "./components";
export { BrandNavigation } from "./navigation";
export type {
  BrandIconMap,
  BrandNavigationItemState,
  BrandNavigationLinkProps,
  BrandNavigationProps,
} from "./navigation";
export { useBrandHead } from "./head";
export {
  BrandFooter,
  BrandHeader,
  BrandLayout,
  BrandSidebar,
  BrandSidebarToggle,
  useBrandLayout,
  useBrandSidebar,
} from "./layout";
export type { BrandLayoutProps, BrandSidebarProps, BrandSidebarState } from "./layout";
export { BrandLogin, useBrandLogin } from "./login";
export type { BrandLoginProps } from "./login";
