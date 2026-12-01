# BrandKit flagship · multi-tenant fintech dashboard

One Next.js App Router codebase, three fictional banks. Each tenant is a config file: no tenant
has its own component, page or stylesheet.

```bash
pnpm install
pnpm --filter "@brandkit/example-multi-tenant-saas^..." build
pnpm --filter @brandkit/example-multi-tenant-saas dev
```

| URL                         | Tenant                                                                                            |
| --------------------------- | ------------------------------------------------------------------------------------------------- |
| http://acme.localhost:3150  | **Acme Finance**: corporate preset in navy, sidebar at the start, footer, split login, light      |
| http://nova.localhost:3150  | **Nova Pay**: modern preset in magenta, top navigation only, centered login, dark by default      |
| http://orbit.localhost:3150 | **Orbit Bank**: Arabic, right-to-left, minimal preset in green, sidebar at the end, minimal login |
| http://other.localhost:3150 | 404: unknown hosts never show another tenant                                                      |

Browsers resolve `*.localhost` to your machine, so no `/etc/hosts` changes are needed. In
development, the **BrandKit** button in the corner opens the devtools: switch tenant on the same
path, switch color mode, and see the active brand's layout, features and color tokens.

## What differs per tenant

| Checklist    | Acme Finance               | Nova Pay                     | Orbit Bank                        |
| ------------ | -------------------------- | ---------------------------- | --------------------------------- |
| Logo         | navy mark, light and dark  | magenta star, light and dark | green orbit, light and dark       |
| Palette      | `corporateTheme` + navy    | `modernTheme` + magenta      | `minimalTheme` + green            |
| Font         | Segoe UI / Roboto stack    | Inter / Plus Jakarta Sans    | IBM Plex Sans Arabic stack        |
| Dark theme   | yes, light by default      | yes, dark by default         | yes, light by default             |
| Navigation   | sidebar with icons         | top bar, pill links          | sidebar at the end, Arabic labels |
| Modules      | payments, cards, analytics | payments, cards              | payments, analytics               |
| Login        | split, with a photo        | centered card                | minimal                           |
| Layout       | sticky header, footer      | no sidebar, no footer        | RTL, sticky header, footer        |
| Money, dates | USD, `en-US`               | GBP, `en-GB`                 | SAR, `ar-SA` (Arabic digits)      |

## How it fits together

- `src/brand/tenants/*.ts`: one `defineBrand` per tenant, each starting from a
  `@brandkit/themes` preset with `withColors`. `metadata.currency` drives number formatting.
- `src/brand/resolver.ts` and `src/proxy.ts`: hostname → tenant once per request; unknown hosts
  get a 404 in the proxy (same as the `next-app-router` example).
- `src/app/globals.css`: Tailwind CSS v4 plus `@brandkit/themes/tailwind.css`, so `bg-primary`,
  `text-muted-foreground`, `rounded-lg`, `shadow-card` and `dark:` follow the tenant.
  `@brandkit/ui` is imported into the `components` layer so utilities win over it.
- `src/app/(app)/layout.tsx`: one shell for every tenant. `BrandLayout` places the sidebar
  (start, end or none) and the footer from the config; `BrandNavigation` lists only the
  tenant's modules.
- `src/lib/modules.ts`: `requireModule("cards")` returns a 404 when the tenant lacks the feature.
  **UI only:** brand features are presentation config. The backend must check the tenant's plan
  and the user's permissions on every payments, cards and analytics request.
- `src/lib/copy.ts`: the app's own strings in English and Arabic, picked by the brand's language.
  BrandKit brands the app; translating it stays the app's job.
- `src/components/devtools.tsx`: `<BrandKitDevtools />`, rendered by the root layout only when
  `NODE_ENV` is `development`.

## Tests

```bash
pnpm --filter @brandkit/example-multi-tenant-saas test:e2e
```

Playwright starts `next dev` on port 3151 and checks each tenant's server HTML (`lang`, `dir`,
mode, title, formatted money), its layout, navigation and gated modules (404s included), that
Tailwind utilities read the tenant's tokens, the devtools, hydration warnings, and axe (WCAG 2.1
A/AA) on every tenant, page and color mode with zero violations allowed.
