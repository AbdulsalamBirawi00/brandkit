/**
 * Server components for the document head (P4-05; G-03, A-03, A-04). They render plain
 * elements with no hooks, so they also work in client trees and in `renderToString`.
 */
import { createThemeCss, getModeScript } from "@brandkit/core";
import type { ColorModePreference, ResolvedBrand } from "@brandkit/core";

export interface BrandStylesProps {
  brand: Pick<ResolvedBrand, "id" | "theme">;
  /** CSP nonce (A-04). */
  nonce?: string;
}

/**
 * `<style data-bk>` with the brand's light and dark CSS (G-03). `BrandProvider` adopts this
 * element on the client instead of adding a second one. Token values are checked for `<`, `{`,
 * `}` and other CSS breakouts (G-06), so the text cannot close the element.
 */
export function BrandStyles({ brand, nonce }: BrandStylesProps) {
  return (
    <style data-bk="" nonce={nonce} dangerouslySetInnerHTML={{ __html: createThemeCss(brand) }} />
  );
}

export interface BrandModeScriptProps {
  /** CSP nonce (A-04). */
  nonce?: string;
  /** Cookie that stores the mode. Default `"bk-mode"`. */
  cookieName?: string;
  /** Used when the cookie is missing; when omitted the server-rendered `data-bk-mode` stays. */
  defaultMode?: ColorModePreference;
}

/** Inline script that sets `data-bk-mode` before first paint from the mode cookie (A-03). */
export function BrandModeScript({ nonce, cookieName, defaultMode }: BrandModeScriptProps) {
  const script = getModeScript({
    ...(cookieName === undefined ? {} : { cookieName }),
    ...(defaultMode === undefined ? {} : { defaultMode }),
  });
  return <script nonce={nonce} dangerouslySetInnerHTML={{ __html: script }} />;
}
