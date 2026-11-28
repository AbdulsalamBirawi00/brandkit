// Writes dist/brand.schema.json and dist/registry.schema.json from the built /validate entry
// (plan P1-31, A-06). Runs after tsup in `pnpm build`.
import { writeFileSync } from "node:fs";

import { createBrandJsonSchema, createRegistryJsonSchema } from "../dist/validate.js";

const outputs = {
  "brand.schema.json": createBrandJsonSchema(),
  "registry.schema.json": createRegistryJsonSchema(),
};

for (const [file, schema] of Object.entries(outputs)) {
  writeFileSync(
    new URL(`../dist/${file}`, import.meta.url),
    `${JSON.stringify(schema, null, 2)}\n`,
  );
}
console.log(`JSON Schema: wrote ${Object.keys(outputs).join(", ")}`);
