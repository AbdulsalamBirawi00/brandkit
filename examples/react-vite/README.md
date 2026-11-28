# BrandKit · React + Vite example

Four brands (`acme`, `acme-premium`, `nova`, `orbit` in Arabic/RTL), switched live with no reload,
plus light / dark / system mode.

```bash
pnpm install
pnpm --filter @brandkit/core --filter @brandkit/react build
pnpm --filter @brandkit/example-react-vite dev
```

## What it shows

- `BrandProvider` in root scope: brand CSS in one `<style data-bk>`, attributes on `<html>`.
- Brand switcher (`setBrand`), kept in `?brand=` so a reload shows the same brand.
- Mode toggle (`setMode`), saved in the `bk-mode` cookie by `persistMode`.
- App CSS that only reads `--bk-*` tokens and uses logical properties, so `orbit` flips to RTL.
- Navigation and feature flags from the brand (presentation only, never authorization).
- All four brands side by side with `<BrandScope>` (container scope).

## No flash on reload

A single-page app has no server to render the right brand, so `vite.config.ts` writes it into
`index.html` at build time:

1. every brand's CSS in `<style data-bk>` (the provider adopts this element and keeps only the
   active brand's CSS once React starts);
2. a small inline script that sets `data-bk-brand`, `dir` and `lang` from `?brand=`, followed by
   `getModeScript()`, which sets `data-bk-mode` from the cookie or `prefers-color-scheme`.

The first paint is already correct; React then takes over without changing anything visible.
