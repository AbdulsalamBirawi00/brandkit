/**
 * Two contexts so components that read only the brand do not rerender on mode changes, and
 * the other way round (P2-02, P2-09).
 */
import { BrandKitError, BrandKitErrorCode } from "@brandkit/core";
import type { ColorModePreference, ResolvedBrand, ResolvedColorMode } from "@brandkit/core";
import { createContext, useContext } from "react";

import type { RegisteredBrandId } from "./register";

export interface BrandContextValue {
  /** The active brand, resolved and frozen. */
  brand: ResolvedBrand;
  brandId: RegisteredBrandId;
  /**
   * Switches to another brand from the registry. An unknown ID throws in development and is
   * logged and ignored in production (G-12).
   */
  setBrand: (brandId: RegisteredBrandId) => void;
}

export interface ModeContextValue {
  /** The user's preference: `light`, `dark` or `system`. */
  mode: ColorModePreference;
  /** What is shown: `light` or `dark` (`system` follows `prefers-color-scheme`). */
  resolvedMode: ResolvedColorMode;
  setMode: (mode: ColorModePreference) => void;
}

export const BrandContext = createContext<BrandContextValue | null>(null);
BrandContext.displayName = "BrandKitBrand";

export const ModeContext = createContext<ModeContextValue | null>(null);
ModeContext.displayName = "BrandKitMode";

function missingProvider(hook: string): BrandKitError {
  return new BrandKitError(
    BrandKitErrorCode.MissingProvider,
    `${hook} must be used inside <BrandProvider>.`,
  );
}

export function useBrandContext(hook: string): BrandContextValue {
  const value = useContext(BrandContext);
  if (value === null) throw missingProvider(hook);
  return value;
}

export function useModeContext(hook: string): ModeContextValue {
  const value = useContext(ModeContext);
  if (value === null) throw missingProvider(hook);
  return value;
}
