import { describe, expect, it } from "vitest";

import { BrandKitValidationError, BrandNotFoundError } from "./errors";
import { fixtureRegistry } from "./fixtures";
import { getDefaultBrand, resolveBrand } from "./resolve";
import type { BrandRegistry } from "./types";

describe("resolveBrand (P1-16)", () => {
  it("returns a brand without a parent as itself plus lineage", () => {
    const orbit = resolveBrand(fixtureRegistry, "orbit");
    expect(orbit.id).toBe("orbit");
    expect(orbit.lineage).toEqual(["orbit"]);
    expect(orbit.locale).toEqual({ lang: "ar-SA", dir: "rtl" });
    expect(orbit.layout?.sidebar?.position).toBe("end");
  });

  it("applies the extends chain with the §8 rules", () => {
    const premium = resolveBrand(fixtureRegistry, "acme-premium");
    expect(premium.id).toBe("acme-premium");
    expect(premium.lineage).toEqual(["acme", "acme-premium"]);
    expect("extends" in premium).toBe(false);

    expect(premium.company.name).toBe("Acme Premium");
    expect(premium.company.supportEmail).toBe("support@acme.example");
    expect(premium.theme.defaultMode).toBe("dark");
    expect(premium.theme.modes.light.colors?.primary).toBe("#a16207");
    expect(premium.theme.modes.light.colors?.background).toBe("#ffffff");
    expect(premium.theme.modes.light.radius).toEqual({ sm: "4px", md: "8px", lg: "12px" });
    expect(premium.layout?.navigation).toHaveLength(4);
    expect(premium.features).toEqual({ payments: true, cards: true, analytics: true });
    expect(premium.metadata).toEqual({ plan: "premium", region: "eu", _crmId: "ACME-001" });
  });

  it("does not modify the registry", () => {
    const snapshot = structuredClone(fixtureRegistry);
    const fresh: BrandRegistry = structuredClone(fixtureRegistry);
    resolveBrand(fresh, "acme-premium");
    expect(fresh).toEqual(snapshot);
    expect(Object.isFrozen(fresh.brands.acme)).toBe(false);
  });

  it("throws BrandNotFoundError for an unknown ID (G-12)", () => {
    expect(() => resolveBrand(fixtureRegistry, "ghost")).toThrow(BrandNotFoundError);
  });

  it("requires company.name and theme.modes.light somewhere in the chain (rule 10)", () => {
    const registry: BrandRegistry = {
      defaultBrand: "half",
      brands: { half: { id: "half", theme: { defaultMode: "dark" } } },
    };
    try {
      resolveBrand(registry, "half");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(BrandKitValidationError);
      expect(
        (error as BrandKitValidationError).issues.map((issue) => issue.path.join(".")),
      ).toEqual(["brands.half.company.name", "brands.half.theme.modes.light"]);
    }
  });

  it("accepts a child that gets its required fields from the parent", () => {
    const registry: BrandRegistry = {
      defaultBrand: "child",
      brands: {
        root: { id: "root", company: { name: "Root" }, theme: { modes: { light: {} } } },
        child: { id: "child", extends: "root" },
      },
    };
    expect(resolveBrand(registry, "child").company.name).toBe("Root");
  });
});

describe("memoization and freezing (P1-17)", () => {
  it("returns the same object for the same registry and ID", () => {
    expect(resolveBrand(fixtureRegistry, "nova")).toBe(resolveBrand(fixtureRegistry, "nova"));
  });

  it("keeps separate caches per registry object", () => {
    const copy: BrandRegistry = structuredClone(fixtureRegistry);
    const a = resolveBrand(fixtureRegistry, "acme");
    const b = resolveBrand(copy, "acme");
    expect(b).not.toBe(a);
    expect(b).toEqual(a);
  });

  it("deep-freezes the result so one tenant can never change shared data", () => {
    const brand = resolveBrand(fixtureRegistry, "acme");
    expect(Object.isFrozen(brand)).toBe(true);
    expect(Object.isFrozen(brand.lineage)).toBe(true);
    expect(Object.isFrozen(brand.theme.modes.light.colors)).toBe(true);
    expect(Object.isFrozen(brand.layout?.navigation?.[1]?.children?.[0])).toBe(true);
    expect(() => {
      (brand.company as { name: string }).name = "Hacked";
    }).toThrow(TypeError);
  });

  it("shares no objects with the registry", () => {
    const brand = resolveBrand(fixtureRegistry, "orbit");
    expect(brand.theme).not.toBe(fixtureRegistry.brands.orbit.theme);
    expect(brand.layout?.navigation).not.toBe(fixtureRegistry.brands.orbit.layout.navigation);
  });

  it("does not cache failures", () => {
    const registry: BrandRegistry = { defaultBrand: "a", brands: { a: { id: "a" } } };
    expect(() => resolveBrand(registry, "a")).toThrow(BrandKitValidationError);
    expect(() => resolveBrand(registry, "a")).toThrow(BrandKitValidationError);
  });
});

describe("getDefaultBrand", () => {
  it("resolves the registry's defaultBrand", () => {
    expect(getDefaultBrand(fixtureRegistry)).toBe(resolveBrand(fixtureRegistry, "acme"));
  });
});
