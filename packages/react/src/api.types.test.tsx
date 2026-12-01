/**
 * Compile-time tests for the public hooks and components (P5-09). `pnpm typecheck` runs tsc over
 * this file; the runtime test is empty. Typed IDs with `Register` are covered in `type-tests/`.
 */
import type {
  BrandAssets,
  BrandNavigationItem,
  BrandTokens,
  ColorModePreference,
  ResolvedBrand,
  ResolvedColorMode,
} from "@brandkit/core";
import type { ComponentProps, ReactElement, ReactNode } from "react";
import { describe, expectTypeOf, it } from "vitest";

import {
  BrandProvider,
  useBrandAssets,
  useBrandNavigation,
  useBrandValue,
  useFeature,
} from "./index";
import type {
  BrandProviderProps,
  BrandScopeProps,
  RegisteredBrandId,
  BrandScope,
  useBrand,
  useBrandFeatures,
  useBrandTheme,
} from "./index";
import { renderWithBrand } from "./testing";

describe("public API types", () => {
  it("types useBrand and useBrandTheme", () => {
    type Brand = ReturnType<typeof useBrand>;
    expectTypeOf<Brand["brand"]>().toEqualTypeOf<ResolvedBrand>();
    expectTypeOf<Brand["mode"]>().toEqualTypeOf<ColorModePreference>();
    expectTypeOf<Brand["resolvedMode"]>().toEqualTypeOf<ResolvedColorMode>();
    expectTypeOf<Brand["setMode"]>().parameter(0).toEqualTypeOf<ColorModePreference>();
    expectTypeOf<Brand["setBrand"]>().parameter(0).toEqualTypeOf<RegisteredBrandId>();
    expectTypeOf<Brand["supportsDarkMode"]>().toEqualTypeOf<boolean>();
    expectTypeOf<ReturnType<typeof useBrandTheme>["tokens"]>().toEqualTypeOf<BrandTokens>();
  });

  it("types the other hooks", () => {
    expectTypeOf(useFeature).returns.toEqualTypeOf<boolean>();
    expectTypeOf(useBrandAssets).returns.toEqualTypeOf<BrandAssets>();
    expectTypeOf(useBrandNavigation).returns.toEqualTypeOf<BrandNavigationItem[]>();
    expectTypeOf<
      ReturnType<typeof useBrandFeatures>["isEnabled"]
    >().returns.toEqualTypeOf<boolean>();
  });

  it("types brand paths for useBrandValue", () => {
    expectTypeOf(useBrandValue<"company.name">).returns.toEqualTypeOf<string>();
    expectTypeOf(useBrandValue<"locale.dir">).returns.toEqualTypeOf<"ltr" | "rtl" | undefined>();
    // Type-checked only: never rendered.
    function TypoCheck() {
      // @ts-expect-error not a path into a brand
      useBrandValue("company.nmae");
      return null;
    }
    expectTypeOf(TypoCheck).toBeFunction();
  });

  it("types the provider and scope props", () => {
    expectTypeOf<BrandProviderProps["initialResolvedMode"]>().toEqualTypeOf<
      ResolvedColorMode | undefined
    >();
    expectTypeOf<BrandProviderProps["children"]>().toEqualTypeOf<ReactNode>();
    expectTypeOf<ComponentProps<typeof BrandProvider>>().toEqualTypeOf<BrandProviderProps>();
    expectTypeOf<BrandScopeProps["data-bk-mode"]>().toEqualTypeOf<ResolvedColorMode | "system">();
    expectTypeOf<ComponentProps<typeof BrandScope>>().toHaveProperty("as");
    // @ts-expect-error unknown mode
    const _badMode = <BrandProvider defaultMode="dim" />;
  });

  it("types the testing entry", () => {
    expectTypeOf(renderWithBrand).parameter(0).toEqualTypeOf<ReactElement>();
  });
});
