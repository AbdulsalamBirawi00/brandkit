/**
 * Brand CSS and the no-flash mode script (P1-20, P1-21; G-03, G-06, A-03).
 * Selectors and output format: docs/tokens.md.
 */
import { BrandKitError, BrandKitErrorCode } from "./errors";
import { isValidBrandId } from "./policy";
import { supportsDarkMode } from "./theme";
import { createThemeTokens } from "./tokens";
import type { ColorModePreference, ResolvedBrand, ResolvedColorMode } from "./types";

/** Cookie that stores the user's mode preference (A-03). */
export const MODE_COOKIE = "bk-mode";

export interface ThemeCssOptions {
  /**
   * Which modes to emit. `"all"` (default) writes light rules plus `[data-bk-mode="dark"]`
   * rules, so switching modes never re-injects CSS (G-03). A single mode writes only that mode.
   */
  modes?: ResolvedColorMode | "all";
  /** `"root"` (default) targets `<html>`; `"container"` targets `[data-bk-scope]` elements. */
  scope?: "root" | "container";
}

function block(
  selector: string,
  scheme: ResolvedColorMode,
  tokens: Readonly<Record<string, string>>,
): string {
  const lines = [`  color-scheme: ${scheme};`];
  for (const [name, value] of Object.entries(tokens)) lines.push(`  ${name}: ${value};`);
  return `${selector} {\n${lines.join("\n")}\n}\n`;
}

/**
 * Creates the CSS for one brand. Same input, byte-identical output.
 *
 * With `modes: "all"`, a brand without a dark theme gets no dark rule: under
 * `data-bk-mode="dark"` it keeps its light tokens and `color-scheme: light` (G-02). Container
 * scope also gets a `prefers-color-scheme: dark` rule for `data-bk-mode="system"` (D-76).
 *
 * Insert the result as text (a `<style>` element's text content), never by concatenating it
 * into HTML with other untrusted strings.
 *
 * @throws {BrandKitError} `BK_E_INVALID_BRAND_ID`, `BK_E_INVALID_TOKEN_KEY` or `BK_E_UNSAFE_TOKEN`.
 */
export function createThemeCss(
  brand: Pick<ResolvedBrand, "id" | "theme">,
  options: ThemeCssOptions = {},
): string {
  const { modes = "all", scope = "root" } = options;
  if (!isValidBrandId(brand.id)) {
    throw new BrandKitError(
      BrandKitErrorCode.InvalidBrandId,
      `Brand id "${brand.id}" is not a valid brand ID, so it cannot be used in a CSS selector.`,
    );
  }
  const base =
    scope === "root"
      ? `:root[data-bk-brand="${brand.id}"]`
      : `[data-bk-scope][data-bk-brand="${brand.id}"]`;

  if (modes !== "all") return block(base, modes, createThemeTokens(brand, modes));

  const light = block(base, "light", createThemeTokens(brand, "light"));
  if (!supportsDarkMode(brand)) return light;
  const darkTokens = createThemeTokens(brand, "dark");
  const dark = block(`${base}[data-bk-mode="dark"]`, "dark", darkTokens);
  if (scope === "root") return light + dark;
  // A scope that follows the system preference carries data-bk-mode="system"; CSS picks the
  // mode, so server and client render the same markup (D-76).
  const system = block(`  ${base}[data-bk-mode="system"]`, "dark", darkTokens).replace(
    /\n(?=.)/g,
    "\n  ",
  );
  return `${light}${dark}@media (prefers-color-scheme: dark) {\n${system}}\n`;
}

export interface ModeScriptOptions {
  /** Cookie holding `light`, `dark` or `system`. Default `"bk-mode"`. Letters, digits, `_` and `-` only. */
  cookieName?: string;
  /**
   * Preference used when the cookie is missing or invalid. When omitted, the script leaves the
   * server-rendered `data-bk-mode` attribute alone in that case.
   */
  defaultMode?: ColorModePreference;
}

const COOKIE_NAME = /^[A-Za-z0-9_-]{1,64}$/;
const PREFERENCES: readonly ColorModePreference[] = ["light", "dark", "system"];

/**
 * Returns a small inline script for `<head>` that sets `data-bk-mode` on `<html>` before first
 * paint (A-03): the cookie's `light`/`dark` wins; `system` follows `prefers-color-scheme`.
 * It never throws in the browser.
 *
 * @throws {BrandKitError} `BK_E_INVALID_VALUE` for an unsafe cookie name or unknown default mode.
 */
export function getModeScript(options: ModeScriptOptions = {}): string {
  const { cookieName = MODE_COOKIE, defaultMode } = options;
  if (!COOKIE_NAME.test(cookieName)) {
    throw new BrandKitError(
      BrandKitErrorCode.InvalidValue,
      `Mode cookie name "${cookieName}" may only contain letters, digits, "_" and "-".`,
    );
  }
  if (defaultMode !== undefined && !PREFERENCES.includes(defaultMode)) {
    throw new BrandKitError(
      BrandKitErrorCode.InvalidValue,
      `defaultMode must be "light", "dark" or "system".`,
    );
  }
  return (
    "(function(){try{" +
    "var d=document.documentElement;" +
    `var c=document.cookie.match(/(?:^|;\\s*)${cookieName}=([^;]*)/);` +
    `var p=c?decodeURIComponent(c[1]):null;` +
    `if(p!=="light"&&p!=="dark"&&p!=="system")p=${JSON.stringify(defaultMode ?? null)};` +
    `if(p==="system")p=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";` +
    `if(p==="light"||p==="dark")d.setAttribute("data-bk-mode",p);` +
    "}catch(e){}})();"
  );
}
