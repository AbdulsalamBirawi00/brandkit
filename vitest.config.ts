import { defineConfig } from "vitest/config";

/**
 * Root Vitest config: runs every package as a project (editor integration, `vitest` at the root).
 * Each package keeps its own vitest.config.ts with its coverage thresholds; `pnpm test` runs them via Turborepo.
 */
export default defineConfig({
  test: {
    projects: ["packages/*"],
  },
});
