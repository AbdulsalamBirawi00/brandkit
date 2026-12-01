import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { createThemeTokens, resolveBrand } from "@brandkit/core";
import type { BrandTheme } from "@brandkit/core";
import { describe, expect, it } from "vitest";

import { corporateTheme, minimalTheme, modernTheme } from "./index";

const css = readFileSync(
  resolve(dirname(expect.getState().testPath ?? ""), "tailwind.css"),
  "utf8",
).replace(/\/\*[\s\S]*?\*\//g, "");

const themeBlock = /@theme inline\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
/** Tailwind theme variable → the --bk-* variables it reads, in order. */
const mapping = new Map(
  [...themeBlock.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((match) => [
    match[1] ?? "",
    [...(match[2] ?? "").matchAll(/var\((--[\w-]+)/g)].map((inner) => inner[1] ?? ""),
  ]),
);

const tokensOf = (theme: BrandTheme, mode: "light" | "dark") =>
  createThemeTokens(
    resolveBrand(
      { defaultBrand: "t", brands: { t: { id: "t", company: { name: "T" }, theme } } },
      "t",
    ),
    mode,
  );

describe("tailwind.css", () => {
  it("maps colors, fonts, radii and the card shadow in one @theme inline block", () => {
    expect(css.match(/@theme inline/g)).toHaveLength(1);
    expect([...mapping.keys()]).toEqual(
      expect.arrayContaining([
        "--color-primary",
        "--color-on-primary",
        "--color-surface-foreground",
        "--color-muted-foreground",
        "--font-sans",
        "--font-heading",
        "--font-mono",
        "--radius-md",
        "--shadow-card",
      ]),
    );
  });

  it("reads each brand token under the name it maps to (--color-x → --bk-color-x)", () => {
    for (const [name, reads] of mapping) {
      const [group, ...rest] = name.slice(2).split("-");
      const key = rest.join("-");
      const expected =
        group === "font"
          ? ({ sans: "--bk-font-family", heading: "--bk-font-heading-family" }[key] ??
            `--bk-font-${key}-family`)
          : `--bk-${group}-${key}`;
      expect(reads[0]).toBe(expected);
    }
  });

  it.each([
    ["corporate", corporateTheme],
    ["modern", modernTheme],
    ["minimal", minimalTheme],
  ])("finds every token it reads first in the %s preset, in both modes", (_name, theme) => {
    for (const mode of ["light", "dark"] as const) {
      const tokens = tokensOf(theme, mode);
      for (const [name, reads] of mapping) {
        expect(tokens, `${name} in ${mode}`).toHaveProperty([reads[0] ?? ""]);
      }
    }
  });

  it("makes dark: follow the brand's mode attribute", () => {
    expect(css).toContain(
      '@custom-variant dark (&:where([data-bk-mode="dark"], [data-bk-mode="dark"] *));',
    );
  });
});
