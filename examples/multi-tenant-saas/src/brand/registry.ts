import { defineBrandRegistry } from "@brandkit/core";

import { acme } from "./tenants/acme";
import { nova } from "./tenants/nova";
import { orbit } from "./tenants/orbit";

/** The three flagship tenants (D-18). Each one is only configuration: no tenant has its own code. */
export const registry = defineBrandRegistry({
  defaultBrand: "acme",
  brands: { acme, nova, orbit },
});

// Typed brand IDs and feature keys in every hook (A-07).
declare module "@brandkit/react" {
  interface Register {
    registry: typeof registry;
  }
}

export type TenantId = keyof typeof registry.brands;
export type ModuleKey = "payments" | "cards" | "analytics";

/** Subdomain label → tenant. Plain `localhost` shows the default tenant. */
export const TENANT_HOSTS = {
  localhost: "acme",
  acme: "acme",
  nova: "nova",
  orbit: "orbit",
} as const satisfies Record<string, TenantId>;

/** Hostname label for each tenant, for links between them (devtools, tests). */
export const TENANT_LABELS = ["acme", "nova", "orbit"] as const satisfies readonly TenantId[];
