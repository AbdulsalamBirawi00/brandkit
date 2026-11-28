import { afterEach, describe, expect, it, vi } from "vitest";

import { getContrastWarnings, MIN_TEXT_CONTRAST, warnLowContrast } from "./contrast";
import { fixtureRegistry } from "./fixtures";
import { resolveBrand } from "./resolve";
import { createThemeTokens } from "./tokens";
import type { BrandTheme } from "./types";

afterEach(() => {
  vi.restoreAllMocks();
});

const theme: BrandTheme = {
  modes: {
    light: {
      colors: {
        foreground: "#999",
        background: "#fff",
        primary: "#0b5fff",
        onPrimary: "#6ea0ff",
        surface: "var(--x)",
        surfaceForeground: "#000",
        secondary: "#facc15",
      },
    },
    dark: { colors: { foreground: "#eee", background: "#000" } },
  },
};

describe("getContrastWarnings (P1-30)", () => {
  it("lists pairs below 4.5:1, rounded, including explicit on-colors", () => {
    expect(getContrastWarnings({ theme }, "light")).toEqual([
      { mode: "light", foreground: "foreground", background: "background", ratio: 2.85 },
      { mode: "light", foreground: "onPrimary", background: "primary", ratio: 1.99 },
    ]);
  });

  it("skips unparseable colors and passes derived on-colors", () => {
    const warnings = getContrastWarnings({ theme }, "light");
    expect(warnings.some((w) => w.background === "surface")).toBe(false);
    expect(warnings.some((w) => w.background === "secondary")).toBe(false);
  });

  it("checks the merged dark palette", () => {
    expect(getContrastWarnings({ theme }, "dark")).toEqual([
      { mode: "dark", foreground: "onPrimary", background: "primary", ratio: 1.99 },
    ]);
  });

  it("finds nothing wrong with the fixture brands", () => {
    for (const id of Object.keys(fixtureRegistry.brands)) {
      const brand = resolveBrand(fixtureRegistry, id);
      expect(getContrastWarnings(brand, "light")).toEqual([]);
      expect(getContrastWarnings(brand, "dark")).toEqual([]);
    }
  });

  it("uses the WCAG AA threshold", () => {
    expect(MIN_TEXT_CONTRAST).toBe(4.5);
  });
});

describe("contrast warnings in development", () => {
  it("warns once per brand and mode when tokens are created", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const brand = { id: "lowcontrast", theme };
    createThemeTokens(brand, "light");
    createThemeTokens(brand, "light");
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]?.[0]).toBe(
      '[BrandKit] Brand "lowcontrast" (light): low text contrast, below 4.5:1: foreground on background is 2.85:1; onPrimary on primary is 1.99:1.',
    );
  });

  it("says nothing for a readable palette", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    warnLowContrast(resolveBrand(fixtureRegistry, "acme"), "dark");
    expect(spy).not.toHaveBeenCalled();
  });
});
