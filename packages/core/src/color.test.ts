import { describe, expect, it } from "vitest";

import { deriveOnColor, getContrastRatio, parseColor, relativeLuminance } from "./color";

const rgb255 = (value: string) => {
  const color = parseColor(value);
  if (color === null) return null;
  return [color.r, color.g, color.b]
    .map((channel) => Math.round(channel * 255))
    .concat(Number(color.alpha.toFixed(3)));
};

describe("parseColor (P1-29)", () => {
  it.each([
    ["#fff", [255, 255, 255, 1]],
    ["#0b5fff", [11, 95, 255, 1]],
    ["#0B5FFF", [11, 95, 255, 1]],
    ["#f008", [255, 0, 0, 0.533]],
    ["#0b5fff80", [11, 95, 255, 0.502]],
    ["rgb(11 95 255)", [11, 95, 255, 1]],
    ["rgb(11, 95, 255)", [11, 95, 255, 1]],
    ["rgba(11, 95, 255, 0.5)", [11, 95, 255, 0.5]],
    ["rgb(11 95 255 / 50%)", [11, 95, 255, 0.5]],
    ["rgb(100% 0% 50%)", [255, 0, 128, 1]],
    ["rgb(300 -20 0)", [255, 0, 0, 1]],
    ["hsl(0 100% 50%)", [255, 0, 0, 1]],
    ["hsl(120deg 100% 25%)", [0, 128, 0, 1]],
    ["hsla(240, 100%, 50%, .25)", [0, 0, 255, 0.25]],
    ["hsl(0.5turn 100% 50%)", [0, 255, 255, 1]],
    ["hsl(-120 100% 50%)", [0, 0, 255, 1]],
    ["hsl(3.14159rad 100% 50%)", [0, 255, 255, 1]],
    ["hsl(200grad 100% 50%)", [0, 255, 255, 1]],
    ["oklch(1 0 0)", [255, 255, 255, 1]],
    ["oklch(0% 0 0)", [0, 0, 0, 1]],
    ["oklch(0.6279 0.2577 29.23)", [255, 0, 0, 1]],
    ["oklch(62.79% 64.4% 29.23deg / 0.5)", [255, 0, 0, 0.5]],
    ["  #000  ", [0, 0, 0, 1]],
  ])("%s", (value, expected) => {
    expect(rgb255(value)).toEqual(expected);
  });

  it.each([
    "",
    "red",
    "transparent",
    "var(--x)",
    "color-mix(in oklab, red, blue)",
    "lab(50% 20 30)",
    "#ggg",
    "rgb(1 2)",
    "rgb(1, 2)",
    "rgb(1 2 3 4)",
    "rgb(1 2 3 / 0.5 / 1)",
    "rgb(a b c)",
    "rgb(1 2 3 / x)",
    "hsl(x 100% 50%)",
    "hsl(0 x 50%)",
    "hsl(0deg 100% x)",
    "oklch(x 0 0)",
    "oklch(0.5 0.1 xdeg)",
  ])("returns null for %j", (value) => {
    expect(parseColor(value)).toBeNull();
  });
});

describe("contrast (WCAG 2)", () => {
  it("matches reference values", () => {
    expect(getContrastRatio("#000", "#fff")).toBe(21);
    expect(getContrastRatio("#fff", "#000")).toBe(21);
    expect(getContrastRatio("#777", "#fff")).toBeCloseTo(4.48, 2);
    expect(getContrastRatio("#0b5fff", "#fff")).toBeCloseTo(5.13, 2);
    expect(getContrastRatio("#abc", "#abc")).toBe(1);
    expect(relativeLuminance({ r: 1, g: 0, b: 0, alpha: 1 })).toBeCloseTo(0.2126, 4);
  });

  it("returns null when a color cannot be parsed or is translucent", () => {
    expect(getContrastRatio("red", "#fff")).toBeNull();
    expect(getContrastRatio("#fff", "var(--x)")).toBeNull();
    expect(getContrastRatio("#0008", "#fff")).toBeNull();
    expect(getContrastRatio("#fff", "rgb(0 0 0 / 0.5)")).toBeNull();
  });
});

describe("deriveOnColor (A-02)", () => {
  it.each([
    ["#0b5fff", "#ffffff"],
    ["#0f172a", "#ffffff"],
    ["#facc15", "#000000"],
    ["#ffffff", "#000000"],
    ["oklch(0.55 0.22 295)", "#ffffff"],
    ["hsl(48 96% 53%)", "#000000"],
  ])("%s → %s", (background, expected) => {
    expect(deriveOnColor(background)).toBe(expected);
  });

  it("returns null for colors it cannot parse or that are translucent", () => {
    expect(deriveOnColor("gold")).toBeNull();
    expect(deriveOnColor("var(--brand)")).toBeNull();
    expect(deriveOnColor("#0b5fff80")).toBeNull();
  });
});
