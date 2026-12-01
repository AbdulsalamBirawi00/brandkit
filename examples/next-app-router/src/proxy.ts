import { createBrandProxy } from "@brandkit/next/server";

import { brandResolver } from "@/brand/resolver";

/**
 * Resolves the tenant once per request (P4-07). Unknown hosts get a plain 404 here, because
 * Next.js does not allow notFound() in the root layout; known tenants reach the layout with
 * their ID in a trusted header (client-sent copies are removed).
 */
export const proxy = createBrandProxy(brandResolver);

export const config = {
  // Every page; static files do not need a brand.
  matcher: ["/((?!_next/static|_next/image|brands/|favicon.ico).*)"],
};
