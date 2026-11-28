import { describe, expect, it } from "vitest";

import { fixtureRegistry } from "./fixtures";
import { formatBrandTitle, getBrandHead } from "./head";
import { resolveBrand } from "./resolve";

const acme = resolveBrand(fixtureRegistry, "acme");
const nova = resolveBrand(fixtureRegistry, "nova");

describe("formatBrandTitle (A-13)", () => {
  it("applies the brand's template", () => {
    expect(formatBrandTitle(acme, "Payments")).toBe("Payments · Acme Finance");
    expect(formatBrandTitle(nova, "Pay")).toBe("Nova Pay — Pay");
  });

  it("falls back to the company name without a page title", () => {
    expect(formatBrandTitle(acme)).toBe("Acme Finance");
    expect(formatBrandTitle(acme, "")).toBe("Acme Finance");
  });

  it("uses the page title alone without a usable template", () => {
    expect(formatBrandTitle({ company: { name: "X" } }, "Home")).toBe("Home");
    expect(formatBrandTitle({ company: { name: "X" }, head: { titleTemplate: "X" } }, "Home")).toBe(
      "Home",
    );
  });

  it("replaces only the first %s and keeps $ patterns literal", () => {
    expect(
      formatBrandTitle({ company: { name: "X" }, head: { titleTemplate: "%s | %s" } }, "$&"),
    ).toBe("$& | %s");
  });
});

describe("getBrandHead", () => {
  it("returns title, favicon and the light primary as theme color", () => {
    expect(getBrandHead(acme, "Home")).toEqual({
      title: "Home · Acme Finance",
      favicon: "/brands/acme/favicon.png",
      themeColor: "#0b5fff",
    });
  });

  it("prefers head.themeColor and omits what is missing", () => {
    expect(
      getBrandHead({
        company: { name: "Bare" },
        head: { themeColor: "#123456" },
        theme: { modes: { light: {} } },
      }),
    ).toEqual({ title: "Bare", themeColor: "#123456" });
    expect(getBrandHead({ company: { name: "Bare" }, theme: { modes: { light: {} } } })).toEqual({
      title: "Bare",
    });
  });
});
