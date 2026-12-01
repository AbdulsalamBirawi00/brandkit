/**
 * `<BrandProvider>` (P2-02 … P2-05; plan §9.2). Holds the active brand and color mode, both
 * controlled or uncontrolled, and by default writes the brand CSS and attributes on `<html>`.
 * State lives in React only, never in module variables (plan §21 rule 4).
 */
import {
  BrandKitError,
  BrandKitErrorCode,
  BrandNotFoundError,
  MODE_COOKIE,
  resolveBrand,
} from "@brandkit/core";
import type {
  BrandId,
  BrandRegistry,
  ColorModePreference,
  ResolvedBrand,
  ResolvedColorMode,
} from "@brandkit/core";
import { useCallback, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import { BrandContext, ModeContext } from "./context";
import type { BrandContextValue, ModeContextValue } from "./context";
import { failSoft } from "./dev";
import { isModePreference, readModeCookie, useSystemMode, writeModeCookie } from "./mode";
import type { RegisteredBrandId } from "./register";
import { useIsomorphicLayoutEffect, useRootScope } from "./root-scope";

export interface BrandProviderProps {
  children?: ReactNode;
  /** Brands available for runtime switching. Omit when only a server-resolved brand is used. */
  registry?: BrandRegistry;
  /** Controlled brand ID. Pair with `onBrandChange`. */
  brandId?: RegisteredBrandId;
  /** Initial brand ID when uncontrolled. Default: `initialBrand.id`, then `registry.defaultBrand`. */
  defaultBrandId?: RegisteredBrandId;
  /** Called with the new ID whenever `setBrand` switches brands. */
  onBrandChange?: (brandId: RegisteredBrandId) => void;
  /** A brand resolved on the server (send it through `toClientBrand`). Used for its own ID. */
  initialBrand?: ResolvedBrand;
  /** Controlled mode preference. Pair with `onModeChange`. */
  mode?: ColorModePreference;
  /**
   * Mode preference used until the user picks one (uncontrolled). Order: the user's choice
   * (`setMode`, or the saved `bk-mode` cookie with `persistMode`), then this prop, then the
   * active brand's `theme.defaultMode`, then `"system"`. Without a user choice, switching
   * brands follows the new brand's default.
   */
  defaultMode?: ColorModePreference;
  /**
   * The mode the server rendered with under the `"system"` preference (from `getInitialMode` in
   * `@brandkit/next`). The first client render uses it so hydration matches the server HTML;
   * the real system mode follows right after. Default `"light"`.
   */
  initialResolvedMode?: ResolvedColorMode;
  /** Called with the new preference whenever `setMode` runs. */
  onModeChange?: (mode: ColorModePreference) => void;
  /**
   * Saves the preference in the `bk-mode` cookie on `setMode` and reads it back on load
   * (A-03). Default `true`. Ignored while `mode` is controlled: the host owns persistence then.
   */
  persistMode?: boolean;
  /**
   * `"root"` (default) writes CSS into `<head>` and attributes on `<html>`, with no wrapper
   * element. `"none"` writes nothing; use `<BrandScope>` for container scope (G-16).
   */
  scope?: "root" | "none";
  /** CSP nonce for the injected `<style>` (A-04). */
  nonce?: string;
}

/** Keeps the latest callback in a ref so context values stay stable across parent renders. */
function useLatest<T>(value: T): { readonly current: T } {
  const ref = useRef(value);
  useIsomorphicLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

function getBrand(
  registry: BrandRegistry | undefined,
  initialBrand: ResolvedBrand | undefined,
  brandId: BrandId,
): ResolvedBrand {
  if (initialBrand?.id === brandId) return initialBrand;
  if (registry === undefined) {
    throw new BrandKitError(
      BrandKitErrorCode.BrandNotFound,
      `<BrandProvider> cannot show brand "${brandId}": pass a registry that contains it, or an initialBrand with this id.`,
    );
  }
  return resolveBrand(registry, brandId);
}

export function BrandProvider({
  children,
  registry,
  brandId: controlledBrandId,
  defaultBrandId,
  onBrandChange,
  initialBrand,
  mode: controlledMode,
  defaultMode,
  initialResolvedMode = "light",
  onModeChange,
  persistMode = true,
  scope = "root",
  nonce,
}: BrandProviderProps): ReactNode {
  const [uncontrolledBrandId, setUncontrolledBrandId] = useState<BrandId | undefined>(
    () => defaultBrandId ?? initialBrand?.id ?? registry?.defaultBrand,
  );
  const brandIdIsControlled = controlledBrandId !== undefined;
  const brandId = controlledBrandId ?? uncontrolledBrandId;
  if (brandId === undefined) {
    throw new BrandKitError(
      BrandKitErrorCode.InvalidValue,
      "<BrandProvider> needs a registry, an initialBrand or a brandId.",
    );
  }

  const brand = useMemo(
    () => getBrand(registry, initialBrand, brandId),
    [registry, initialBrand, brandId],
  );

  // The user's choice (saved cookie or setMode); undefined until they make one, so the
  // default can follow the brand when it switches.
  const [chosenMode, setChosenMode] = useState<ColorModePreference | undefined>(
    () => (persistMode ? readModeCookie(MODE_COOKIE) : null) ?? undefined,
  );
  const modeIsControlled = controlledMode !== undefined;
  const mode = controlledMode ?? chosenMode ?? defaultMode ?? brand.theme.defaultMode ?? "system";
  const systemMode = useSystemMode(mode === "system", initialResolvedMode);
  const resolvedMode = mode === "system" ? systemMode : mode;

  const onBrandChangeRef = useLatest(onBrandChange);
  const onModeChangeRef = useLatest(onModeChange);

  const setBrand = useCallback(
    (nextId: BrandId) => {
      const known =
        (registry !== undefined && Object.hasOwn(registry.brands, nextId)) ||
        initialBrand?.id === nextId;
      if (!known) {
        failSoft(new BrandNotFoundError(nextId));
        return;
      }
      if (nextId === brandId) return;
      if (!brandIdIsControlled) setUncontrolledBrandId(nextId);
      onBrandChangeRef.current?.(nextId as RegisteredBrandId);
    },
    [registry, initialBrand, brandId, brandIdIsControlled, onBrandChangeRef],
  );

  const setMode = useCallback(
    (next: ColorModePreference) => {
      if (!isModePreference(next)) {
        failSoft(
          new BrandKitError(
            BrandKitErrorCode.InvalidValue,
            `setMode expects "light", "dark" or "system", got ${JSON.stringify(next)}.`,
          ),
        );
        return;
      }
      if (!modeIsControlled) {
        setChosenMode(next);
        if (persistMode) writeModeCookie(MODE_COOKIE, next);
      }
      onModeChangeRef.current?.(next);
    },
    [modeIsControlled, persistMode, onModeChangeRef],
  );

  useRootScope(scope === "root", brand, mode, resolvedMode, nonce);

  const brandValue = useMemo<BrandContextValue>(
    () => ({ brand, brandId: brand.id as RegisteredBrandId, setBrand }),
    [brand, setBrand],
  );
  const modeValue = useMemo<ModeContextValue>(
    () => ({ mode, resolvedMode, setMode }),
    [mode, resolvedMode, setMode],
  );

  return (
    <BrandContext.Provider value={brandValue}>
      <ModeContext.Provider value={modeValue}>{children}</ModeContext.Provider>
    </BrandContext.Provider>
  );
}
