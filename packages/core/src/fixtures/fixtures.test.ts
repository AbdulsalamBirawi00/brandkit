import { describe, expect, it } from "vitest";

import { resolveBrand } from "../resolve";
import { validateRegistry } from "../schema/validate";

import { fixtureRegistry } from "./index";

describe("fixtures (P1-28)", () => {
  it("pass full validation", () => {
    expect(validateRegistry(fixtureRegistry)).toEqual(fixtureRegistry);
  });

  it.each(Object.keys(fixtureRegistry.brands))("%s resolves to a complete brand", (id) => {
    const brand = resolveBrand(fixtureRegistry, id);
    expect(brand.company.name.length).toBeGreaterThan(0);
    expect(brand.theme.modes.light).toBeDefined();
  });

  it("cover the cases the examples need", () => {
    expect(resolveBrand(fixtureRegistry, "orbit").locale?.dir).toBe("rtl");
    expect(resolveBrand(fixtureRegistry, "nova").theme.modes.dark).toBeUndefined();
    expect(resolveBrand(fixtureRegistry, "nova").layout?.sidebar?.enabled).toBe(false);
    expect(resolveBrand(fixtureRegistry, "acme-premium").lineage).toEqual(["acme", "acme-premium"]);
  });
});
