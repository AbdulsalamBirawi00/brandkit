import { describe, expect, it } from "vitest";

import { BRAND_ID_PATTERN, TOKEN_KEY_PATTERN } from "../policy";

import { createBrandJsonSchema, createRegistryJsonSchema } from "./json-schema";

type Schema = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- walking generated JSON

describe("JSON Schema export (P1-31)", () => {
  const brand = createBrandJsonSchema() as Schema;

  it("is a titled draft 2020-12 schema for a strict object", () => {
    expect(brand.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
    expect(brand.title).toBe("BrandKit brand");
    expect(brand.type).toBe("object");
    expect(brand.required).toEqual(["id"]);
    expect(brand.additionalProperties).toBe(false);
  });

  it("carries the brand ID and token key patterns", () => {
    expect(brand.properties.id.pattern).toBe(BRAND_ID_PATTERN.source);
    expect(brand.properties.extends.pattern).toBe(BRAND_ID_PATTERN.source);
    const light = brand.properties.theme.properties.modes.properties.light.properties;
    for (const group of ["colors", "font", "radius", "space", "shadow"]) {
      expect(light[group].propertyNames).toEqual({ pattern: TOKEN_KEY_PATTERN.source });
    }
  });

  it("keeps enums and literals", () => {
    expect(brand.properties.schemaVersion).toMatchObject({ const: 1 });
    expect(brand.properties.layout.properties.sidebar.properties.position.enum).toEqual([
      "start",
      "end",
    ]);
    expect(brand.properties.locale.properties.dir.enum).toEqual(["ltr", "rtl"]);
  });

  it("describes recursive navigation with a $ref", () => {
    const items = brand.properties.layout.properties.navigation.items;
    const ref = items.$ref as string;
    expect(ref).toMatch(/^#\/\$defs\//);
    const definition = brand.$defs[ref.split("/").at(-1) as string];
    expect(definition.properties.children.items.$ref).toBe(ref);
    expect(definition.additionalProperties).toBe(false);
  });

  it("restricts metadata to JSON primitives", () => {
    expect(brand.properties.metadata.additionalProperties).toEqual({
      type: ["string", "number", "boolean", "null"],
    });
  });

  it("exports a registry schema whose brands use the brand shape", () => {
    const registry = createRegistryJsonSchema() as Schema;
    expect(registry.title).toBe("BrandKit registry");
    expect(registry.required).toEqual(["defaultBrand", "brands"]);
    expect(registry.properties.defaultBrand.pattern).toBe(BRAND_ID_PATTERN.source);
    expect(registry.properties.brands.additionalProperties.properties.id.pattern).toBe(
      BRAND_ID_PATTERN.source,
    );
  });

  it("is plain JSON and identical on every call", () => {
    expect(JSON.parse(JSON.stringify(brand))).toEqual(brand);
    expect(JSON.stringify(createBrandJsonSchema())).toBe(JSON.stringify(brand));
  });
});
