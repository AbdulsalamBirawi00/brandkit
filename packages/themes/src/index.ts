/**
 * Ready-made themes (P5-01, plan §9.5). Each is a plain, frozen `BrandTheme` with light and dark
 * modes that set every standard color token (docs/tokens.md) plus `font`, `radius` (`sm md lg`),
 * `space` (`sm md lg xl`) and `shadow.card`, the keys `@brandkit/ui` reads.
 *
 * Use one as a brand's theme, or spread it and override a few tokens:
 *
 * ```ts
 * defineBrand({ id: "acme", company: { name: "Acme" }, theme: corporateTheme });
 * defineBrand({
 *   id: "nova",
 *   company: { name: "Nova" },
 *   theme: withColors(modernTheme, { light: { primary: "#0e7490" } }),
 * });
 * ```
 *
 * Every text/background pair passes WCAG AA (4.5:1) in both modes, and so does `primary` on
 * `background` (links and ghost buttons). Fonts are system stacks: nothing is downloaded.
 */
import type { BrandColors, BrandTheme, BrandThemeMode } from "@brandkit/core";

function freeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

const SPACE = { sm: "0.5rem", md: "1rem", lg: "1.5rem", xl: "2rem" };
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

/** Navy and blue, small radii, quiet shadows: banking, insurance, B2B dashboards. */
export const corporateTheme: BrandTheme = freeze({
  defaultMode: "light",
  modes: {
    light: {
      colors: {
        primary: "#1d4ed8",
        secondary: "#334155",
        background: "#ffffff",
        foreground: "#0f172a",
        surface: "#f8fafc",
        surfaceForeground: "#0f172a",
        border: "#cbd5e1",
        muted: "#f1f5f9",
        mutedForeground: "#475569",
        danger: "#b91c1c",
        success: "#15803d",
        warning: "#b45309",
      },
      font: {
        family: "'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
        headingFamily: "'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
        monoFamily: MONO,
      },
      radius: { sm: "2px", md: "4px", lg: "6px" },
      space: SPACE,
      shadow: { card: "0 1px 2px rgb(15 23 42 / 0.08), 0 1px 3px rgb(15 23 42 / 0.1)" },
    },
    dark: {
      colors: {
        primary: "#93c5fd",
        secondary: "#cbd5e1",
        background: "#0b1220",
        foreground: "#e2e8f0",
        surface: "#111a2e",
        surfaceForeground: "#e2e8f0",
        border: "#334155",
        muted: "#1e293b",
        mutedForeground: "#94a3b8",
        danger: "#f87171",
        success: "#4ade80",
        warning: "#fbbf24",
      },
      shadow: { card: "0 1px 3px rgb(0 0 0 / 0.5)" },
    },
  },
});

/** Violet and teal, generous radii, soft shadows: consumer apps, fintech, SaaS. */
export const modernTheme: BrandTheme = freeze({
  defaultMode: "light",
  modes: {
    light: {
      colors: {
        primary: "#6d28d9",
        secondary: "#0f766e",
        background: "#fafafa",
        foreground: "#18181b",
        surface: "#ffffff",
        surfaceForeground: "#18181b",
        border: "#e4e4e7",
        muted: "#f4f4f5",
        mutedForeground: "#52525b",
        danger: "#dc2626",
        success: "#15803d",
        warning: "#b45309",
      },
      font: {
        family: "Inter, ui-sans-serif, system-ui, sans-serif",
        headingFamily: "'Plus Jakarta Sans', Inter, ui-sans-serif, system-ui, sans-serif",
        monoFamily: MONO,
      },
      radius: { sm: "6px", md: "12px", lg: "20px" },
      space: SPACE,
      shadow: { card: "0 4px 24px rgb(24 24 27 / 0.08)" },
    },
    dark: {
      colors: {
        primary: "#a78bfa",
        secondary: "#5eead4",
        background: "#09090b",
        foreground: "#fafafa",
        surface: "#18181b",
        surfaceForeground: "#fafafa",
        border: "#3f3f46",
        muted: "#27272a",
        mutedForeground: "#a1a1aa",
        danger: "#f87171",
        success: "#4ade80",
        warning: "#fbbf24",
      },
      shadow: { card: "0 4px 24px rgb(0 0 0 / 0.5)" },
    },
  },
});

/** Black and white, square corners, no shadows: editorial sites, portfolios, tools. */
export const minimalTheme: BrandTheme = freeze({
  defaultMode: "light",
  modes: {
    light: {
      colors: {
        primary: "#18181b",
        secondary: "#52525b",
        background: "#ffffff",
        foreground: "#18181b",
        surface: "#ffffff",
        surfaceForeground: "#18181b",
        border: "#d4d4d8",
        muted: "#f4f4f5",
        mutedForeground: "#52525b",
        danger: "#b91c1c",
        success: "#166534",
        warning: "#92400e",
      },
      font: {
        family: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
        headingFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
        monoFamily: MONO,
      },
      radius: { sm: "0", md: "2px", lg: "4px" },
      space: SPACE,
      shadow: { card: "none" },
    },
    dark: {
      colors: {
        primary: "#fafafa",
        secondary: "#d4d4d8",
        background: "#0a0a0a",
        foreground: "#fafafa",
        surface: "#0a0a0a",
        surfaceForeground: "#fafafa",
        border: "#3f3f46",
        muted: "#18181b",
        mutedForeground: "#a1a1aa",
        danger: "#fca5a5",
        success: "#86efac",
        warning: "#fcd34d",
      },
    },
  },
});

/** Color overrides per mode for {@link withColors}. */
export interface ThemeColorOverrides {
  light?: BrandColors;
  dark?: BrandColors;
}

function withModeColors(mode: BrandThemeMode, colors: BrandColors | undefined): BrandThemeMode {
  return colors === undefined ? mode : { ...mode, colors: { ...mode.colors, ...colors } };
}

/**
 * A copy of `theme` with some colors replaced, e.g. a preset in the brand's own primary color.
 * Other tokens are shared with the preset. Check contrast for colors you change: BrandKit warns
 * in development when a text/background pair drops below 4.5:1.
 */
export function withColors(theme: BrandTheme, colors: ThemeColorOverrides): BrandTheme {
  const { light, dark } = theme.modes;
  const modes: BrandTheme["modes"] = { light: withModeColors(light, colors.light) };
  if (dark !== undefined || colors.dark !== undefined) {
    modes.dark = withModeColors(dark ?? {}, colors.dark);
  }
  return freeze({ ...theme, modes });
}
