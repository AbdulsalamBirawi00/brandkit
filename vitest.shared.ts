import { defineConfig } from "vitest/config";

export interface PackageTestOptions {
  /** Minimum line/statement/function/branch coverage in percent (plan §3.4: core ≥ 90). */
  coverage: number;
}

/** Shared per-package Vitest config so thresholds and reporters stay consistent. */
export function definePackageTestConfig({ coverage }: PackageTestOptions) {
  return defineConfig({
    test: {
      include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
      coverage: {
        provider: "v8",
        include: ["src/**/*.{ts,tsx}"],
        exclude: ["src/**/*.test.{ts,tsx}", "src/fixtures/**"],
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
