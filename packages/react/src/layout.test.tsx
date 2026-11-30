import { BrandKitErrorCode, resolveBrand } from "@brandkit/core";
import { fixtureRegistry } from "@brandkit/core/fixtures";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { BrandProvider } from "./BrandProvider";
import {
  BrandFooter,
  BrandHeader,
  BrandLayout,
  BrandSidebar,
  BrandSidebarToggle,
  useBrandLayout,
  useBrandSidebar,
} from "./layout";
import { renderWithBrand } from "./testing";

const acme = resolveBrand(fixtureRegistry, "acme");
const nova = resolveBrand(fixtureRegistry, "nova");
const orbit = resolveBrand(fixtureRegistry, "orbit");

function Shell() {
  return (
    <BrandLayout
      data-testid="layout"
      header={<BrandSidebarToggle>Menu</BrandSidebarToggle>}
      sidebar={<a href="/home">Home</a>}
      sidebarLabel="Sidebar"
      skipLinkLabel="Skip to content"
    >
      <p>content</p>
    </BrandLayout>
  );
}

describe("BrandLayout (P3-04, P3-10)", () => {
  it("renders landmarks in DOM order with layout attributes", () => {
    renderWithBrand(<Shell />, { brand: acme });
    const layout = screen.getByTestId("layout");
    expect(layout.getAttribute("data-bk-layout")).toBe("sidebar");
    expect(layout.getAttribute("data-bk-sidebar")).toBe("start");
    const roles = [...layout.children].map((child) => child.tagName.toLowerCase());
    expect(roles).toEqual(["a", "header", "aside", "main", "footer"]);
    expect(screen.getByRole("banner").hasAttribute("data-bk-sticky")).toBe(true);
    expect(screen.getByRole("complementary", { name: "Sidebar" })).toBeTruthy();
    expect(screen.getByRole("contentinfo").textContent).toContain("© Acme Finance");
    expect(screen.getByRole("link", { name: "Status" }).getAttribute("rel")).toBe(
      "noopener noreferrer",
    );
  });

  it("links the skip link to a focusable main", () => {
    renderWithBrand(<Shell />, { brand: acme });
    const main = screen.getByRole("main");
    expect(screen.getByRole("link", { name: "Skip to content" }).getAttribute("href")).toBe(
      `#${main.id}`,
    );
    expect(main.tabIndex).toBe(-1);
  });

  it("keeps the DOM order for an end sidebar (A-01)", () => {
    renderWithBrand(<Shell />, { brand: orbit });
    const layout = screen.getByTestId("layout");
    expect(layout.getAttribute("data-bk-sidebar")).toBe("end");
    expect(screen.getByRole("complementary").getAttribute("data-bk-position")).toBe("end");
    expect(layout.getAttribute("data-bk-layout")).toBe("");
  });

  it("leaves out disabled parts", () => {
    renderWithBrand(<Shell />, { brand: nova });
    const layout = screen.getByTestId("layout");
    expect(layout.getAttribute("data-bk-sidebar")).toBe("none");
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.queryByRole("contentinfo")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    renderWithBrand(<Shell />, { brand: { ...acme, layout: { header: { enabled: false } } } });
    expect(screen.queryAllByRole("banner")).toHaveLength(1);
  });

  it("collapses and expands the sidebar from the keyboard-reachable toggle", () => {
    renderWithBrand(<Shell />, { brand: acme });
    const toggle = screen.getByRole("button", { name: "Menu" });
    const sidebar = screen.getByRole("complementary");
    expect(toggle.getAttribute("aria-controls")).toBe(sidebar.id);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(sidebar.hidden).toBe(true);
    expect(sidebar.hasAttribute("data-bk-collapsed")).toBe(true);
    expect(screen.getByTestId("layout").hasAttribute("data-bk-sidebar-collapsed")).toBe(true);
    fireEvent.click(toggle);
    expect(sidebar.hidden).toBe(false);
  });

  it("moves focus out of a sidebar that collapses (P3-10)", () => {
    function Controls() {
      const sidebar = useBrandSidebar();
      return (
        <>
          <button type="button" onClick={() => sidebar.setCollapsed(true)}>
            collapse
          </button>
          <button type="button" onClick={() => sidebar.setCollapsed(false)}>
            expand
          </button>
          <output>{String(sidebar.collapsed)}</output>
        </>
      );
    }
    renderWithBrand(
      <BrandLayout
        header={<BrandSidebarToggle>Menu</BrandSidebarToggle>}
        sidebar={<a href="/x">X</a>}
      >
        <Controls />
      </BrandLayout>,
      { brand: acme },
    );
    // Focus stays put when it is outside the sidebar.
    screen.getByRole("button", { name: "expand" }).focus();
    fireEvent.click(screen.getByRole("button", { name: "collapse" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "expand" }));
    fireEvent.click(screen.getByRole("button", { name: "expand" }));
    // Focus inside the sidebar moves to the toggle before the sidebar hides.
    screen.getByRole("link", { name: "X" }).focus();
    fireEvent.click(screen.getByRole("button", { name: "collapse" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("status").textContent).toBe("true");
  });

  it("respects defaultCollapsed, rail mode and a prevented click", () => {
    const brand = { ...acme, layout: { sidebar: { collapsible: true, defaultCollapsed: true } } };
    const onClick = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    renderWithBrand(
      <BrandLayout header={<BrandSidebarToggle onClick={onClick}>Menu</BrandSidebarToggle>}>
        <BrandSidebar hideWhenCollapsed={false} data-testid="rail" />
      </BrandLayout>,
      { brand },
    );
    const rail = screen.getByTestId("rail");
    expect(rail.hidden).toBe(false);
    expect(rail.hasAttribute("data-bk-collapsed")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Menu" }).getAttribute("aria-expanded")).toBe(
      "false",
    );
  });

  it("ignores collapsing when the sidebar is not collapsible", () => {
    const { result } = renderHook(() => useBrandSidebar(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <BrandLayoutWrapper brand={{ ...acme, layout: {} }}>{children}</BrandLayoutWrapper>
      ),
    });
    act(() => result.current.toggle());
    expect(result.current.collapsed).toBe(false);
    expect(result.current.collapsible).toBe(false);
  });

  it("renders parts on their own, outside BrandLayout", () => {
    renderWithBrand(
      <>
        <BrandHeader>top</BrandHeader>
        <BrandSidebar>side</BrandSidebar>
        <BrandFooter>custom footer</BrandFooter>
      </>,
      { brand: acme },
    );
    expect(screen.getByRole("banner").textContent).toBe("top");
    expect(screen.getByRole("complementary").textContent).toBe("side");
    expect(screen.getByRole("contentinfo").textContent).toBe("custom footer");
  });

  it("renders footer text without links and links without text", () => {
    renderWithBrand(<BrandFooter />, {
      brand: { ...acme, layout: { footer: { text: "Only text" } } },
    });
    expect(screen.getByRole("contentinfo").querySelector("ul")).toBeNull();
    renderWithBrand(<BrandFooter data-testid="links" />, {
      brand: { ...acme, layout: { footer: { links: [{ label: "Help", href: "/help" }] } } },
    });
    expect(screen.getByTestId("links").querySelector("p")).toBeNull();
    expect(screen.getByRole("link", { name: "Help" }).hasAttribute("target")).toBe(false);
  });

  it("useBrandLayout returns stable defaults", () => {
    const { result, rerender } = renderHook(() => useBrandLayout(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <BrandLayoutWrapper brand={nova}>{children}</BrandLayoutWrapper>
      ),
    });
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
    expect(first.sidebar.enabled).toBe(false);
  });

  it("toggle and useBrandSidebar need BrandLayout", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => renderWithBrand(<BrandSidebarToggle />, { brand: acme })).toThrow(
      expect.objectContaining({
        code: BrandKitErrorCode.MissingProvider,
        message: "BrandSidebarToggle must be used inside <BrandLayout>.",
      }),
    );
    expect(() => render(<BrandHeader />)).toThrow(
      expect.objectContaining({ code: BrandKitErrorCode.MissingProvider }),
    );
    vi.restoreAllMocks();
  });
});

function BrandLayoutWrapper({
  brand,
  children,
}: {
  brand: ReturnType<typeof resolveBrand>;
  children: ReactNode;
}) {
  return <ProviderAndLayout brand={brand}>{children}</ProviderAndLayout>;
}

function ProviderAndLayout({
  brand,
  children,
}: {
  brand: ReturnType<typeof resolveBrand>;
  children: ReactNode;
}) {
  return (
    <BrandProvider initialBrand={brand} persistMode={false} scope="none">
      <BrandLayout>{children}</BrandLayout>
    </BrandProvider>
  );
}
