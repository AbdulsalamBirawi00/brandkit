import {
  BrandKitErrorCode,
  createThemeTokens,
  filterNavigation,
  resolveBrand,
} from "@brandkit/core";
import { fixtureRegistry } from "@brandkit/core/fixtures";
import { act, render, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, expectTypeOf, it, vi } from "vitest";

import { BrandProvider } from "./BrandProvider";
import {
  useBrand,
  useBrandAssets,
  useBrandFeatures,
  useBrandNavigation,
  useBrandTheme,
  useBrandValue,
  useFeature,
} from "./hooks";
import { getAtPath } from "./path";

const acme = resolveBrand(fixtureRegistry, "acme");
const nova = resolveBrand(fixtureRegistry, "nova");

function wrap(brandId = "acme") {
  return ({ children }: { children: ReactNode }) => (
    <BrandProvider registry={fixtureRegistry} defaultBrandId={brandId} defaultMode="light">
      {children}
    </BrandProvider>
  );
}

describe("hooks (P2-08)", () => {
  it.each([
    ["useBrand", () => useBrand()],
    ["useBrandTheme", () => useBrandTheme()],
    ["useBrandValue", () => useBrandValue("id")],
    ["useBrandAssets", () => useBrandAssets()],
    ["useBrandFeatures", () => useBrandFeatures()],
    ["useFeature", () => useFeature("payments")],
    ["useBrandNavigation", () => useBrandNavigation()],
  ])("%s throws outside the provider", (name, hook) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => renderHook(hook as () => unknown)).toThrow(
      expect.objectContaining({
        code: BrandKitErrorCode.MissingProvider,
        message: `${name} must be used inside <BrandProvider>.`,
      }),
    );
    vi.restoreAllMocks();
  });

  it("useBrandTheme returns tokens for the shown mode", () => {
    const { result } = renderHook(() => useBrandTheme(), { wrapper: wrap() });
    expect(result.current.tokens).toBe(createThemeTokens(acme, "light"));
    act(() => result.current.setMode("dark"));
    expect(result.current.mode).toBe("dark");
    expect(result.current.tokens).toBe(createThemeTokens(acme, "dark"));
  });

  it("useBrandValue reads typed dot paths", () => {
    const { result } = renderHook(
      () => ({
        name: useBrandValue("company.name"),
        dir: useBrandValue("locale.dir"),
        primary: useBrandValue("theme.modes.light.colors.primary"),
      }),
      { wrapper: wrap() },
    );
    expect(result.current.name).toBe(acme.company.name);
    expect(result.current.primary).toBe(acme.theme.modes.light.colors?.primary);
    expectTypeOf(result.current.name).toEqualTypeOf<string>();
    expectTypeOf(result.current.dir).toEqualTypeOf<"ltr" | "rtl" | undefined>();
  });

  it("getAtPath only follows own properties", () => {
    expect(getAtPath({ a: { b: 1 } }, "a.b")).toBe(1);
    expect(getAtPath({ a: { b: 1 } }, "a.c")).toBeUndefined();
    expect(getAtPath({ a: null }, "a.b")).toBeUndefined();
    expect(getAtPath({}, "constructor")).toBeUndefined();
    expect(getAtPath({ a: "text" }, "a.length")).toBeUndefined();
  });

  it("useBrandAssets returns the assets, or a stable empty object", () => {
    expect(renderHook(() => useBrandAssets(), { wrapper: wrap() }).result.current).toBe(
      acme.assets,
    );
    const { result, rerender } = renderHook(() => useBrandAssets(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <BrandProvider initialBrand={{ ...nova, assets: undefined }}>{children}</BrandProvider>
      ),
    });
    const first = result.current;
    rerender();
    expect(first).toEqual({});
    expect(result.current).toBe(first);
  });

  it("useBrandFeatures and useFeature follow G-08", () => {
    const { result } = renderHook(
      () => ({
        all: useBrandFeatures(),
        payments: useFeature("payments"),
        analytics: useFeature("analytics"),
        missing: useFeature("missing"),
      }),
      { wrapper: wrap() },
    );
    expect(result.current.all.features).toBe(acme.features);
    expect(result.current.all.isEnabled("cards")).toBe(true);
    expect(result.current.all.isEnabled("toString")).toBe(false);
    expect([result.current.payments, result.current.analytics, result.current.missing]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("useBrandFeatures returns an empty map for a brand without features", () => {
    const { result } = renderHook(() => useBrandFeatures(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <BrandProvider initialBrand={{ ...nova, features: undefined }}>{children}</BrandProvider>
      ),
    });
    expect(result.current.features).toEqual({});
  });

  it("useBrandNavigation returns the visible tree and keeps it stable", () => {
    const { result, rerender } = renderHook(() => useBrandNavigation(), { wrapper: wrap() });
    expect(result.current).toEqual(filterNavigation(acme.layout?.navigation, acme.features));
    expect(result.current.map((item) => item.id)).not.toContain("analytics");
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});

describe("rerenders (P2-09)", () => {
  it("brand-only hooks do not rerender on mode changes", () => {
    const counts = { brand: 0, mode: 0 };
    let setMode: ((mode: "dark") => void) | undefined;
    function BrandOnly() {
      useBrandNavigation();
      useFeature("payments");
      counts.brand += 1;
      return null;
    }
    function ModeUser() {
      setMode = useBrandTheme().setMode;
      counts.mode += 1;
      return null;
    }
    const brandOnly = <BrandOnly />;
    const modeUser = <ModeUser />;
    render(
      <BrandProvider registry={fixtureRegistry} defaultMode="light">
        {brandOnly}
        {modeUser}
      </BrandProvider>,
    );
    act(() => setMode?.("dark"));
    expect(counts).toEqual({ brand: 1, mode: 2 });
  });
});
