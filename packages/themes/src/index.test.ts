import {
  createThemeCss,
  getContrastRatio,
  getContrastWarnings,
  getThemeColors,
  getThemeMode,
  resolveBrand,
  supportsDarkMode,
} from "@brandkit/core";
import type { BrandTheme, ResolvedColorMode } from "@brandkit/core";
import { validateBrand } from "@brandkit/core/validate";
import { describe, expect, it } from "vitest";

import { corporateTheme, minimalTheme, modernTheme, withColors } from "./index";

const PRESETS = { corporate: corporateTheme, modern: modernTheme, minimal: minimalTheme };
const MODES: ResolvedColorMode[] = ["light", "dark"];

const STANDARD_COLORS = [
  "primary",
  "secondary",
  "background",
  "foreground",
  "surface",
  "surfaceForeground",
  "border",
  "muted",
  "mutedForeground",
  "danger",
  "success",
  "warning",
];

const brandWith = (theme: BrandTheme) => ({ id: "test", company: { name: "Test" }, theme });
const resolve = (theme: BrandTheme) =>
  resolveBrand({ defaultBrand: "test", brands: { test: brandWith(theme) } }, "test");

describe.each(Object.entries(PRESETS))("%s theme", (_name, theme) => {
  it("is a valid brand theme", () => {
    expect(() => validateBrand(brandWith(theme))).not.toThrow();
  });

  it("supports dark mode and emits CSS for both modes", () => {
    const brand = resolve(theme);
    expect(supportsDarkMode(brand)).toBe(true);
    const css = createThemeCss(brand);
    expect(css).toContain('[data-bk-mode="dark"]');
    expect(css).toContain("--bk-color-primary:");
  });

  it.each(MODES)("sets every token @brandkit/ui reads (%s)", (mode) => {
    const tokens = getThemeMode(resolve(theme), mode);
    expect(Object.keys(tokens.colors ?? {})).toEqual(expect.arrayContaining(STANDARD_COLORS));
    expect(Object.keys(tokens.font ?? {})).toEqual(
      expect.arrayContaining(["family", "headingFamily", "monoFamily"]),
    );
    expect(Object.keys(tokens.radius ?? {})).toEqual(expect.arrayContaining(["sm", "md", "lg"]));
    expect(Object.keys(tokens.space ?? {})).toEqual(
      expect.arrayContaining(["sm", "md", "lg", "xl"]),
    );
    expect(tokens.shadow?.card).toBeDefined();
  });

  it.each(MODES)("passes WCAG AA for text pairs and primary on background (%s)", (mode) => {
    const brand = resolve(theme);
    expect(getContrastWarnings(brand, mode)).toEqual([]);
    const colors = getThemeColors(brand, mode);
    expect(getContrastRatio(colors.primary ?? "", colors.background ?? "")).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it("is deeply frozen", () => {
    expect(Object.isFrozen(theme)).toBe(true);
    expect(Object.isFrozen(theme.modes.light.colors)).toBe(true);
    expect(Object.isFrozen(theme.modes.dark?.colors)).toBe(true);
  });
});

describe("withColors", () => {
  it("replaces colors per mode and keeps every other token", () => {
    const theme = withColors(modernTheme, {
      light: { primary: "#0e7490" },
      dark: { primary: "#67e8f9" },
    });
    expect(theme.modes.light.colors?.primary).toBe("#0e7490");
    expect(theme.modes.light.colors?.background).toBe(modernTheme.modes.light.colors?.background);
    expect(theme.modes.dark?.colors?.primary).toBe("#67e8f9");
    expect(theme.modes.light.radius).toBe(modernTheme.modes.light.radius);
    expect(theme.defaultMode).toBe("light");
    expect(Object.isFrozen(theme.modes.light.colors)).toBe(true);
    expect(modernTheme.modes.light.colors?.primary).toBe("#6d28d9");
  });

  it("leaves a mode alone when no colors are given for it", () => {
    const theme = withColors(corporateTheme, { light: { primary: "#1e40af" } });
    expect(theme.modes.dark).toBe(corporateTheme.modes.dark);
  });

  it("adds a dark mode only when the theme or the overrides have one", () => {
    const lightOnly: BrandTheme = { modes: { light: { colors: { primary: "#111111" } } } };
    expect(withColors(lightOnly, { light: { primary: "#222222" } }).modes.dark).toBeUndefined();
    expect(withColors(lightOnly, { dark: { primary: "#eeeeee" } }).modes.dark).toEqual({
      colors: { primary: "#eeeeee" },
    });
  });
});
