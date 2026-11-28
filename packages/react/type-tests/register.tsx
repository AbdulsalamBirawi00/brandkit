/**
 * Compile-time checks for `Register` (P2-15, A-07). Type-checked only, never run.
 */
import { defineBrandRegistry } from "@brandkit/core";

import { BrandProvider, useBrand, useBrandFeatures, useFeature } from "../src/index";

const registry = defineBrandRegistry({
  defaultBrand: "alpha",
  brands: {
    alpha: {
      id: "alpha",
      company: { name: "Alpha" },
      theme: { modes: { light: {} } },
      features: { payments: true },
    },
    beta: {
      id: "beta",
      extends: "alpha",
      features: { cards: false },
    },
  },
});

declare module "../src/register" {
  interface Register {
    registry: typeof registry;
  }
}

export function Checks() {
  const { brandId, setBrand } = useBrand();
  const accepted: "alpha" | "beta" = brandId;
  setBrand("beta");
  // @ts-expect-error unknown brand ID
  setBrand("gamma");

  useFeature("payments");
  useFeature("cards");
  // @ts-expect-error unknown feature key
  useFeature("paymnts");
  // @ts-expect-error unknown feature key
  useBrandFeatures().isEnabled("analytics");

  return (
    <>
      <BrandProvider
        registry={registry}
        defaultBrandId="beta"
        onBrandChange={(id: "alpha" | "beta") => id}
      >
        {accepted}
      </BrandProvider>
      {/* @ts-expect-error unknown brand ID */}
      <BrandProvider registry={registry} brandId="gamma" />
    </>
  );
}
