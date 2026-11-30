import { describe, expect, it } from "vitest";

import { fixtureRegistry } from "./fixtures";
import { getBrandLayout, getBrandLogin } from "./presentation";
import { resolveBrand } from "./resolve";

const brand = (id: string) => resolveBrand(fixtureRegistry, id);

describe("getBrandLayout (P3-04)", () => {
  it("fills every default for a brand without layout", () => {
    expect(getBrandLayout({})).toEqual({
      variant: undefined,
      header: { enabled: true, showLogo: true, sticky: false },
      sidebar: { enabled: true, position: "start", collapsible: false, defaultCollapsed: false },
      footer: { enabled: false, text: undefined, links: [] },
    });
  });

  it("keeps brand values", () => {
    const acme = getBrandLayout(brand("acme"));
    expect(acme.variant).toBe("sidebar");
    expect(acme.header).toEqual({ enabled: true, showLogo: true, sticky: true });
    expect(acme.sidebar).toMatchObject({ enabled: true, position: "start", collapsible: true });
    expect(acme.footer.enabled).toBe(true);
    expect(acme.footer.links).toHaveLength(2);
    expect(getBrandLayout(brand("orbit")).sidebar.position).toBe("end");
    expect(getBrandLayout(brand("nova")).sidebar.enabled).toBe(false);
    expect(getBrandLayout(brand("nova")).footer.enabled).toBe(false);
  });

  it("turns the footer on when it has content and ignores defaultCollapsed when not collapsible", () => {
    expect(getBrandLayout({ layout: { footer: { text: "©" } } }).footer.enabled).toBe(true);
    expect(
      getBrandLayout({ layout: { footer: { text: "©", enabled: false } } }).footer.enabled,
    ).toBe(false);
    expect(
      getBrandLayout({ layout: { sidebar: { defaultCollapsed: true } } }).sidebar.defaultCollapsed,
    ).toBe(false);
    expect(
      getBrandLayout({ layout: { sidebar: { collapsible: true, defaultCollapsed: true } } }).sidebar
        .defaultCollapsed,
    ).toBe(true);
  });
});

describe("getBrandLogin (P3-08)", () => {
  it("keeps login values", () => {
    expect(getBrandLogin(brand("acme"))).toEqual({
      logo: "/brands/acme/logo.svg",
      title: "Sign in to Acme",
      subtitle: "Banking for growing teams",
      backgroundImage: "/brands/acme/login.jpg",
      layout: "split",
      links: [{ label: "Need help?", href: "mailto:support@acme.example" }],
    });
  });

  it("falls back to the brand logo, company name and centered layout", () => {
    expect(getBrandLogin({ company: { name: "Bare" } })).toEqual({
      logo: undefined,
      title: "Bare",
      subtitle: undefined,
      backgroundImage: undefined,
      layout: "centered",
      links: [],
    });
    const nova = getBrandLogin(brand("nova"));
    expect([nova.logo, nova.title, nova.layout]).toEqual([
      "/brands/nova/logo.svg",
      "Nova Pay",
      "centered",
    ]);
    const login = getBrandLogin({
      company: { name: "X" },
      assets: { logo: "/a.svg" },
      login: { logo: "/b.svg" },
    });
    expect(login.logo).toBe("/b.svg");
  });
});
