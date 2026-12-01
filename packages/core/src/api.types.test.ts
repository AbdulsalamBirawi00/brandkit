/**
 * Compile-time tests for the public function signatures (P5-09). `pnpm typecheck` runs tsc
 * over this file, so a changed parameter or return type fails CI; the runtime test is empty.
 */
import { describe, expectTypeOf, it } from "vitest";

import {
  createThemeCss,
  createThemeTokens,
  defineBrandRegistry,
  deriveOnColor,
  getContrastRatio,
  getModeScript,
  isFeatureEnabled,
  parseColor,
  resolveBrand,
  toClientBrand,
} from "./index";
import type {
  BrandConfigInput,
  BrandIdOf,
  BrandRegistry,
  BrandTokenName,
  BrandTokens,
  FeatureKeyOf,
  ResolvedBrand,
  ResolvedColorMode,
  Rgba,
  MODE_COOKIE,
} from "./index";
import { safeValidateBrand, validateBrand, validateRegistry } from "./validate";
import type { BrandKitIssue, SafeValidateResult } from "./validate";

const registry = defineBrandRegistry({
  defaultBrand: "acme",
  brands: {
    acme: {
      id: "acme",
      company: { name: "Acme" },
      theme: { modes: { light: {} } },
      features: { payments: true },
    },
    nova: { id: "nova", extends: "acme", features: { cards: false } },
  },
});

describe("public API types", () => {
  it("keeps brand IDs and feature keys as literal types", () => {
    expectTypeOf<BrandIdOf<typeof registry>>().toEqualTypeOf<"acme" | "nova">();
    expectTypeOf<FeatureKeyOf<typeof registry>>().toEqualTypeOf<"payments" | "cards">();
    expectTypeOf(registry.defaultBrand).toEqualTypeOf<"acme">();
    // Type-checked only: calling it would throw.
    const _invalid = () =>
      // @ts-expect-error defaultBrand must be one of the keys
      defineBrandRegistry({ defaultBrand: "other", brands: registry.brands });
  });

  it("resolves to a ResolvedBrand", () => {
    expectTypeOf(resolveBrand).parameter(0).toEqualTypeOf<BrandRegistry>();
    expectTypeOf(resolveBrand).parameter(1).toEqualTypeOf<string>();
    expectTypeOf(resolveBrand).returns.toEqualTypeOf<ResolvedBrand>();
    expectTypeOf(toClientBrand).returns.toEqualTypeOf<ResolvedBrand>();
    expectTypeOf<ResolvedBrand["lineage"]>().toExtend<readonly string[]>();
  });

  it("types tokens and CSS", () => {
    expectTypeOf(createThemeTokens).parameter(1).toEqualTypeOf<ResolvedColorMode>();
    expectTypeOf(createThemeTokens).returns.toEqualTypeOf<BrandTokens>();
    expectTypeOf<keyof BrandTokens>().toEqualTypeOf<BrandTokenName>();
    expectTypeOf<"--bk-color-primary">().toExtend<BrandTokenName>();
    expectTypeOf<"--color-primary">().not.toExtend<BrandTokenName>();
    expectTypeOf(createThemeCss).returns.toEqualTypeOf<string>();
    expectTypeOf(getModeScript).returns.toEqualTypeOf<string>();
    expectTypeOf<typeof MODE_COOKIE>().toEqualTypeOf<"bk-mode">();
    // @ts-expect-error unknown mode
    const _badMode = () => getModeScript({ defaultMode: "dim" });
  });

  it("types color helpers as nullable", () => {
    expectTypeOf(parseColor).returns.toEqualTypeOf<Rgba | null>();
    expectTypeOf(getContrastRatio).returns.toEqualTypeOf<number | null>();
    expectTypeOf(deriveOnColor).returns.toEqualTypeOf<"#000000" | "#ffffff" | null>();
    expectTypeOf(isFeatureEnabled).returns.toEqualTypeOf<boolean>();
  });

  it("types the validate entry", () => {
    expectTypeOf(validateBrand).parameter(0).toEqualTypeOf<unknown>();
    expectTypeOf(validateBrand).returns.toEqualTypeOf<BrandConfigInput>();
    expectTypeOf(validateRegistry).returns.toEqualTypeOf<BrandRegistry>();
    expectTypeOf(safeValidateBrand).returns.toExtend<SafeValidateResult<BrandConfigInput>>();

    const result = safeValidateBrand({});
    if (result.success) expectTypeOf(result.data).toEqualTypeOf<BrandConfigInput>();
    else expectTypeOf(result.issues).toEqualTypeOf<BrandKitIssue[]>();
  });
});
