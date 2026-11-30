import { createThemeCss, getModeScript, resolveBrand } from "@brandkit/core";
import { fixtureRegistry } from "@brandkit/core/fixtures";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BrandModeScript, BrandStyles } from "./components";

const acme = resolveBrand(fixtureRegistry, "acme");

describe("BrandStyles", () => {
  it("renders style[data-bk] with both modes' CSS", () => {
    const html = renderToStaticMarkup(<BrandStyles brand={acme} />);
    expect(html).toBe(`<style data-bk="">${createThemeCss(acme)}</style>`);
    expect(html).toContain('[data-bk-mode="dark"]');
  });

  it("adds the CSP nonce", () => {
    expect(renderToStaticMarkup(<BrandStyles brand={acme} nonce="abc" />)).toMatch(
      /^<style data-bk="" nonce="abc">/,
    );
  });
});

describe("BrandModeScript", () => {
  it("renders the mode script", () => {
    expect(renderToStaticMarkup(<BrandModeScript />)).toBe(`<script>${getModeScript()}</script>`);
  });

  it("passes nonce, cookie name and default mode", () => {
    const html = renderToStaticMarkup(
      <BrandModeScript nonce="n1" cookieName="theme" defaultMode="dark" />,
    );
    expect(html).toBe(
      `<script nonce="n1">${getModeScript({ cookieName: "theme", defaultMode: "dark" })}</script>`,
    );
  });
});
