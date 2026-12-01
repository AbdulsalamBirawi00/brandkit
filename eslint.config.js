// @ts-check
import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

/** Imports that must never appear in @brandkit/core (plan §5.2, §21 rule 2). */
const FRAMEWORK_IMPORTS = {
  paths: [
    { name: "react", message: "@brandkit/core must stay framework-free (plan §5.2)." },
    { name: "react-dom", message: "@brandkit/core must stay framework-free (plan §5.2)." },
    { name: "next", message: "@brandkit/core must stay framework-free (plan §5.2)." },
  ],
  patterns: [
    {
      group: [
        "react/*",
        "react-dom/*",
        "next/*",
        "@brandkit/react",
        "@brandkit/react/*",
        "@brandkit/next",
        "@brandkit/next/*",
      ],
      message:
        "@brandkit/core must not depend on React, Next.js or other BrandKit adapters (plan §5.2).",
    },
  ],
};

export default tseslint.config(
  {
    ignores: ["**/dist/**", "**/coverage/**", "**/node_modules/**", "**/.turbo/**", "**/.next/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  ...tseslint.configs.stylistic,
  {
    rules: {
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { fixStyle: "separate-type-imports" },
      ],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  {
    // Node build scripts.
    files: ["**/scripts/**/*.mjs"],
    languageOptions: {
      globals: {
        console: "readonly",
        URL: "readonly",
        process: "readonly",
        structuredClone: "readonly",
      },
    },
  },
  {
    files: [
      "packages/react/**/*.{ts,tsx}",
      "packages/next/**/*.{ts,tsx}",
      "packages/ui/**/*.{ts,tsx}",
      "examples/**/*.{ts,tsx}",
    ],
    ...reactHooks.configs.flat.recommended,
  },
  {
    files: ["packages/core/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", FRAMEWORK_IMPORTS],
    },
  },
);
