import { createThemeCss, resolveBrand } from "@brandkit/core";
import { fixtureRegistry } from "@brandkit/core/fixtures";
import { act, render } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BrandProvider } from "./BrandProvider";
import { useBrand } from "./hooks";
import type { UseBrandResult } from "./hooks";

const root = () => document.documentElement;
const styles = () => document.head.querySelectorAll("style[data-bk]");

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("root scope (P2-05)", () => {
  it("injects one style with both modes and sets attributes on <html>", () => {
    render(<BrandProvider registry={fixtureRegistry} defaultMode="dark" />);
    expect(styles()).toHaveLength(1);
    expect(styles()[0]?.textContent).toBe(createThemeCss(resolveBrand(fixtureRegistry, "acme")));
    expect(root().getAttribute("data-bk-brand")).toBe("acme");
    expect(root().getAttribute("data-bk-mode")).toBe("dark");
    expect(root().getAttribute("dir")).toBe("ltr");
    expect(root().getAttribute("lang")).toBe("en");
  });

  it("defaults dir to ltr and leaves lang alone without a locale", () => {
    root().setAttribute("lang", "fr");
    const brand = { ...resolveBrand(fixtureRegistry, "acme"), locale: undefined };
    render(<BrandProvider initialBrand={brand} />);
    expect(root().getAttribute("dir")).toBe("ltr");
    expect(root().getAttribute("lang")).toBe("fr");
  });

  it("sets dir and lang for an RTL brand (A-01)", () => {
    render(<BrandProvider registry={fixtureRegistry} defaultBrandId="orbit" />);
    expect(root().getAttribute("dir")).toBe("rtl");
    expect(root().getAttribute("lang")).toBe("ar-SA");
  });

  it("reuses the same style element when switching brand or mode", () => {
    let api: UseBrandResult | undefined;
    function Capture() {
      api = useBrand();
      return null;
    }
    render(
      <BrandProvider registry={fixtureRegistry}>
        <Capture />
      </BrandProvider>,
    );
    const style = styles()[0];
    act(() => api?.setBrand("orbit"));
    expect(styles()).toHaveLength(1);
    expect(styles()[0]).toBe(style);
    expect(style?.textContent).toBe(createThemeCss(resolveBrand(fixtureRegistry, "orbit")));
    expect(root().getAttribute("dir")).toBe("rtl");
    const css = style?.textContent;
    act(() => api?.setMode("dark"));
    expect(style?.textContent).toBe(css);
    expect(root().getAttribute("data-bk-mode")).toBe("dark");
    act(() => api?.setBrand("acme"));
    expect(root().getAttribute("dir")).toBe("ltr");
    expect(root().getAttribute("lang")).toBe("en");
  });

  it("restores <html> and removes its style on unmount", () => {
    root().setAttribute("lang", "en");
    root().setAttribute("dir", "ltr");
    const { unmount } = render(<BrandProvider registry={fixtureRegistry} defaultBrandId="orbit" />);
    expect(root().getAttribute("lang")).toBe("ar-SA");
    unmount();
    expect(styles()).toHaveLength(0);
    expect(root().getAttribute("lang")).toBe("en");
    expect(root().getAttribute("dir")).toBe("ltr");
    expect(root().hasAttribute("data-bk-brand")).toBe(false);
    expect(root().hasAttribute("data-bk-mode")).toBe(false);
  });

  it("adopts a server-rendered style and restores it on unmount", () => {
    const server = document.createElement("style");
    server.setAttribute("data-bk", "");
    server.textContent = "/* server */";
    document.head.appendChild(server);
    const { unmount } = render(<BrandProvider registry={fixtureRegistry} />);
    expect(styles()).toHaveLength(1);
    expect(styles()[0]).toBe(server);
    expect(server.textContent).toBe(createThemeCss(resolveBrand(fixtureRegistry, "acme")));
    unmount();
    expect(server.isConnected).toBe(true);
    expect(server.textContent).toBe("/* server */");
  });

  it("puts the nonce on the style (A-04)", () => {
    render(<BrandProvider registry={fixtureRegistry} nonce="abc123" />);
    expect((styles()[0] as HTMLStyleElement).nonce).toBe("abc123");
  });

  it('writes nothing with scope="none" (G-16)', () => {
    render(<BrandProvider registry={fixtureRegistry} scope="none" />);
    expect(styles()).toHaveLength(0);
    expect(root().getAttributeNames()).toEqual([]);
  });
});

describe("StrictMode (P2-11)", () => {
  it("keeps exactly one style and cleans up fully", () => {
    let api: UseBrandResult | undefined;
    function Capture() {
      api = useBrand();
      return null;
    }
    const { unmount } = render(
      <StrictMode>
        <BrandProvider registry={fixtureRegistry}>
          <Capture />
        </BrandProvider>
      </StrictMode>,
    );
    expect(styles()).toHaveLength(1);
    expect(root().getAttribute("data-bk-brand")).toBe("acme");
    act(() => api?.setBrand("nova"));
    expect(styles()).toHaveLength(1);
    expect(root().getAttribute("data-bk-brand")).toBe("nova");
    unmount();
    expect(styles()).toHaveLength(0);
    expect(root().getAttributeNames()).toEqual([]);
  });
});
