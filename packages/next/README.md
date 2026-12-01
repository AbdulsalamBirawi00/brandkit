# @brandkit/next

Next.js App Router integration for BrandKit: resolve the brand per request from the hostname,
render its CSS and the no-flash mode script on the server, and set metadata per tenant.

```sh
pnpm add @brandkit/core @brandkit/react @brandkit/next
```

## 1. Create the resolver once

```ts
// src/brand/resolver.ts
import "server-only";
import { createBrandResolver, hostnameMap } from "@brandkit/next/server";
import { registry } from "./registry";

export const brandResolver = createBrandResolver({
  registry,
  resolveTenant: hostnameMap(
    { acme: "acme", nova: "nova", "pay.nova.example": "nova" },
    { subdomainOf: process.env.NODE_ENV === "production" ? "example.com" : "localhost" },
  ),
  onUnknownTenant: "notFound", // default: an unknown host never shows another tenant's brand
});
```

The resolver holds configuration only. Each call works from the request it receives, so
concurrent requests for different tenants never share state.

- `trustProxy: true` reads `x-forwarded-host` instead of `host`. Enable it only behind a proxy
  that overwrites that header.
- `loadBrand: (tenantId) => db.brands.find(tenantId)` loads brands at request time. Results are
  validated and their `id` must equal the tenant ID; registry brands can serve as parents. Wrap the
  loader in React `cache()` to share it within one request, and key any longer cache by tenant ID.

## 2. Root layout

```tsx
// app/layout.tsx
import { toClientBrand } from "@brandkit/core";
import {
  BrandModeScript,
  BrandStyles,
  COLOR_SCHEME_HINT,
  getBrandHtmlProps,
  getBrandMetadata,
  getBrandViewport,
  getInitialMode,
  MODE_COOKIE,
} from "@brandkit/next/server";
import { BrandProvider } from "@brandkit/next/client";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { brandResolver } from "@/brand/resolver";

// One resolution per request, however many components ask.
const getBrand = cache(async () => brandResolver.fromHeaders(await headers()));

export async function generateMetadata() {
  return getBrandMetadata(await getBrand());
}

export async function generateViewport() {
  return getBrandViewport(await getBrand());
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const brand = await getBrand();
  const mode = getInitialMode(
    brand,
    (await cookies()).get(MODE_COOKIE)?.value,
    (await headers()).get(COLOR_SCHEME_HINT), // sent by Chromium once createBrandProxy asks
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

- `getInitialMode` reads the `bk-mode` cookie, then the brand's `theme.defaultMode`. The server
  HTML already has the right `data-bk-mode` for `light` and `dark`. For `system`, Chromium
  browsers send the OS mode as a client hint once the proxy has asked for it (from the second
  request on); other requests get `light` in the HTML and the mode script corrects `<html>`
  before first paint.
- Passing `mode.preference` as `defaultMode` and `mode.resolved` as `initialResolvedMode` keeps
  the server render and hydration identical. Under `system` without a hint, output that depends
  on `resolvedMode` updates right after hydration; prefer CSS (`[data-bk-mode]`) or
  `<picture>` for mode-dependent images, as `BrandLogo` does.
- `BrandStyles` and `BrandModeScript` take a `nonce` for strict CSP.

## 3. Proxy: resolve once, 404 for unknown hosts

Next.js does not allow `notFound()` in a root layout, so stop unknown hosts in the proxy:

```ts
// src/proxy.ts (middleware.ts before Next 16)
import { createBrandProxy } from "@brandkit/next/server";
import { brandResolver } from "@/brand/resolver";

export const proxy = createBrandProxy(brandResolver);
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
```

- Unknown hosts get a plain, unbranded 404 (or your `onUnknownTenant` response).
- Known tenants continue with their ID in `x-brandkit-brand`. Any copy the client sent is
  removed first. Set `trustBrandHeader: true` on the resolver when the matcher covers every page;
  `fromHeaders` then skips the hostname lookup. `fromRequest` never trusts the header.
- With `loadBrand`, the proxy cannot check a tenant without loading it, so return `null` from
  `resolveTenant` for unknown hosts (for example, look the hostname up in a domains table).
- To build your own proxy, call `brandResolver.forwardHeaders(request)` and pass the result to
  `NextResponse.next({ request: { headers } })`.

## Next.js 15

`@brandkit/next` supports Next.js 15 and 16; CI runs the example's unit, Playwright and build
checks on both. On Next 15:

- Name the file `middleware.ts` and the export `middleware`; the code is otherwise the same:

  ```ts
  // src/middleware.ts
  export const middleware = createBrandProxy(brandResolver);
  ```

- With TypeScript 6, `import "./globals.css"` in the root layout needs a declaration, which Next
  16 ships but Next 15 does not. Add a `.d.ts` file to your project:

  ```ts
  declare module "*.css" {}
  ```
