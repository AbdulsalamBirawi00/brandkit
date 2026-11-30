import { fixtureRegistry } from "@brandkit/core/fixtures";

/** The four BrandKit test brands: acme, acme-premium (extends acme), nova and orbit (RTL). */
export const registry = fixtureRegistry;

// Typed brand IDs and feature keys in every hook (A-07).
declare module "@brandkit/react" {
  interface Register {
    registry: typeof registry;
  }
}

/** Brand from `?brand=`, falling back to the registry default. */
export function getBrandFromUrl(): keyof typeof registry.brands {
  const id = new URLSearchParams(window.location.search).get("brand");
  return id !== null && Object.hasOwn(registry.brands, id)
    ? (id as keyof typeof registry.brands)
    : registry.defaultBrand;
}

/** Keeps `?brand=` in sync so a reload shows the same brand. */
export function setBrandInUrl(id: string): void {
  const url = new URL(window.location.href);
  url.searchParams.set("brand", id);
  window.history.replaceState(null, "", url);
}

export type Page = "app" | "login";

/** Page from `?page=`; the example has no router. */
export function getPageFromUrl(): Page {
  return new URLSearchParams(window.location.search).get("page") === "login" ? "login" : "app";
}

export function setPageInUrl(page: Page): void {
  const url = new URL(window.location.href);
  if (page === "app") url.searchParams.delete("page");
  else url.searchParams.set("page", page);
  window.history.replaceState(null, "", url);
}
