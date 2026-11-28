import { defineConfig } from "tsup";

/**
 * Shared tsup template for every @brandkit/* package (plan P1-06):
 * ESM only (D-15), declaration files, tree-shakeable output, no bundled dependencies.
 */
export interface PackageBuildOptions {
  /** Text prepended to every output chunk, e.g. `"use client";` for React entries. */
  banner?: string;
}

export function definePackageBuild(
  entry: Record<string, string>,
  { banner }: PackageBuildOptions = {},
) {
  return defineConfig({
    entry,
    format: ["esm"],
    target: "es2022",
    platform: "neutral",
    dts: true,
    sourcemap: true,
    clean: true,
    // Rollup tree-shaking strips module directives such as "use client", so entries with a
    // banner rely on esbuild's own dead-code removal instead.
    treeshake: banner === undefined,
    splitting: true,
    outDir: "dist",
    ...(banner === undefined ? {} : { banner: { js: banner } }),
  });
}
