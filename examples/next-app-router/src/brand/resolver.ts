import "server-only";

import { createBrandResolver, hostnameMap } from "@brandkit/next/server";
import { headers } from "next/headers";
import { cache } from "react";

import { registry, TENANT_HOSTS } from "./registry";

/** Created once. Holds configuration only, never request data. */
export const brandResolver = createBrandResolver({
  registry,
  resolveTenant: hostnameMap(TENANT_HOSTS, { subdomainOf: "localhost" }),
  // An unknown host gets a 404, never another tenant's brand.
  onUnknownTenant: "notFound",
  // src/proxy.ts sets x-brandkit-brand on every page request (and strips client copies).
  trustBrandHeader: true,
});

/** The current request's brand, resolved once per request however many components ask. */
export const getBrand = cache(async () => brandResolver.fromHeaders(await headers()));
