/**
 * Contrast checks for brand palettes (P1-30, A-02). Advisory only: low contrast is a
 * development warning, never a validation error.
 */
import { getContrastRatio } from "./color";
import { getThemeColors } from "./theme";
import type { ResolvedBrand, ResolvedColorMode } from "./types";
import { warn } from "./warn";

/** WCAG 2 AA minimum for normal text. */
export const MIN_TEXT_CONTRAST = 4.5;

/** Text color → background color pairs that should stay readable. */
const PAIRS = [
  ["foreground", "background"],
  ["surfaceForeground", "surface"],
  ["mutedForeground", "muted"],
  ["onPrimary", "primary"],
  ["onSecondary", "secondary"],
  ["onDanger", "danger"],
  ["onSuccess", "success"],
  ["onWarning", "warning"],
] as const;

export interface ContrastWarning {
  mode: ResolvedColorMode;
  /** Config key of the text color, e.g. `"onPrimary"`. */
  foreground: string;
  /** Config key of the background color, e.g. `"primary"`. */
  background: string;
  /** WCAG 2 contrast ratio, rounded to two decimals. */
  ratio: number;
}

/**
 * Lists color pairs below 4.5:1 for one mode (including derived `on*` colors). Pairs where a
 * color is missing, unparseable or translucent are skipped.
 */
export function getContrastWarnings(
  brand: Pick<ResolvedBrand, "theme">,
  mode: ResolvedColorMode,
): ContrastWarning[] {
  const colors = getThemeColors(brand, mode);
  const warnings: ContrastWarning[] = [];
  for (const [foreground, background] of PAIRS) {
    const fg = colors[foreground];
    const bg = colors[background];
    if (fg === undefined || bg === undefined) continue;
    const ratio = getContrastRatio(fg, bg);
    if (ratio !== null && ratio < MIN_TEXT_CONTRAST) {
      warnings.push({ mode, foreground, background, ratio: Math.round(ratio * 100) / 100 });
    }
  }
  return warnings;
}

/** Development warning listing low-contrast pairs. Called once per brand and mode by `createThemeTokens`. */
export function warnLowContrast(
  brand: Pick<ResolvedBrand, "id" | "theme">,
  mode: ResolvedColorMode,
): void {
  const warnings = getContrastWarnings(brand, mode);
  if (warnings.length === 0) return;
  const pairs = warnings
    .map((w) => `${w.foreground} on ${w.background} is ${w.ratio}:1`)
    .join("; ");
  warn(`Brand "${brand.id}" (${mode}): low text contrast, below ${MIN_TEXT_CONTRAST}:1: ${pairs}.`);
}
