/**
 * Small color parser for contrast checks and derived `on-*` colors (P1-29, A-02).
 *
 * Parses hex, `rgb()/rgba()`, `hsl()/hsla()` and `oklch()` into sRGB (G-04). Anything else
 * (named colors, `var()`, `color-mix()`, other spaces) returns `null`: such values still pass
 * validation, they just get no derived colors or contrast warnings.
 */

/** sRGB color with channels and alpha in 0…1. */
export interface Rgba {
  r: number;
  g: number;
  b: number;
  alpha: number;
}

const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNCTION = /^(rgba?|hsla?|oklch)\(\s*([^)]*)\)$/i;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

function parseHex(digits: string): Rgba {
  const full = digits.length <= 4 ? [...digits].map((d) => d + d).join("") : digits;
  const channel = (index: number): number => parseInt(full.slice(index, index + 2), 16) / 255;
  return { r: channel(0), g: channel(2), b: channel(4), alpha: full.length === 8 ? channel(6) : 1 };
}

/** Splits `a b c / d` or `a, b, c, d` into components and an optional alpha. */
function splitArgs(args: string): { parts: string[]; alpha?: string } | null {
  const trimmed = args.trim();
  if (trimmed.includes(",")) {
    const parts = trimmed.split(",").map((part) => part.trim());
    if (parts.length === 4) return { parts: parts.slice(0, 3), alpha: parts[3] };
    return parts.length === 3 ? { parts } : null;
  }
  const [main = "", alpha, ...extra] = trimmed.split("/").map((part) => part.trim());
  if (extra.length > 0) return null;
  const parts = main.split(/\s+/).filter(Boolean);
  if (parts.length !== 3) return null;
  return alpha === undefined ? { parts } : { parts, alpha };
}

/** Parses a number with an optional `%`; `percentScale` is the value that 100% maps to. */
function parseNumber(text: string, percentScale: number): number | null {
  const isPercent = text.endsWith("%");
  const raw = isPercent ? text.slice(0, -1) : text;
  if (!NUMBER.test(raw)) return null;
  const value = Number(raw);
  return isPercent ? (value / 100) * percentScale : value;
}

function parseAngle(text: string): number | null {
  const match = /^(.*?)(deg|turn|rad|grad)?$/i.exec(text);
  const raw = match?.[1] ?? "";
  if (!NUMBER.test(raw)) return null;
  const value = Number(raw);
  switch (match?.[2]?.toLowerCase()) {
    case "turn":
      return value * 360;
    case "rad":
      return (value * 180) / Math.PI;
    case "grad":
      return value * 0.9;
    default:
      return value;
  }
}

function parseAlpha(text: string | undefined): number | null {
  if (text === undefined) return 1;
  const value = parseNumber(text, 1);
  return value === null ? null : clamp01(value);
}

function hslToRgb(hue: number, saturation: number, lightness: number): [number, number, number] {
  const h = (((hue % 360) + 360) % 360) / 30;
  const a = saturation * Math.min(lightness, 1 - lightness);
  const f = (n: number): number => {
    const k = (n + h) % 12;
    return lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

const encodeSrgb = (linear: number): number =>
  linear <= 0.0031308 ? 12.92 * linear : 1.055 * Math.pow(linear, 1 / 2.4) - 0.055;

function oklchToRgb(lightness: number, chroma: number, hue: number): [number, number, number] {
  const radians = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(radians);
  const b = chroma * Math.sin(radians);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    encodeSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    encodeSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    encodeSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

function parseFunction(name: string, args: string): Rgba | null {
  const split = splitArgs(args);
  if (split === null) return null;
  const [first = "", second = "", third = ""] = split.parts;
  const alpha = parseAlpha(split.alpha);
  if (alpha === null) return null;

  let rgb: [number, number, number];
  if (name.startsWith("rgb")) {
    const channels = [first, second, third].map((part) => parseNumber(part, 255));
    if (channels.some((channel) => channel === null)) return null;
    rgb = (channels as number[]).map((channel) => channel / 255) as [number, number, number];
  } else if (name.startsWith("hsl")) {
    const hue = parseAngle(first);
    const saturation = parseNumber(second, 1);
    const lightness = parseNumber(third, 1);
    if (hue === null || saturation === null || lightness === null) return null;
    rgb = hslToRgb(hue, clamp01(saturation), clamp01(lightness));
  } else {
    const lightness = parseNumber(first, 1);
    const chroma = parseNumber(second, 0.4);
    const hue = parseAngle(third);
    if (lightness === null || chroma === null || hue === null) return null;
    rgb = oklchToRgb(clamp01(lightness), Math.max(0, chroma), hue);
  }
  return { r: clamp01(rgb[0]), g: clamp01(rgb[1]), b: clamp01(rgb[2]), alpha };
}

/** Parses hex, rgb(a), hsl(a) and oklch colors. Returns `null` for anything else. */
export function parseColor(value: string): Rgba | null {
  const text = value.trim();
  const hex = HEX.exec(text);
  if (hex) return parseHex(hex[1] ?? "");
  const call = FUNCTION.exec(text);
  if (!call) return null;
  return parseFunction((call[1] ?? "").toLowerCase(), call[2] ?? "");
}

const linearize = (channel: number): number =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

/** WCAG 2 relative luminance of an opaque sRGB color. */
export function relativeLuminance({ r, g, b }: Rgba): number {
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function contrast(a: Rgba, b: Rgba): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (light + 0.05) / (dark + 0.05);
}

/**
 * WCAG 2 contrast ratio between two colors, from 1 to 21. Returns `null` when either color
 * cannot be parsed or is not fully opaque.
 */
export function getContrastRatio(a: string, b: string): number | null {
  const first = parseColor(a);
  const second = parseColor(b);
  if (first === null || second === null || first.alpha < 1 || second.alpha < 1) return null;
  return contrast(first, second);
}

const BLACK: Rgba = { r: 0, g: 0, b: 0, alpha: 1 };
const WHITE: Rgba = { r: 1, g: 1, b: 1, alpha: 1 };

/**
 * Picks black or white text for a background color, whichever has more contrast (A-02).
 * Returns `null` when the color cannot be parsed or is not fully opaque.
 */
export function deriveOnColor(background: string): "#000000" | "#ffffff" | null {
  const color = parseColor(background);
  if (color === null || color.alpha < 1) return null;
  return contrast(color, BLACK) > contrast(color, WHITE) ? "#000000" : "#ffffff";
}
