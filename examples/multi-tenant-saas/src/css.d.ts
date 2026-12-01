/**
 * Global stylesheet imports (`import "./globals.css"`). Next.js 16 declares these itself; Next.js
 * 15 declares only `*.module.css`, which TypeScript 6 rejects for side-effect imports
 * (`noUncheckedSideEffectImports`). Same shape as Next 16's declaration, so the two merge.
 */
declare module "*.css" {}
