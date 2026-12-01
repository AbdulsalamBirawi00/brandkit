# BrandKit · Next.js App Router example

One app, four tenants, chosen by hostname on the server. Every page arrives with the right brand
CSS, `dir`, `lang` and color mode already in the HTML, so there is no flash and no hydration warning.

```bash
pnpm install
pnpm --filter @brandkit/core --filter @brandkit/react --filter @brandkit/next build
pnpm --filter @brandkit/example-next-app-router dev
```

| URL                           | Brand                                                 |
| ----------------------------- | ----------------------------------------------------- |
| http://acme.localhost:3140    | `acme`: sidebar at the start, footer, split login     |
| http://premium.localhost:3140 | `acme-premium`: extends acme, dark by default         |
| http://nova.localhost:3140    | `nova`: top navigation, no dark theme, centered login |
| http://orbit.localhost:3140   | `orbit`: Arabic, right-to-left, minimal login         |
| http://localhost:3140         | default brand (`acme`)                                |
| http://other.localhost:3140   | 404: unknown hosts never show another tenant          |

Browsers resolve `*.localhost` to your machine, so no `/etc/hosts` changes are needed.

## How it fits together

- `src/brand/resolver.ts` creates the resolver once (`hostnameMap` with `subdomainOf: "localhost"`)
  and wraps `fromHeaders` in React `cache()`, so each request resolves its brand once.
- `src/proxy.ts` uses `createBrandProxy`: unknown hosts get a plain 404 before any layout runs
  (Next.js does not allow `notFound()` in a root layout), and known tenants continue with their ID
  in `x-brandkit-brand` (any copy sent by the client is removed first).
- `src/app/layout.tsx` renders `<html>` with `getBrandHtmlProps`, the mode from the `bk-mode`
  cookie (`getInitialMode`), `<BrandModeScript>` and `<BrandStyles>`, and wraps the app in
  `BrandProvider` with the client-safe brand (`toClientBrand`).
- `generateMetadata` / `generateViewport` set the title template, favicon and theme color per tenant.
- `src/app/(app)/layout.tsx` builds the shell on the server from `getBrandLayout`; navigation
  uses Next's `<Link>` and marks the current route.

See [docs/deployment.md](../../docs/deployment.md) for hostnames in production.
