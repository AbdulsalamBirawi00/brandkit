/**
 * Shared test and example brands (P1-28): `acme`, `acme-premium` (extends `acme`), `nova`
 * (no dark theme, no sidebar) and `orbit` (Arabic, right-to-left).
 *
 * Published as `@brandkit/core/fixtures` for tests and examples only; not part of the runtime API.
 */
import { defineBrandRegistry } from "../registry";

import { acme } from "./acme";
import { acmePremium } from "./acme-premium";
import { nova } from "./nova";
import { orbit } from "./orbit";

export { acme, acmePremium, nova, orbit };

export const fixtureRegistry = defineBrandRegistry({
  defaultBrand: "acme",
  brands: {
    acme,
    "acme-premium": acmePremium,
    nova,
    orbit,
  },
});
