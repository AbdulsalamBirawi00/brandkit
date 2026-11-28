/**
 * Compile-time contract tests for the §8 configuration model.
 * `expectTypeOf` and `@ts-expect-error` are checked by `pnpm typecheck` (tsc), so a type
 * regression fails CI even though these assertions do nothing at runtime.
 */
import { describe, expectTypeOf, it } from "vitest";

import type {
  BrandConfig,
  BrandConfigInput,
  BrandLayoutConfig,
  BrandRegistry,
  BrandResolver,
  ColorModePreference,
  ResolvedBrand,
  ResolvedColorMode,
} from "./index";

const acme = {
  id: "acme",
  company: { name: "Acme Finance" },
  locale: { lang: "en", dir: "ltr" },
  theme: {
    modes: {
      light: { colors: { primary: "#0b5fff", brandAccent: "#ffb300" }, space: { md: "1rem" } },
      dark: { colors: { primary: "#6ea0ff" } },
    },
  },
  layout: {
    sidebar: { position: "start", defaultCollapsed: false },
    footer: { enabled: true, links: [{ label: "Privacy", href: "/privacy" }] },
  },
  features: { payments: true },
  metadata: { plan: "pro", seats: 10, _internalId: null },
} satisfies BrandConfig;

describe("BrandConfig", () => {
  it("accepts a complete brand with custom color tokens and metadata", () => {
    expectTypeOf(acme).toExtend<BrandConfig>();
  });

  it("requires company and theme.modes.light", () => {
    // @ts-expect-error company is required on a complete brand
    const noCompany: BrandConfig = { id: "x", theme: { modes: { light: {} } } };
    // @ts-expect-error theme.modes.light is required on a complete brand
    const noLight: BrandConfig = { id: "x", company: { name: "X" }, theme: { modes: {} } };
    expectTypeOf(noCompany).toEqualTypeOf<BrandConfig>();
    expectTypeOf(noLight).toEqualTypeOf<BrandConfig>();
  });

  it("only allows schemaVersion 1", () => {
    // @ts-expect-error unknown schema version
    const v2: BrandConfig = { ...acme, schemaVersion: 2 };
    expectTypeOf(v2.schemaVersion).toEqualTypeOf<1 | undefined>();
  });

  it("only allows JSON primitives in metadata", () => {
    // @ts-expect-error objects are not allowed in metadata
    const nested: BrandConfig = { ...acme, metadata: { deep: { a: 1 } } };
    expectTypeOf(nested.metadata).toEqualTypeOf<
      Record<string, string | number | boolean | null> | undefined
    >();
  });
});

describe("BrandLayoutConfig", () => {
  it("uses logical sidebar sides (A-01)", () => {
    expectTypeOf<NonNullable<BrandLayoutConfig["sidebar"]>["position"]>().toEqualTypeOf<
      "start" | "end" | undefined
    >();
    // @ts-expect-error physical sides were replaced by start/end
    const left: BrandLayoutConfig = { sidebar: { position: "left" } };
    expectTypeOf(left).toEqualTypeOf<BrandLayoutConfig>();
  });
});

describe("BrandConfigInput", () => {
  it("lets a child brand omit what its parent provides", () => {
    const premium = {
      id: "acme-premium",
      extends: "acme",
      company: { name: "Acme Premium" },
      theme: { modes: { dark: { colors: { primary: "#000" } } } },
    } satisfies BrandConfigInput;
    expectTypeOf(premium).toExtend<BrandConfigInput>();
  });

  it("accepts every complete brand", () => {
    expectTypeOf<BrandConfig>().toExtend<BrandConfigInput>();
  });
});

describe("ResolvedBrand", () => {
  it("has a readonly lineage and no extends", () => {
    expectTypeOf<ResolvedBrand["lineage"]>().toEqualTypeOf<readonly string[]>();
    expectTypeOf<ResolvedBrand>().not.toHaveProperty("extends");
  });
});

describe("modes, registry and resolver", () => {
  it("separates preference from resolved mode (G-03)", () => {
    expectTypeOf<ResolvedColorMode>().toExtend<ColorModePreference>();
    expectTypeOf<"system">().not.toExtend<ResolvedColorMode>();
  });

  it("keys the registry by brand ID", () => {
    const registry = {
      defaultBrand: "acme",
      brands: { acme, "acme-premium": { id: "acme-premium", extends: "acme" } },
    } satisfies BrandRegistry<"acme" | "acme-premium">;
    expectTypeOf(registry).toExtend<BrandRegistry>();
  });

  it("lets a resolver return null or a promise (G-12)", () => {
    expectTypeOf<ReturnType<BrandResolver>>().toEqualTypeOf<
      string | null | Promise<string | null>
    >();
  });
});
