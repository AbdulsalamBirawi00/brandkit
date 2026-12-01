import { defineBrand, defineBrandRegistry } from "@brandkit/core";
import { fixtureRegistry } from "@brandkit/core/fixtures";
import { modernTheme, withColors } from "@brandkit/themes";

/** A brand built from a ready-made theme (@brandkit/themes) in its own primary color. */
const studio = defineBrand({
  id: "studio",
  company: { name: "Studio" },
  theme: withColors(modernTheme, { light: { primary: "#0e7490" }, dark: { primary: "#67e8f9" } }),
  layout: { sidebar: { enabled: false } },
  login: { subtitle: "Built on the modern preset." },
});

/**
 * The four BrandKit test brands (acme, acme-premium extends acme, nova, orbit in RTL) and
 * `studio`, which uses a preset theme.
 */
export const registry = defineBrandRegistry({
  defaultBrand: fixtureRegistry.defaultBrand,
  brands: { ...fixtureRegistry.brands, studio },
});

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
