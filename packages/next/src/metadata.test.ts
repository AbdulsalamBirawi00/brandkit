import { resolveBrand } from "@brandkit/core";
import { fixtureRegistry } from "@brandkit/core/fixtures";
import { describe, expect, it } from "vitest";

import { getBrandMetadata, getBrandViewport } from "./metadata";

const acme = resolveBrand(fixtureRegistry, "acme");
const nova = resolveBrand(fixtureRegistry, "nova");

describe("getBrandMetadata", () => {
  it("uses the title template, company name and favicon", () => {
    expect(getBrandMetadata(acme)).toEqual({
      title: { default: "Acme Finance", template: "%s · Acme Finance" },
      applicationName: "Acme Finance",
      icons: { icon: "/brands/acme/favicon.png" },
    });
    expect(getBrandMetadata(nova, { title: "Sign in" }).title).toEqual({
      default: "Nova Pay — Sign in",
      template: "Nova Pay — %s",
    });
  });

  it("handles brands without a template, favicon or with a description", () => {
    const plain = {
      ...acme,
      head: {},
      assets: {},
      company: { name: "Plain", description: "A plain brand" },
    };
    expect(getBrandMetadata(plain, { title: "Home" })).toEqual({
      title: "Home",
      applicationName: "Plain",
      description: "A plain brand",
    });
  });
});

describe("getBrandViewport", () => {
  it("returns the theme color", () => {
    expect(getBrandViewport(acme)).toEqual({ themeColor: "#0b5fff" });
  });

  it("returns nothing when no color is known", () => {
    const noColor = {
      ...acme,
      head: {},
      theme: { modes: { light: { colors: {} } } },
    } as unknown as typeof acme;
    expect(getBrandViewport(noColor)).toEqual({});
  });
});
