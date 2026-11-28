import { resolveBrand } from "@brandkit/core";
import { fixtureRegistry } from "@brandkit/core/fixtures";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { BrandProvider } from "./BrandProvider";
import { useBrandHead } from "./head";
import { useBrand } from "./hooks";

const favicon = () => document.head.querySelector<HTMLLinkElement>('link[rel="icon"]');
const themeColor = () => document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]');

const wrapper = ({ children }: { children: ReactNode }) => (
  <BrandProvider registry={fixtureRegistry} persistMode={false} scope="none">
    {children}
  </BrandProvider>
);

describe("useBrandHead (P3-09, A-13)", () => {
  it("sets title, favicon and theme-color, follows brand switches, and restores on unmount", () => {
    document.title = "Before";
    const { result, unmount } = renderHook(
      () => ({ head: useBrandHead("Payments"), brand: useBrand() }),
      { wrapper },
    );
    expect(result.current.head).toEqual({
      title: "Payments · Acme Finance",
      favicon: "/brands/acme/favicon.png",
      themeColor: "#0b5fff",
    });
    expect(document.title).toBe("Payments · Acme Finance");
    expect(favicon()?.getAttribute("href")).toBe("/brands/acme/favicon.png");
    expect(themeColor()?.content).toBe("#0b5fff");

    act(() => result.current.brand.setBrand("orbit"));
    expect(document.title).toBe("Payments · بنك أوربت");
    expect(favicon()?.getAttribute("href")).toBe("/brands/orbit/favicon.png");
    expect(document.head.querySelectorAll('link[rel="icon"]')).toHaveLength(1);

    unmount();
    expect(document.title).toBe("Before");
    expect(favicon()).toBeNull();
    expect(themeColor()).toBeNull();
  });

  it("updates existing tags and restores their values", () => {
    const link = document.createElement("link");
    link.rel = "icon";
    link.href = "/app.ico";
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = "#000000";
    const bare = document.createElement("link");
    bare.rel = "icon";
    document.head.append(link, meta);
    const { unmount } = renderHook(() => useBrandHead(), { wrapper });
    expect(document.title).toBe("Acme Finance");
    expect(link.getAttribute("href")).toBe("/brands/acme/favicon.png");
    unmount();
    expect(link.getAttribute("href")).toBe("/app.ico");
    expect(meta.content).toBe("#000000");
    expect(bare.isConnected).toBe(false);
  });

  it("restores attributes that were missing before", () => {
    const link = document.createElement("link");
    link.rel = "icon";
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.append(link, meta);
    const { unmount } = renderHook(() => useBrandHead(), { wrapper });
    unmount();
    expect(link.hasAttribute("href")).toBe(false);
    expect(meta.hasAttribute("content")).toBe(false);
  });

  it("leaves favicon and theme-color alone when the brand has none", () => {
    const bare = {
      ...resolveBrand(fixtureRegistry, "nova"),
      assets: undefined,
      theme: { modes: { light: {} } },
    };
    renderHook(() => useBrandHead(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <BrandProvider initialBrand={bare} scope="none" persistMode={false}>
          {children}
        </BrandProvider>
      ),
    });
    expect(favicon()).toBeNull();
    expect(themeColor()).toBeNull();
  });
});
