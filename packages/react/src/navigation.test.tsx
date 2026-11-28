import { resolveBrand } from "@brandkit/core";
import { fixtureRegistry } from "@brandkit/core/fixtures";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BrandNavigation } from "./navigation";
import { renderWithBrand } from "./testing";

const acme = resolveBrand(fixtureRegistry, "acme");

const HomeIcon = (props: { "aria-hidden": true }) => <svg data-testid="home-icon" {...props} />;

describe("BrandNavigation (P3-05, P3-06)", () => {
  it("renders the visible tree with landmarks and links", () => {
    renderWithBrand(<BrandNavigation aria-label="Main" currentPath="/payments/send" />, {
      brand: acme,
    });
    const nav = screen.getByRole("navigation", { name: "Main" });
    const labels = within(nav)
      .getAllByRole("link")
      .map((link) => link.textContent);
    // "Payments" has no href, so it is a label, not a link.
    expect(labels).toEqual(["Home", "Send money", "History", "Cards"]);
    expect(within(nav).getByText("Payments").tagName).toBe("SPAN");
    expect(within(nav).queryByText("Analytics")).toBeNull();
    const current = within(nav).getByRole("link", { current: "page" });
    expect(current.getAttribute("href")).toBe("/payments/send");
    const trail = nav.querySelectorAll("li[data-bk-active]");
    expect([...trail].map((li) => li.firstElementChild?.textContent)).toEqual([
      "Payments",
      "Send money",
    ]);
  });

  it("renders icons from the icon map, hidden from assistive technology", () => {
    renderWithBrand(<BrandNavigation icons={{ home: HomeIcon }} />, { brand: acme });
    const icon = screen.getByTestId("home-icon");
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByRole("link", { name: "Home" })).toBeTruthy();
    expect(screen.getAllByTestId("home-icon")).toHaveLength(1);
  });

  it("uses a custom link renderer and active check", () => {
    renderWithBrand(
      <BrandNavigation
        isActive={(item) => item.id === "cards"}
        renderLink={(props, item) => <a {...props} data-router={item.id} />}
      />,
      { brand: acme },
    );
    const cards = screen.getByRole("link", { name: "Cards" });
    expect(cards.getAttribute("data-router")).toBe("cards");
    expect(cards.getAttribute("aria-current")).toBe("page");
  });

  it("opens external links safely and renders labels without href as text", () => {
    renderWithBrand(<BrandNavigation />, {
      brand: {
        ...acme,
        layout: {
          navigation: [
            { id: "docs", label: "Docs", href: "https://docs.example", external: true },
            { id: "group", label: "Group", children: [{ id: "a", label: "A", href: "/a" }] },
          ],
        },
      },
    });
    const docs = screen.getByRole("link", { name: "Docs" });
    expect(docs.getAttribute("target")).toBe("_blank");
    expect(docs.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByText("Group").tagName).toBe("SPAN");
    expect(screen.queryByRole("link", { name: "Group" })).toBeNull();
  });

  it("lets renderItem replace each item's content", () => {
    renderWithBrand(
      <BrandNavigation
        currentPath="/"
        renderItem={(item, state) => (
          <span data-testid={item.id}>
            {item.label}:{state.depth}:{state.active ? "on" : "off"}
          </span>
        )}
      />,
      { brand: acme },
    );
    expect(screen.getByTestId("home").textContent).toBe("Home:0:on");
    expect(screen.getByTestId("payments").textContent).toBe("Payments:0:off");
    expect(screen.queryByTestId("send")).toBeNull();
  });

  it("renders an empty list for a brand without navigation", () => {
    renderWithBrand(<BrandNavigation />, { brand: { ...acme, layout: undefined } });
    expect(screen.getByRole("list").children).toHaveLength(0);
  });
});
