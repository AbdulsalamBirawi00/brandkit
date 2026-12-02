import { defineConfig } from "vitest/config";

export interface PackageTestOptions {
  /** Minimum line/statement/function/branch coverage in percent (plan §3.4: core ≥ 90). */
  coverage: number;
  /** Test environment; `"jsdom"` for packages that touch the DOM. Default `"node"`. */
  environment?: "node" | "jsdom";
  /** Files run before each test file (e.g. Testing Library cleanup). */
  setupFiles?: string[];
  /** Module aliases for tests, e.g. replacing `server-only` with an empty module. */
  alias?: Record<string, string>;
  /** Extra files left out of coverage, e.g. a CLI entry covered by an integration run. */
  coverageExclude?: string[];
  /** Per-test and per-hook timeout in ms, for suites that run a database (default Vitest's). */
  timeout?: number;
}

/** Shared per-package Vitest config so thresholds and reporters stay consistent. */
export function definePackageTestConfig({
  coverage,
  environment = "node",
  setupFiles = [],
  alias = {},
  coverageExclude = [],
  timeout,
}: PackageTestOptions) {
  return defineConfig({
    resolve: { alias },
    test: {
      environment,
      setupFiles,
      ...(timeout === undefined ? {} : { testTimeout: timeout, hookTimeout: timeout }),
      include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
      coverage: {
        provider: "v8",
        include: ["src/**/*.{ts,tsx}"],
        exclude: [
          "src/**/*.test.{ts,tsx}",
          "src/fixtures/**",
          "src/test-setup.ts",
          "src/test-*.ts",
          ...coverageExclude,
        ],
        reporter: ["text", "json-summary", "html"],
        thresholds: {
          lines: coverage,
          statements: coverage,
          functions: coverage,
          branches: coverage,
        },
      },
    },
  });
}
