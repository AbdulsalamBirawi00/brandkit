/**
 * `@brandkit/react/testing` (P2-16, A-10): render components inside a `BrandProvider` in
 * Testing Library tests. Needs `@testing-library/react` in the host's dev dependencies.
 */
import type { BrandRegistry, ColorModePreference, ResolvedBrand } from "@brandkit/core";
import { render } from "@testing-library/react";
import type { RenderOptions, RenderResult } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";

import { BrandProvider } from "./BrandProvider";
import type { BrandProviderProps } from "./BrandProvider";
import type { RegisteredBrandId } from "./register";

export interface RenderWithBrandOptions extends Omit<RenderOptions, "wrapper" | "queries"> {
  /** Registry to resolve `brand` from and to allow `setBrand` in the test. */
  registry?: BrandRegistry;
  /** A brand ID from `registry`, or a resolved brand used directly. */
  brand?: RegisteredBrandId | ResolvedBrand;
  /** Mode preference. Default `"light"`, so results do not depend on the test machine. */
  mode?: ColorModePreference;
  /** Extra provider props, e.g. `{ scope: "none" }`. */
  providerProps?: Omit<
    BrandProviderProps,
    "children" | "registry" | "initialBrand" | "defaultBrandId"
  >;
}

/** Renders `ui` inside a `BrandProvider`. Cookies are neither read nor written. */
export function renderWithBrand(
  ui: ReactElement,
  { registry, brand, mode = "light", providerProps, ...options }: RenderWithBrandOptions = {},
): RenderResult {
  const brandProps: Pick<BrandProviderProps, "initialBrand" | "defaultBrandId"> =
    typeof brand === "object" ? { initialBrand: brand } : { defaultBrandId: brand };
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <BrandProvider
        registry={registry}
        defaultMode={mode}
        persistMode={false}
        {...brandProps}
        {...providerProps}
      >
        {children}
      </BrandProvider>
    );
  }
  return render(ui, { ...options, wrapper: Wrapper });
}
