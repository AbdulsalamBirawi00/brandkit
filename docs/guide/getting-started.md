# Getting started

In about ten minutes you will have two brands in one React or Next.js app, each with its own
name, logo, colors and dark theme, switching without a page reload (React) or by hostname
(Next.js).

::: tip Not on npm yet
BrandKit `0.1.0` is planned for January 2027. Until then, clone the
[repository](https://github.com/AbdulsalamBirawi00/brandkit), run `pnpm install && pnpm build`,
and try the examples in `examples/`.
:::

## 1. Install

::: code-group

```sh [React]
npm install @brandkit/core @brandkit/react @brandkit/themes
```

```sh [Next.js]
npm install @brandkit/core @brandkit/react @brandkit/next @brandkit/themes
```

:::

`@brandkit/themes` is optional: it gives you three ready-made themes to start from.

## 2. Define your brands

A brand is a plain object. `defineBrand` checks its shape in TypeScript, and
`defineBrandRegistry` collects your brands and names the default one.

```ts [src/brands.ts]
import { defineBrand, defineBrandRegistry } from "@brandkit/core";
import { corporateTheme, modernTheme, withColors } from "@brandkit/themes";

const acme = defineBrand({
  id: "acme",
  company: { name: "Acme Finance" },
  assets: { logo: "/brands/acme/logo.svg", logoDark: "/brands/acme/logo-dark.svg" },
  theme: corporateTheme,
  layout: {
    navigation: [
      { id: "home", label: "Home", href: "/" },
      { id: "cards", label: "Cards", href: "/cards", feature: "cards" },
    ],
  },
  features: { cards: true },
});

const nova = defineBrand({
  id: "nova",
  company: { name: "Nova Pay" },
  assets: { logo: "/brands/nova/logo.svg" },
  // A preset in your own colors; every other token stays the preset's.
  theme: withColors(modernTheme, { light: { primary: "#be185d" }, dark: { primary: "#f9a8d4" } }),
  layout: { sidebar: { enabled: false } },
});

export const registry = defineBrandRegistry({ defaultBrand: "acme", brands: { acme, nova } });

// Typed brand IDs and feature names in every hook and component.
declare module "@brandkit/react" {
  interface Register {
    registry: typeof registry;
  }
}
```

Brand IDs are lowercase letters, digits and `-`, and must equal their key in `brands`.

## 3a. React (Vite, Create React App, …)

Wrap the app in `BrandProvider`. It writes the active brand's CSS variables and its `lang`,
`dir` and `data-bk-mode` attributes on `<html>`, and remembers the color mode in a cookie.

```tsx [src/main.tsx]
import { BrandProvider } from "@brandkit/react";
import { createRoot } from "react-dom/client";

import { App } from "./App";
import { registry } from "./brands";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <BrandProvider registry={registry}>
    <App />
  </BrandProvider>,
);
```

Then read the brand anywhere:

```tsx [src/App.tsx]
import { BrandLogo, BrandNavigation, Feature, useBrand } from "@brandkit/react";

export function App() {
  const { brand, brandId, setBrand, resolvedMode, setMode } = useBrand();
  return (
    <>
      <header>
        <BrandLogo height={32} />
        <BrandNavigation aria-label="Main" currentPath={window.location.pathname} />
      </header>
      <main>
        <h1>Welcome to {brand.company.name}</h1>
        <Feature name="cards">
          <p>Only brands with the cards feature see this.</p>
        </Feature>
        <button onClick={() => setBrand(brandId === "acme" ? "nova" : "acme")}>Switch brand</button>
        <button onClick={() => setMode(resolvedMode === "dark" ? "light" : "dark")}>
          Toggle dark mode
        </button>
      </main>
    </>
  );
}
```

## 3b. Next.js (App Router)

In Next.js the server picks the brand for each request, usually from the hostname, so the first
HTML already has the right CSS, `lang`, `dir` and color mode: no flash and no hydration warning.

**The resolver**, created once:

```ts [src/brand/resolver.ts]
import "server-only";

import { createBrandResolver, hostnameMap } from "@brandkit/next/server";
import { headers } from "next/headers";
import { cache } from "react";

import { registry } from "@/brands";

export const brandResolver = createBrandResolver({
  registry,
  // acme.localhost → acme, nova.localhost → nova; acme.example.com in production.
  resolveTenant: hostnameMap({ acme: "acme", nova: "nova" }, { subdomainOf: "localhost" }),
  onUnknownTenant: "notFound",
  trustBrandHeader: true,
});

/** The current request's brand, resolved once per request. */
export const getBrand = cache(async () => brandResolver.fromHeaders(await headers()));
```

**The proxy** (`middleware.ts` on Next 15) answers unknown hosts with a 404 and passes the brand
ID to your layouts in a header it controls:

```ts [src/proxy.ts]
import { createBrandProxy } from "@brandkit/next/server";

import { brandResolver } from "@/brand/resolver";

export const proxy = createBrandProxy(brandResolver);

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
```

**The root layout** renders the brand on the server and hands a client-safe copy to React:

```tsx [src/app/layout.tsx]
import { toClientBrand } from "@brandkit/core";
import { BrandProvider } from "@brandkit/next/client";
import {
  BrandModeScript,
  BrandStyles,
  COLOR_SCHEME_HINT,
  getBrandHtmlProps,
  getBrandMetadata,
  getInitialMode,
  MODE_COOKIE,
} from "@brandkit/next/server";
import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";

import { getBrand } from "@/brand/resolver";

export async function generateMetadata() {
  return getBrandMetadata(await getBrand());
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const brand = await getBrand();
  const mode = getInitialMode(
    brand,
    (await cookies()).get(MODE_COOKIE)?.value,
    (await headers()).get(COLOR_SCHEME_HINT),
  );
  return (
    <html {...getBrandHtmlProps(brand, mode.resolved)}>
      <head>
        <BrandModeScript defaultMode={brand.theme.defaultMode} />
        <BrandStyles brand={brand} />
      </head>
      <body>
        <BrandProvider
          initialBrand={toClientBrand(brand)}
          defaultMode={mode.preference}
          initialResolvedMode={mode.resolved}
        >
          {children}
        </BrandProvider>
      </body>
    </html>
  );
}
```

Run `next dev` and open `http://acme.localhost:3000` and `http://nova.localhost:3000`. Browsers
resolve `*.localhost` to your machine, so there is nothing to configure. For real domains, see
[Deployment](../deployment).

## 4. Style with the brand's tokens

Every theme value becomes a CSS variable on `<html>`, for the current color mode:

```css [src/styles.css]
body {
  background: var(--bk-color-background);
  color: var(--bk-color-foreground);
  font-family: var(--bk-font-family);
}
.button {
  background: var(--bk-color-primary);
  color: var(--bk-color-on-primary); /* derived for contrast when the brand leaves it out */
  border-radius: var(--bk-radius-md);
}
```

Using Tailwind CSS v4? One import maps the tokens to utilities such as `bg-primary`,
`text-muted-foreground`, `rounded-lg` and `dark:`:

```css
@import "tailwindcss";
@import "@brandkit/themes/tailwind.css";
```

The full list of variables is in [Theme tokens](../tokens).

## Next steps

- The [examples](https://github.com/AbdulsalamBirawi00/brandkit/tree/main/examples): a Vite app,
  a Next.js App Router app, and the flagship multi-tenant dashboard with an Arabic,
  right-to-left tenant and Tailwind CSS.
- [Deployment](../deployment): hostnames, proxies and caching in production.
- [Error codes](../reference/errors): what each `BK_E_*` error means and how to fix it.
