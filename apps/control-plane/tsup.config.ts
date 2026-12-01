import { defineConfig } from "tsup";

/** The control plane is an app, not a library: one Node entry, dependencies stay external. */
export default defineConfig({
  entry: { main: "src/main.ts" },
  format: ["esm"],
  platform: "node",
  target: "node24",
  sourcemap: true,
  clean: true,
  outDir: "dist",
});
