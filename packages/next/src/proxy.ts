/**
 * Ready-made Next.js proxy (middleware) for brand resolution (P4-07, G-12).
 *
 * Next.js does not allow `notFound()` in a root layout, so unknown hosts must be stopped here:
 * they get a 404 before any layout runs. Known tenants continue with the tenant ID in
 * {@link BRAND_HEADER} (incoming copies are always removed).
 */
import { NextResponse } from "next/server";

import { BRAND_HEADER } from "./resolver";
import type { BrandResolverInstance } from "./resolver";

export interface BrandProxyOptions {
  /** Response for hosts that match no tenant. Default: a plain, unbranded 404 page. */
  onUnknownTenant?: (request: Request) => Response | Promise<Response>;
  /**
   * Ask Chromium browsers for the OS color scheme (`Accept-CH` / `Critical-CH`
   * `Sec-CH-Prefers-Color-Scheme`), so pages under the `"system"` preference render in the
   * right mode on the server (D-76). Browsers send it from the request after the first one
   * that asked; the first visit renders light and the client corrects it. Default `true`.
   */
  colorSchemeHint?: boolean;
}

const HINT_HEADER = "Sec-CH-Prefers-Color-Scheme";

const UNKNOWN_TENANT_HTML =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Unknown site</title>' +
  '<meta name="robots" content="noindex"></head><body><h1>Unknown site</h1>' +
  "<p>This address is not connected to any tenant.</p></body></html>";

function unknownTenantResponse(): Response {
  return new Response(UNKNOWN_TENANT_HTML, {
    status: 404,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

/**
 * Creates the `proxy` function for `src/proxy.ts` (or `middleware.ts` before Next 16):
 *
 * ```ts
 * export const proxy = createBrandProxy(brandResolver);
 * ```
 *
 * Pair it with `trustBrandHeader: true` on the resolver when its `matcher` covers every page.
 */
export function createBrandProxy(
  resolver: Pick<BrandResolverInstance, "forwardHeaders">,
  options: BrandProxyOptions = {},
): (request: Request) => Promise<Response> {
  const { onUnknownTenant, colorSchemeHint = true } = options;
  return async (request) => {
    const headers = await resolver.forwardHeaders(request);
    if (!headers.has(BRAND_HEADER)) {
      return onUnknownTenant === undefined ? unknownTenantResponse() : onUnknownTenant(request);
    }
    const response = NextResponse.next({ request: { headers } });
    if (colorSchemeHint) {
      response.headers.set("Accept-CH", HINT_HEADER);
      // Lets the browser retry a request that lacked the hint (honored by some Chromium builds).
      response.headers.set("Critical-CH", HINT_HEADER);
      response.headers.append("Vary", HINT_HEADER);
    }
    return response;
  };
}
