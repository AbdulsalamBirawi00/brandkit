/**
 * Brand source for `@brandkit/next` (P8-14): brands come from the control plane instead of a
 * registry or your own database.
 *
 * ```ts
 * const platform = createPlatformClient({ url, token }); // token with runtime:resolve only
 * export const brands = createBrandResolver(platformBrandSource(platform));
 * ```
 *
 * `resolveTenant` maps the request's hostname to the customer ID; `loadBrand` returns that
 * customer's client-safe brand. Both use the client's cache, and resolving a hostname also fills
 * the by-ID entry, so a new tenant costs one request, not two.
 */
import type { BrandId, BrandResolutionInput } from "@brandkit/core";

import type { PlatformClient } from "./client";

export interface PlatformBrandSource {
  resolveTenant: (input: BrandResolutionInput) => Promise<BrandId | null>;
  loadBrand: (tenantId: BrandId) => Promise<unknown>;
}

export function platformBrandSource(
  client: Pick<PlatformClient, "resolveHost" | "getCustomer">,
): PlatformBrandSource {
  return {
    async resolveTenant(input) {
      if (input.hostname === undefined) return null;
      const resolution = await client.resolveHost(input.hostname);
      return resolution?.customer.id ?? null;
    },
    async loadBrand(tenantId) {
      const resolution = await client.getCustomer(tenantId);
      return resolution?.brand ?? null;
    },
  };
}
