import { createThemeCss, resolveBrand } from "@brandkit/core";
import { fixtureRegistry } from "@brandkit/core/fixtures";
import { act, render, renderHook, screen } from "@testing-library/react";
import { StrictMode } from "react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { BrandProvider } from "./BrandProvider";
import { useBrand } from "./hooks";
import type { UseBrandResult } from "./hooks";
import { BrandScope, useBrandScopeProps } from "./scope";

const scopeStyles = () => document.head.querySelectorAll("style[data-bk-scope-css]");

describe("BrandScope (P2-06)", () => {
  it("renders one element with the brand attributes and adds container CSS", () => {
    render(
      <BrandProvider
        registry={fixtureRegistry}
        defaultBrandId="orbit"
        scope="none"
        defaultMode="dark"
      >
        <BrandScope as="section" className="preview" data-testid="scope">
          <p>inside</p>
        </BrandScope>
      </BrandProvider>,
    );
    const element = screen.getByTestId("scope");
    expect(element.tagName).toBe("SECTION");
    expect(element.className).toBe("preview");
    expect(element.getAttribute("data-bk-scope")).toBe("");
    expect(element.getAttribute("data-bk-brand")).toBe("orbit");
    expect(element.getAttribute("data-bk-mode")).toBe("dark");
    expect(element.getAttribute("dir")).toBe("rtl");
    expect(element.getAttribute("lang")).toBe("ar-SA");
    expect(scopeStyles()).toHaveLength(1);
    expect(scopeStyles()[0]?.textContent).toBe(
      createThemeCss(resolveBrand(fixtureRegistry, "orbit"), { scope: "container" }),
    );
    expect(document.head.querySelector("style[data-bk]")).toBeNull();
    expect(document.documentElement.hasAttribute("data-bk-brand")).toBe(false);
  });

  it("defaults to a div and supports nested providers with different brands", () => {
    render(
      <BrandProvider registry={fixtureRegistry} scope="none">
        <BrandScope data-testid="outer">
          <BrandProvider registry={fixtureRegistry} defaultBrandId="nova" scope="none">
            <BrandScope data-testid="inner" nonce="n1" />
          </BrandProvider>
        </BrandScope>
      </BrandProvider>,
    );
    expect(screen.getByTestId("outer").tagName).toBe("DIV");
    expect(screen.getByTestId("inner").getAttribute("data-bk-brand")).toBe("nova");
    expect(scopeStyles()).toHaveLength(2);
    expect(
      (document.head.querySelector('style[data-bk-scope-css="nova"]') as HTMLStyleElement).nonce,
    ).toBe("n1");
  });

  it("shares one style per brand and removes it with the last scope", () => {
    function App({ count }: { count: number }) {
      return (
        <BrandProvider registry={fixtureRegistry} scope="none">
          {Array.from({ length: count }, (_, index) => (
            <BrandScope key={index} />
          ))}
        </BrandProvider>
      );
    }
    const { rerender, unmount } = render(<App count={3} />);
    expect(scopeStyles()).toHaveLength(1);
    expect(scopeStyles()[0]?.getAttribute("data-bk-users")).toBe("3");
    rerender(<App count={1} />);
    expect(scopeStyles()[0]?.getAttribute("data-bk-users")).toBe("1");
    unmount();
    expect(scopeStyles()).toHaveLength(0);
  });

  it("follows brand and mode switches", () => {
    let api: UseBrandResult | undefined;
    function Capture() {
      api = useBrand();
      return null;
    }
    render(
      <BrandProvider registry={fixtureRegistry} scope="none" defaultMode="light">
        <BrandScope data-testid="scope">
          <Capture />
        </BrandScope>
      </BrandProvider>,
    );
    act(() => api?.setBrand("nova"));
    act(() => api?.setMode("dark"));
    const element = screen.getByTestId("scope");
    expect(element.getAttribute("data-bk-brand")).toBe("nova");
    expect(element.getAttribute("data-bk-mode")).toBe("dark");
    expect(element.hasAttribute("lang")).toBe(true);
    expect(scopeStyles()).toHaveLength(1);
    expect(scopeStyles()[0]?.getAttribute("data-bk-scope-css")).toBe("nova");
  });

  it("is StrictMode-safe", () => {
    const { unmount } = render(
      <StrictMode>
        <BrandProvider registry={fixtureRegistry} scope="none">
          <BrandScope />
        </BrandProvider>
      </StrictMode>,
    );
    expect(scopeStyles()).toHaveLength(1);
    expect(scopeStyles()[0]?.getAttribute("data-bk-users")).toBe("1");
    unmount();
    expect(scopeStyles()).toHaveLength(0);
  });
});

describe("useBrandScopeProps (P2-07)", () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <BrandProvider
      registry={fixtureRegistry}
      defaultBrandId="orbit"
      scope="none"
      defaultMode="light"
    >
      {children}
    </BrandProvider>
  );

  it("returns the attributes for portal containers and keeps them stable", () => {
    const { result, rerender } = renderHook(() => useBrandScopeProps(), { wrapper });
    expect(result.current).toEqual({
      "data-bk-scope": "",
      "data-bk-brand": "orbit",
      "data-bk-mode": "light",
      dir: "rtl",
      lang: "ar-SA",
    });
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
    expect(scopeStyles()).toHaveLength(1);
  });

  it("styles a portal container outside the scope element", () => {
    function Dialog() {
      const props = useBrandScopeProps();
      return <div role="dialog" {...props} />;
    }
    render(<Dialog />, { wrapper });
    const dialog = screen.getByRole("dialog");
    expect(dialog.matches('[data-bk-scope][data-bk-brand="orbit"]')).toBe(true);
  });
});
