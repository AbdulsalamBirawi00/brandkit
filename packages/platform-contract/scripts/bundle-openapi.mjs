/**
 * Inlines `@brandkit/core/brand.schema.json` into the platform OpenAPI document (P8-02).
 *
 * The source `openapi.yaml` keeps `components.schemas.BrandConfig` as a placeholder so the brand
 * schema has one source of truth (core's Zod schemas). The bundle replaces it with the generated
 * JSON Schema and moves its `$defs` to `components.schemas.BrandConfig_<name>`.
 *
 * @param {Record<string, any>} document parsed openapi.yaml (not modified)
 * @param {Record<string, any>} brandSchema parsed brand.schema.json
 * @returns {Record<string, any>} the bundled document
 */
export function bundleOpenApi(document, brandSchema) {
  const bundled = structuredClone(document);
  const { $schema: _schema, $defs = {}, ...brand } = structuredClone(brandSchema);
  const rename = (name) => `BrandConfig_${name.replace(/[^A-Za-z0-9._-]/g, "_")}`;
  const rewrite = (node) => {
    if (Array.isArray(node)) return node.map(rewrite);
    if (node === null || typeof node !== "object") return node;
    return Object.fromEntries(
      Object.entries(node).map(([key, value]) =>
        key === "$ref" && typeof value === "string" && value.startsWith("#/$defs/")
          ? [key, `#/components/schemas/${rename(value.slice("#/$defs/".length))}`]
          : [key, rewrite(value)],
      ),
    );
  };
  const schemas = bundled.components.schemas;
  if (!("BrandConfig" in schemas)) throw new Error("openapi.yaml has no BrandConfig schema");
  schemas.BrandConfig = { ...rewrite(brand), description: schemas.BrandConfig.description };
  for (const [name, schema] of Object.entries($defs)) schemas[rename(name)] = rewrite(schema);
  return bundled;
}
