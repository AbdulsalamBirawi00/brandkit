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
import { cookies, headers } from "next/headers";
import { toClientBrand } from "@brandkit/core";
import {
  BrandModeScript,
  BrandStyles,
  getBrandMetadata,
  getBrandViewport,
} from "@brandkit/next/server";
import { BrandProvider } from "@brandkit/next/client";
import { brandResolver } from "@/brand/resolver";

export async function generateMetadata() {
  return getBrandMetadata(await brandResolver.fromHeaders(await headers()));
}

export async function generateViewport() {
  return getBrandViewport(await brandResolver.fromHeaders(await headers()));
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const brand = await brandResolver.fromHeaders(await headers());
  const saved = (await cookies()).get("bk-mode")?.value;
  const mode = saved === "dark" || saved === "light" ? saved : (brand.theme.defaultMode ?? "light");

  return (
    <html
      lang={brand.locale?.lang ?? "en"}
      dir={brand.locale?.dir ?? "ltr"}
      data-bk-brand={brand.id}
      data-bk-mode={mode}
      suppressHydrationWarning
    >
      <head>
        <BrandModeScript />
        <BrandStyles brand={brand} />
      </head>
      <body>
        <BrandProvider initialBrand={toClientBrand(brand)}>{children}</BrandProvider>
      </body>
    </html>
  );
}
```

`BrandStyles` and `BrandModeScript` take a `nonce` for strict CSP.

## 3. Optional: resolve once in the proxy (middleware)

```ts
// proxy.ts (middleware.ts before Next 16)
import { NextResponse } from "next/server";
import { brandResolver } from "@/brand/resolver";

export async function proxy(request: Request) {
  return NextResponse.next({ request: { headers: await brandResolver.forwardHeaders(request) } });
}
```

`forwardHeaders` always removes an incoming `x-brandkit-brand` header, then sets it to the tenant
ID it resolved. Turn on `trustBrandHeader: true` in the resolver only when the proxy runs on every
route that renders a brand; `fromHeaders` then skips the hostname lookup. `fromRequest` never
trusts the header.
