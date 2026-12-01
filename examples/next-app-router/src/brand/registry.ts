import { fixtureRegistry } from "@brandkit/core/fixtures";

/** The four BrandKit test brands: acme, acme-premium (extends acme), nova and orbit (RTL). */
export const registry = fixtureRegistry;

// Typed brand IDs and feature keys in every hook (A-07).
declare module "@brandkit/react" {
  interface Register {
    registry: typeof registry;
  }
}

/** Subdomain label → brand ID. Plain `localhost` shows the default brand. */
export const TENANT_HOSTS = {
  localhost: "acme",
  acme: "acme",
  premium: "acme-premium",
  nova: "nova",
  orbit: "orbit",
} as const;
