import { describe, expect, expectTypeOf, it } from "vitest";
import type { z } from "zod";

import type { BrandConfig, BrandConfigInput, BrandRegistry } from "../types";

import { brandConfigInputSchema, brandConfigSchema, brandRegistrySchema } from "./brand";

const acme: BrandConfig = {
  id: "acme",
  company: { name: "Acme Finance" },
  locale: { lang: "en", dir: "ltr" },
  theme: {
    defaultMode: "light",
    modes: {
      light: { colors: { primary: "#0b5fff", brandAccent: "#ffb300" }, radius: { md: "8px" } },
      dark: { colors: { primary: "#6ea0ff" } },
    },
  },
  layout: {
    sidebar: { position: "start" },
    navigation: [
      { id: "home", label: "Home", href: "/" },
      {
        id: "pay",
        label: "Payments",
        feature: "payments",
        children: [{ id: "send", label: "Send", href: "/pay/send" }],
      },
    ],
    footer: { links: [{ label: "Privacy", href: "/privacy" }] },
  },
  login: { layout: "split" },
  head: { titleTemplate: "%s · Acme" },
  features: { payments: true },
  metadata: { plan: "pro", seats: 10, beta: false, _internal: null },
};

describe("schema ↔ type equality (P1-10)", () => {
  it("brandConfigSchema matches BrandConfig both ways", () => {
    type Out = z.output<typeof brandConfigSchema>;
    expectTypeOf<Out>().toExtend<BrandConfig>();
    expectTypeOf<BrandConfig>().toExtend<Out>();
  });

  it("brandConfigInputSchema matches BrandConfigInput both ways", () => {
    type Out = z.output<typeof brandConfigInputSchema>;
    expectTypeOf<Out>().toExtend<BrandConfigInput>();
    expectTypeOf<BrandConfigInput>().toExtend<Out>();
  });

  it("brandRegistrySchema matches BrandRegistry both ways", () => {
    type Out = z.output<typeof brandRegistrySchema>;
    expectTypeOf<Out>().toExtend<BrandRegistry>();
    expectTypeOf<BrandRegistry>().toExtend<Out>();
  });
});

describe("brandConfigSchema", () => {
  it("accepts a complete brand, including custom tokens and nested navigation", () => {
    expect(brandConfigSchema.parse(acme)).toEqual(acme);
  });

  it("rejects a brand without company or light theme", () => {
    const { company: _company, ...noCompany } = acme;
    expect(brandConfigSchema.safeParse(noCompany).success).toBe(false);
    expect(brandConfigSchema.safeParse({ ...acme, theme: { modes: { dark: {} } } }).success).toBe(
      false,
    );
  });

  it("rejects unknown keys so typos surface", () => {
    const result = brandConfigSchema.safeParse({ ...acme, compnay: { name: "x" } });
    expect(result.success).toBe(false);
    const nested = brandConfigSchema.safeParse({
      ...acme,
      layout: { sidebar: { postion: "start" } },
    });
    expect(nested.success).toBe(false);
  });

  it("rejects unknown keys deep inside navigation children", () => {
    const result = brandConfigSchema.safeParse({
      ...acme,
      layout: {
        navigation: [{ id: "a", label: "A", children: [{ id: "b", label: "B", hreff: "/" }] }],
      },
    });
    expect(result.success).toBe(false);
  });

  it("rejects physical sidebar sides, other schema versions and nested metadata", () => {
    expect(
      brandConfigSchema.safeParse({ ...acme, layout: { sidebar: { position: "left" } } }).success,
    ).toBe(false);
    expect(brandConfigSchema.safeParse({ ...acme, schemaVersion: 2 }).success).toBe(false);
    expect(brandConfigSchema.safeParse({ ...acme, metadata: { a: { b: 1 } } }).success).toBe(false);
  });

  it("rejects non-string token values and non-boolean features", () => {
    const badToken = { ...acme, theme: { modes: { light: { space: { md: 4 } } } } };
    expect(brandConfigSchema.safeParse(badToken).success).toBe(false);
    expect(brandConfigSchema.safeParse({ ...acme, features: { payments: "yes" } }).success).toBe(
      false,
    );
  });
});

describe("brandConfigInputSchema", () => {
  it("accepts a child brand that leaves company and theme to its parent", () => {
    const child = { id: "acme-premium", extends: "acme", theme: { modes: { dark: {} } } };
    expect(brandConfigInputSchema.parse(child)).toEqual(child);
    expect(brandConfigInputSchema.parse({ id: "bare" })).toEqual({ id: "bare" });
  });

  it("still rejects unknown keys in the partial theme", () => {
    expect(brandConfigInputSchema.safeParse({ id: "x", theme: { mode: {} } }).success).toBe(false);
  });
});

describe("brandRegistrySchema", () => {
  it("accepts a registry of brand inputs", () => {
    const registry = {
      defaultBrand: "acme",
      brands: { acme, child: { id: "child", extends: "acme" } },
    };
    expect(brandRegistrySchema.parse(registry)).toEqual(registry);
  });

  it("rejects a registry without defaultBrand", () => {
    expect(brandRegistrySchema.safeParse({ brands: {} }).success).toBe(false);
  });
});
