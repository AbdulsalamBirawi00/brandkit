import { describe, expect, it } from "vitest";

import { BrandKitError } from "./errors";
import { fixtureRegistry } from "./fixtures";
import { resolveBrand } from "./resolve";
import { getThemeMode, supportsDarkMode } from "./theme";
import { createThemeTokens, toKebabCase } from "./tokens";
import type { BrandTheme } from "./types";

const brand = (theme: BrandTheme, id = "test") => ({ id, theme });

describe("toKebabCase (D-31)", () => {
  it.each([
    ["primary", "primary"],
    ["onPrimary", "on-primary"],
    ["surfaceForeground", "surface-foreground"],
    ["shadowXl", "shadow-xl"],
    ["space2xl", "space2xl"],
    ["headingFamily", "heading-family"],
  ])("%s → %s", (key, expected) => {
    expect(toKebabCase(key)).toBe(expected);
  });
});

describe("createThemeTokens (P1-19)", () => {
  it("emits groups in order color, font, radius, space, shadow with keys sorted", () => {
    const tokens = createThemeTokens(
      brand({
        modes: {
          light: {
            shadow: { card: "0 1px 2px black" },
            space: { md: "1rem", lg: "2rem" },
            radius: { md: "8px" },
            font: { family: "Inter", headingFamily: "Clash" },
            colors: { surfaceForeground: "#111", background: "#fff", primary: "#0b5fff" },
          },
        },
      }),
      "light",
    );
    expect(Object.entries(tokens)).toEqual([
      ["--bk-color-background", "#fff"],
      ["--bk-color-on-primary", "#ffffff"],
      ["--bk-color-primary", "#0b5fff"],
      ["--bk-color-surface-foreground", "#111"],
      ["--bk-font-family", "Inter"],
      ["--bk-font-heading-family", "Clash"],
      ["--bk-radius-md", "8px"],
      ["--bk-space-lg", "2rem"],
      ["--bk-space-md", "1rem"],
      ["--bk-shadow-card", "0 1px 2px black"],
    ]);
  });

  it("merges dark over light, and falls back to light when there is no dark theme (G-02)", () => {
    const theme: BrandTheme = {
      modes: {
        light: { colors: { primary: "#0b5fff", background: "#fff" }, radius: { md: "8px" } },
        dark: { colors: { background: "#000" } },
      },
    };
    const dark = createThemeTokens(brand(theme), "dark");
    expect(dark["--bk-color-background"]).toBe("#000");
    expect(dark["--bk-color-primary"]).toBe("#0b5fff");
    expect(dark["--bk-radius-md"]).toBe("8px");

    const lightOnly = brand({ modes: { light: { colors: { primary: "#facc15" } } } });
    expect(createThemeTokens(lightOnly, "dark")).toEqual(createThemeTokens(lightOnly, "light"));
    expect(supportsDarkMode(lightOnly)).toBe(false);
    expect(supportsDarkMode(brand(theme))).toBe(true);
  });

  it("derives standard on-colors, keeps explicit ones, and skips unparseable bases (A-02)", () => {
    const tokens = createThemeTokens(
      brand({
        modes: {
          light: {
            colors: {
              primary: "#facc15",
              secondary: "#0f172a",
              onSecondary: "#e2e8f0",
              danger: "var(--red)",
              success: "#16a34a",
              warning: "gold",
              accent: "#000",
            },
          },
        },
      }),
      "light",
    );
    expect(tokens["--bk-color-on-primary"]).toBe("#000000");
    expect(tokens["--bk-color-on-secondary"]).toBe("#e2e8f0");
    expect(tokens["--bk-color-on-success"]).toBe("#000000"); // WCAG 2: 6.4:1 vs black, 3.3:1 vs white
    expect(tokens["--bk-color-on-danger"]).toBeUndefined();
    expect(tokens["--bk-color-on-warning"]).toBeUndefined();
    expect(tokens["--bk-color-on-accent"]).toBeUndefined();
  });

  it("is frozen, memoized per brand and mode, and deterministic", () => {
    const acme = resolveBrand(fixtureRegistry, "acme");
    const light = createThemeTokens(acme, "light");
    expect(Object.isFrozen(light)).toBe(true);
    expect(createThemeTokens(acme, "light")).toBe(light);
    expect(createThemeTokens(acme, "dark")).not.toBe(light);

    const shuffled = brand(
      {
        modes: {
          light: { space: { b: "2", a: "1" }, colors: { secondary: "#000", primary: "#fff" } },
        },
      },
      "x",
    );
    const ordered = brand(
      {
        modes: {
          light: { colors: { primary: "#fff", secondary: "#000" }, space: { a: "1", b: "2" } },
        },
      },
      "x",
    );
    expect(JSON.stringify(createThemeTokens(shuffled, "light"))).toBe(
      JSON.stringify(createThemeTokens(ordered, "light")),
    );
  });

  it("trims values and skips undefined ones", () => {
    const tokens = createThemeTokens(
      brand({ modes: { light: { colors: { primary: "  #fff  ", secondary: undefined } } } }),
      "light",
    );
    expect(tokens["--bk-color-primary"]).toBe("#fff");
    expect("--bk-color-secondary" in tokens).toBe(false);
  });

  it("refuses unsafe keys and values even if validation was skipped (G-06)", () => {
    const unsafeValue = brand({
      modes: { light: { colors: { primary: "red;}body{display:none" } } },
    });
    const unsafeKey = brand({ modes: { light: { space: { "md;x": "1rem" } } } });
    const tooLong = brand({ modes: { light: { shadow: { card: "x".repeat(129) } } } });
    for (const [input, code] of [
      [unsafeValue, "BK_E_UNSAFE_TOKEN"],
      [unsafeKey, "BK_E_INVALID_TOKEN_KEY"],
      [tooLong, "BK_E_UNSAFE_TOKEN"],
    ] as const) {
      expect(() => createThemeTokens(input, "light")).toThrow(BrandKitError);
      try {
        createThemeTokens(input, "light");
      } catch (error) {
        expect((error as BrandKitError).code).toBe(code);
      }
    }
  });
});

describe("getThemeMode", () => {
  it("returns a copy, never the brand's own objects", () => {
    const theme: BrandTheme = { modes: { light: { colors: { primary: "#fff" } } } };
    expect(getThemeMode({ theme }, "light")).not.toBe(theme.modes.light);
    expect(getThemeMode({ theme }, "light")).toEqual(theme.modes.light);
  });
});
