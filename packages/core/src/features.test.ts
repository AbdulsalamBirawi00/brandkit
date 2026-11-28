import { describe, expect, it } from "vitest";

import { filterNavigation, isFeatureEnabled } from "./features";
import { fixtureRegistry } from "./fixtures";
import { resolveBrand } from "./resolve";
import type { BrandNavigationItem } from "./types";

describe("isFeatureEnabled (P1-22)", () => {
  it("is true only for an explicit true", () => {
    const brand = { features: { payments: true, cards: false } };
    expect(isFeatureEnabled(brand, "payments")).toBe(true);
    expect(isFeatureEnabled(brand, "cards")).toBe(false);
    expect(isFeatureEnabled(brand, "missing")).toBe(false);
    expect(isFeatureEnabled({}, "payments")).toBe(false);
  });

  it("ignores inherited object members", () => {
    expect(isFeatureEnabled({ features: {} }, "toString")).toBe(false);
    expect(
      isFeatureEnabled(
        { features: { constructor: true } as Record<string, boolean> },
        "constructor",
      ),
    ).toBe(true);
  });
});

describe("filterNavigation (G-08)", () => {
  const nav: BrandNavigationItem[] = [
    { id: "home", label: "Home", href: "/" },
    {
      id: "hidden",
      label: "Hidden",
      href: "/h",
      visible: false,
      children: [{ id: "x", label: "X", href: "/x" }],
    },
    {
      id: "pay",
      label: "Payments",
      feature: "payments",
      children: [{ id: "send", label: "Send", href: "/send" }],
    },
    { id: "cards", label: "Cards", href: "/cards", feature: "cards" },
    { id: "ghost", label: "Ghost", href: "/g", feature: "notInFeatures" },
    {
      id: "group",
      label: "Group without href",
      children: [
        { id: "a", label: "A", href: "/a", feature: "cards" },
        { id: "b", label: "B", href: "/b", visible: false },
      ],
    },
    {
      id: "reports",
      label: "Reports",
      href: "/reports",
      children: [{ id: "r1", label: "R1", href: "/r1", feature: "cards" }],
    },
    { id: "label", label: "Label only" },
    { id: "empty", label: "Empty group", children: [] },
  ];
  const features = { payments: true, cards: false };

  it("applies every rule", () => {
    expect(filterNavigation(nav, features)).toEqual([
      { id: "home", label: "Home", href: "/" },
      {
        id: "pay",
        label: "Payments",
        feature: "payments",
        children: [{ id: "send", label: "Send", href: "/send" }],
      },
      { id: "reports", label: "Reports", href: "/reports" },
      { id: "label", label: "Label only" },
      { id: "empty", label: "Empty group" },
    ]);
  });

  it("hides every feature-gated item when there are no features", () => {
    expect(filterNavigation(nav, undefined).map((item) => item.id)).toEqual([
      "home",
      "reports",
      "label",
      "empty",
    ]);
  });

  it("handles a missing tree", () => {
    expect(filterNavigation(undefined, features)).toEqual([]);
  });

  it("works on a frozen resolved brand without modifying it", () => {
    const acme = resolveBrand(fixtureRegistry, "acme");
    const visible = filterNavigation(acme.layout?.navigation, acme.features);
    expect(visible.map((item) => item.id)).toEqual(["home", "payments", "cards"]);
    expect(visible[1]?.children?.map((item) => item.id)).toEqual(["send", "history"]);
    expect(visible[0]).not.toBe(acme.layout?.navigation?.[0]);
    expect(acme.layout?.navigation).toHaveLength(4);
  });
});
