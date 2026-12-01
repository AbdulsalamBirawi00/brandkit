// Writes dist/openapi.json and dist/openapi.yaml (P8-02): openapi.yaml with the brand schema from
// @brandkit/core inlined. Runs after tsup in `pnpm build`.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

import { parse, stringify } from "yaml";

import { bundleOpenApi } from "./bundle-openapi.mjs";

const require = createRequire(import.meta.url);
const source = parse(readFileSync(new URL("../openapi.yaml", import.meta.url), "utf8"));
const brandSchema = JSON.parse(
  readFileSync(require.resolve("@brandkit/core/brand.schema.json"), "utf8"),
);
const bundled = bundleOpenApi(source, brandSchema);

writeFileSync(
  new URL("../dist/openapi.json", import.meta.url),
  `${JSON.stringify(bundled, null, 2)}\n`,
);
writeFileSync(
  new URL("../dist/openapi.yaml", import.meta.url),
  stringify(bundled, { lineWidth: 0 }),
);
console.log("OpenAPI: wrote dist/openapi.json, dist/openapi.yaml");
