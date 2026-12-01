/**
 * Root scope (P2-05; G-16, A-01): one `<style data-bk>` in `<head>` holding both modes' CSS,
 * plus `data-bk-brand`, `data-bk-mode`, `dir` and `lang` on `<html>`. Nothing is rendered.
 * A style element the server already rendered is adopted and restored on unmount, never removed.
 */
import { createThemeCss } from "@brandkit/core";
import type { ColorModePreference, ResolvedBrand, ResolvedColorMode } from "@brandkit/core";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";

import { readSystemMode } from "./mode";

/** `useLayoutEffect` in the browser (runs before paint), `useEffect` on the server (no warning). */
export const useIsomorphicLayoutEffect =
  typeof document === "undefined" ? useEffect : useLayoutEffect;

/** Attributes written on the scope element (root or container). */
export interface ScopeAttributes {
  "data-bk-brand": string;
  /** `"system"` only on container scopes, whose CSS then follows `prefers-color-scheme`. */
  "data-bk-mode": ResolvedColorMode | "system";
  dir: "ltr" | "rtl";
  lang?: string;
}

export function getScopeAttributes(
  brand: ResolvedBrand,
  resolvedMode: ResolvedColorMode | "system",
): ScopeAttributes {
  const attributes: ScopeAttributes = {
    "data-bk-brand": brand.id,
    "data-bk-mode": resolvedMode,
    dir: brand.locale?.dir ?? "ltr",
  };
  if (brand.locale?.lang !== undefined) attributes.lang = brand.locale.lang;
  return attributes;
}

export function useRootScope(
  enabled: boolean,
  brand: ResolvedBrand,
  mode: ColorModePreference,
  resolvedMode: ResolvedColorMode,
  nonce: string | undefined,
): void {
  const css = useMemo(() => (enabled ? createThemeCss(brand) : ""), [enabled, brand]);
  const styleRef = useRef<HTMLStyleElement | null>(null);

  // The element lives as long as the provider; brand switches only change its text (G-03).
  useIsomorphicLayoutEffect(() => {
    if (!enabled) return;
    const adopted = document.head.querySelector<HTMLStyleElement>("style[data-bk]");
    const style = adopted ?? document.createElement("style");
    const originalText = style.textContent;
    if (adopted === null) {
      style.setAttribute("data-bk", "");
      if (nonce !== undefined) style.nonce = nonce;
      document.head.appendChild(style);
    }
    styleRef.current = style;
    return () => {
      styleRef.current = null;
      if (adopted === null) style.remove();
      else style.textContent = originalText;
    };
  }, [enabled, nonce]);

  useIsomorphicLayoutEffect(() => {
    const style = styleRef.current;
    if (style !== null && style.textContent !== css) style.textContent = css;
  }, [css, nonce]);

  const attributes = useMemo(() => getScopeAttributes(brand, resolvedMode), [brand, resolvedMode]);

  useIsomorphicLayoutEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    const previous = new Map<string, string | null>();
    // Under "system" the first client render uses the server's mode (hydration); the page
    // itself must show the real one, as the no-flash script already set it (D-76).
    const actual = {
      ...attributes,
      "data-bk-mode": mode === "system" ? readSystemMode() : attributes["data-bk-mode"],
    };
    for (const [name, value] of Object.entries(actual)) {
      previous.set(name, root.getAttribute(name));
      if (root.getAttribute(name) !== value) root.setAttribute(name, value);
    }
    return () => {
      for (const [name, value] of previous) {
        if (value === null) root.removeAttribute(name);
        else root.setAttribute(name, value);
      }
    };
  }, [enabled, attributes, mode]);
}
