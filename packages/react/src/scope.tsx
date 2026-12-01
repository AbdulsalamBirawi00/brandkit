/**
 * Container scope (P2-06, P2-07; G-15, G-16). `<BrandScope>` renders exactly one element
 * carrying the brand attributes; the brand's container CSS lives in one `<style>` per brand in
 * `<head>`, shared by every scope of that brand and removed with the last one.
 */
import { createThemeCss } from "@brandkit/core";
import type { ResolvedBrand } from "@brandkit/core";
import { createElement, useMemo } from "react";
import type { HTMLAttributes, JSX, ReactNode } from "react";

import { useBrandContext, useModeContext } from "./context";
import { getScopeAttributes, useIsomorphicLayoutEffect } from "./root-scope";
import type { ScopeAttributes } from "./root-scope";

/** Attributes that put an element in a brand's container scope. */
export interface BrandScopeProps extends ScopeAttributes {
  "data-bk-scope": "";
}

/**
 * Attributes to spread on portal containers (dialogs, menus, toasts) rendered outside a
 * `<BrandScope>`, so they get the same brand and mode (G-15). Root scope needs none of this.
 */
export function useBrandScopeProps(): BrandScopeProps {
  const { brand } = useBrandContext("useBrandScopeProps");
  const { mode, resolvedMode } = useModeContext("useBrandScopeProps");
  useScopedCss(brand, undefined);
  const modeAttribute = mode === "system" ? "system" : resolvedMode;
  return useMemo(
    () => ({ "data-bk-scope": "", ...getScopeAttributes(brand, modeAttribute) }),
    [brand, modeAttribute],
  );
}

const USERS = "data-bk-users";

/** Adds the brand's container CSS to `<head>` while at least one scope of the brand is mounted. */
function useScopedCss(brand: ResolvedBrand, nonce: string | undefined): void {
  const css = useMemo(() => createThemeCss(brand, { scope: "container" }), [brand]);
  useIsomorphicLayoutEffect(() => {
    const selector = `style[data-bk-scope-css="${brand.id}"]`;
    let style = document.head.querySelector<HTMLStyleElement>(selector);
    if (style === null) {
      style = document.createElement("style");
      style.setAttribute("data-bk-scope-css", brand.id);
      if (nonce !== undefined) style.nonce = nonce;
      document.head.appendChild(style);
    }
    if (style.textContent !== css) style.textContent = css;
    style.setAttribute(USERS, String(Number(style.getAttribute(USERS) ?? "0") + 1));
    const owned = style;
    return () => {
      const users = Number(owned.getAttribute(USERS) ?? "1") - 1;
      if (users <= 0) owned.remove();
      else owned.setAttribute(USERS, String(users));
    };
  }, [brand.id, css, nonce]);
}

export interface BrandScopeComponentProps extends HTMLAttributes<HTMLElement> {
  /** Element to render. Default `"div"`. */
  as?: keyof JSX.IntrinsicElements;
  /** CSP nonce for the brand's `<style>` (A-04). */
  nonce?: string;
  children?: ReactNode;
}

/**
 * Applies the current brand and mode to one element and its subtree instead of `<html>`.
 * Under the `"system"` preference it carries `data-bk-mode="system"` and its CSS follows
 * `prefers-color-scheme`.
 * Use it under `<BrandProvider scope="none">`, e.g. to preview several brands on one page.
 */
export function BrandScope({ as = "div", nonce, children, ...rest }: BrandScopeComponentProps) {
  const { brand } = useBrandContext("BrandScope");
  const { mode, resolvedMode } = useModeContext("BrandScope");
  useScopedCss(brand, nonce);
  // Under "system" the CSS follows prefers-color-scheme, so the markup is the same on the
  // server and the client (D-76).
  const attributes = getScopeAttributes(brand, mode === "system" ? "system" : resolvedMode);
  return createElement(as, { ...rest, "data-bk-scope": "", ...attributes }, children);
}
