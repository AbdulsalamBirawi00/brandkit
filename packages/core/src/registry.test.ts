import { describe, expect, expectTypeOf, it } from "vitest";

import { BrandKitError, CircularInheritanceError } from "./errors";
import { acme, fixtureRegistry } from "./fixtures";
import { defineBrand, defineBrandRegistry, getLineage, MAX_INHERITANCE_DEPTH } from "./registry";
import type { BrandIdOf, FeatureKeyOf } from "./registry";
import type { BrandConfigInput, BrandRegistry } from "./types";

const base = {
  company: { name: "X" },
  theme: { modes: { light: {} } },
} satisfies Partial<BrandConfigInput>;

function codeOf(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    return error instanceof BrandKitError ? error.code : "not a BrandKitError";
  }
  return undefined;
}

/** Bypasses the compile-time checks to exercise the runtime ones. */
function check(registry: BrandRegistry) {
  return () => defineBrandRegistry(registry as never);
}

describe("defineBrand (P1-13)", () => {
  it("returns the brand unchanged and keeps literal types", () => {
    const brand = defineBrand({ id: "acme", ...base, features: { payments: true } });
    expect(brand.id).toBe("acme");
    expectTypeOf(brand.id).toEqualTypeOf<"acme">();
    expectTypeOf(brand.features.payments).toEqualTypeOf<true>();
  });
});

describe("defineBrandRegistry — compile-time checks (A-07)", () => {
  it("infers brand IDs and feature keys", () => {
    type Registry = typeof fixtureRegistry;
    expectTypeOf<BrandIdOf<Registry>>().toEqualTypeOf<"acme" | "acme-premium" | "nova" | "orbit">();
    expectTypeOf<FeatureKeyOf<Registry>>().toEqualTypeOf<"payments" | "cards" | "analytics">();
    expectTypeOf(fixtureRegistry.defaultBrand).toEqualTypeOf<"acme">();
  });

  it("rejects a defaultBrand that is not a key, and a key that differs from its id", () => {
    // @ts-expect-error "nova" is not in brands
    expect(() => defineBrandRegistry({ defaultBrand: "nova", brands: { acme } })).toThrow();
    // @ts-expect-error key "acme2" holds a brand whose id is "acme"
    expect(() => defineBrandRegistry({ defaultBrand: "acme2", brands: { acme2: acme } })).toThrow();
  });
});

describe("defineBrandRegistry — runtime checks (P1-14)", () => {
  it("returns the registry unchanged when it is valid", () => {
    const registry = { defaultBrand: "acme", brands: { acme } } as const;
    expect(defineBrandRegistry(registry)).toBe(registry);
    expect(() => defineBrandRegistry(fixtureRegistry)).not.toThrow();
  });

  it("rejects keys that are not valid brand IDs", () => {
    expect(codeOf(check({ defaultBrand: "Acme", brands: { Acme: { id: "Acme", ...base } } }))).toBe(
      "BK_E_INVALID_BRAND_ID",
    );
  });

  it("rejects a key that differs from the brand id (G-22)", () => {
    expect(codeOf(check({ defaultBrand: "acme", brands: { acme: { id: "nova", ...base } } }))).toBe(
      "BK_E_ID_MISMATCH",
    );
  });

  it("rejects a defaultBrand that is not in the registry", () => {
    expect(codeOf(check({ defaultBrand: "nova", brands: { acme: { id: "acme", ...base } } }))).toBe(
      "BK_E_BRAND_NOT_FOUND",
    );
  });

  it("rejects an extends target that does not exist", () => {
    const registry = { defaultBrand: "a", brands: { a: { id: "a", extends: "ghost", ...base } } };
    expect(codeOf(check(registry))).toBe("BK_E_PARENT_NOT_FOUND");
    expect(check(registry)).toThrow('Brand "a" extends "ghost"');
  });

  it("rejects inheritance loops of length 1, 2 and 3 and shows the chain", () => {
    const self = { defaultBrand: "a", brands: { a: { id: "a", extends: "a" } } };
    const two = {
      defaultBrand: "a",
      brands: { a: { id: "a", extends: "b" }, b: { id: "b", extends: "a" } },
    };
    const three = {
      defaultBrand: "a",
      brands: {
        a: { id: "a", extends: "b" },
        b: { id: "b", extends: "c" },
        c: { id: "c", extends: "a" },
      },
    };
    for (const [registry, chain] of [
      [self, ["a", "a"]],
      [two, ["a", "b", "a"]],
      [three, ["a", "b", "c", "a"]],
    ] as const) {
      const run = check(registry);
      expect(run).toThrow(CircularInheritanceError);
      try {
        run();
      } catch (error) {
        expect((error as CircularInheritanceError).chain).toEqual(chain);
        expect((error as Error).message).toContain(chain.join(" → "));
      }
    }
  });

  it("reports only the loop, not the brands leading into it", () => {
    const registry = {
      defaultBrand: "entry",
      brands: {
        entry: { id: "entry", extends: "a" },
        a: { id: "a", extends: "b" },
        b: { id: "b", extends: "a" },
      },
    };
    expect(() => getLineage(registry, "entry")).toThrow(/a → b → a/);
  });

  it(`allows ${MAX_INHERITANCE_DEPTH} levels of inheritance and rejects ${MAX_INHERITANCE_DEPTH + 1}`, () => {
    const chainOf = (levels: number): BrandRegistry => {
      const brands: Record<string, BrandConfigInput> = { b0: { id: "b0", ...base } };
      for (let i = 1; i <= levels; i += 1) brands[`b${i}`] = { id: `b${i}`, extends: `b${i - 1}` };
      return { defaultBrand: "b0", brands };
    };
    expect(check(chainOf(MAX_INHERITANCE_DEPTH))).not.toThrow();
    expect(getLineage(chainOf(MAX_INHERITANCE_DEPTH), `b${MAX_INHERITANCE_DEPTH}`)).toHaveLength(
      MAX_INHERITANCE_DEPTH + 1,
    );
    expect(codeOf(check(chainOf(MAX_INHERITANCE_DEPTH + 1)))).toBe("BK_E_INHERITANCE_TOO_DEEP");
  });
});

describe("getLineage", () => {
  it("lists IDs from the root ancestor down", () => {
    expect(getLineage(fixtureRegistry, "acme-premium")).toEqual(["acme", "acme-premium"]);
    expect(getLineage(fixtureRegistry, "orbit")).toEqual(["orbit"]);
  });

  it("throws BK_E_BRAND_NOT_FOUND for an unknown ID, including inherited object keys", () => {
    expect(codeOf(() => getLineage(fixtureRegistry, "ghost"))).toBe("BK_E_BRAND_NOT_FOUND");
    expect(codeOf(() => getLineage(fixtureRegistry, "toString"))).toBe("BK_E_BRAND_NOT_FOUND");
  });
});
