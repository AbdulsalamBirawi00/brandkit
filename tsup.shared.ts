import { defineConfig } from "tsup";

/**
 * Shared tsup template for every @brandkit/* package (plan P1-06):
 * ESM only (D-15), declaration files, tree-shakeable output, no bundled dependencies.
 */
export function definePackageBuild(entry: Record<string, string>) {
  return defineConfig({
    entry,
    format: ["esm"],
    target: "es2022",
    platform: "neutral",
    dts: true,
    sourcemap: true,
    clean: true,
    treeshake: true,
    splitting: true,
    outDir: "dist",
  });
}
