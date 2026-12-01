/**
 * Compile-time tests for the `@brandkit/next` server API (P5-09). `pnpm typecheck` runs tsc
 * over this file; the runtime test is empty.
 */
import type {
  BrandResolver,
  ColorModePreference,
  ResolvedBrand,
  ResolvedColorMode,
} from "@brandkit/core";
import type { Metadata, Viewport } from "next";
import { describe, expectTypeOf, it } from "vitest";

import {
  createBrandProxy,
  createBrandResolver,
  getBrandHtmlProps,
  getBrandMetadata,
  getBrandViewport,
  getInitialMode,
  hostnameMap,
} from "./server";
import type {
  BrandHtmlProps,
  BrandResolverInstance,
  InitialMode,
  COLOR_SCHEME_HINT,
} from "./server";

describe("public API types", () => {
  it("types the resolver", () => {
    expectTypeOf(hostnameMap).returns.toEqualTypeOf<BrandResolver>();
    expectTypeOf(createBrandResolver).returns.toEqualTypeOf<BrandResolverInstance>();
    expectTypeOf<BrandResolverInstance["fromHeaders"]>().returns.toEqualTypeOf<
      Promise<ResolvedBrand>
    >();
    expectTypeOf<BrandResolverInstance["fromRequest"]>().parameter(0).toEqualTypeOf<Request>();
    expectTypeOf<BrandResolverInstance["forwardHeaders"]>().returns.toEqualTypeOf<
      Promise<Headers>
    >();
    // @ts-expect-error resolveTenant is required
    const _missing = () => createBrandResolver({});
  });

  it("types the proxy", () => {
    expectTypeOf(createBrandProxy).returns.toEqualTypeOf<(request: Request) => Promise<Response>>();
    // Any object with forwardHeaders works, e.g. a test double.
    expectTypeOf(createBrandProxy)
      .parameter(0)
      .toEqualTypeOf<Pick<BrandResolverInstance, "forwardHeaders">>();
  });

  it("types the root layout helpers", () => {
    expectTypeOf(getInitialMode).returns.toEqualTypeOf<InitialMode>();
    expectTypeOf<InitialMode["preference"]>().toEqualTypeOf<ColorModePreference>();
    expectTypeOf<InitialMode["resolved"]>().toEqualTypeOf<ResolvedColorMode>();
    expectTypeOf(getInitialMode).parameter(2).toEqualTypeOf<string | null | undefined>();
    expectTypeOf<typeof COLOR_SCHEME_HINT>().toEqualTypeOf<"sec-ch-prefers-color-scheme">();
    expectTypeOf(getBrandHtmlProps).returns.toEqualTypeOf<BrandHtmlProps>();
    expectTypeOf<BrandHtmlProps["dir"]>().toEqualTypeOf<"ltr" | "rtl">();
  });

  it("returns Next.js metadata types", () => {
    expectTypeOf(getBrandMetadata).returns.toEqualTypeOf<Metadata>();
    expectTypeOf(getBrandViewport).returns.toEqualTypeOf<Viewport>();
  });
});
