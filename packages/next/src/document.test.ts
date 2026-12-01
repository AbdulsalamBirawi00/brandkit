import { resolveBrand } from "@brandkit/core";
import { fixtureRegistry } from "@brandkit/core/fixtures";
import { describe, expect, it } from "vitest";

import { getBrandHtmlProps, getInitialMode } from "./document";

const acme = resolveBrand(fixtureRegistry, "acme");
const premium = resolveBrand(fixtureRegistry, "acme-premium");
const nova = resolveBrand(fixtureRegistry, "nova");
const orbit = resolveBrand(fixtureRegistry, "orbit");

describe("getInitialMode", () => {
  it("uses a valid cookie first", () => {
    expect(getInitialMode(acme, "dark")).toEqual({ preference: "dark", resolved: "dark" });
    expect(getInitialMode(premium, "light")).toEqual({ preference: "light", resolved: "light" });
    expect(getInitialMode(premium, "system")).toEqual({ preference: "system", resolved: "light" });
  });

  it("falls back to the brand default, then system", () => {
    expect(getInitialMode(premium, undefined)).toEqual({ preference: "dark", resolved: "dark" });
    expect(getInitialMode(acme, "bogus")).toEqual({ preference: "light", resolved: "light" });
    const noDefault = { theme: { ...acme.theme, defaultMode: undefined } };
    expect(getInitialMode(noDefault, null)).toEqual({ preference: "system", resolved: "light" });
  });

  it("uses the color-scheme client hint under the system preference", () => {
    expect(getInitialMode(acme, "system", "dark")).toEqual({
      preference: "system",
      resolved: "dark",
    });
    expect(getInitialMode(acme, "system", "light")).toEqual({
      preference: "system",
      resolved: "light",
    });
    expect(getInitialMode(acme, "light", "dark").resolved).toBe("light");
    expect(getInitialMode(nova, "system", "dark").resolved).toBe("light");
  });

  it("renders light for brands without a dark theme", () => {
    expect(getInitialMode(nova, "dark")).toEqual({ preference: "dark", resolved: "light" });
  });
});

describe("getBrandHtmlProps", () => {
  it("returns lang, dir and BrandKit attributes", () => {
    expect(getBrandHtmlProps(orbit, "dark")).toEqual({
      lang: orbit.locale?.lang,
      dir: "rtl",
      "data-bk-brand": "orbit",
      "data-bk-mode": "dark",
      suppressHydrationWarning: true,
    });
  });

  it("falls back to ltr and the given language", () => {
    const bare = { id: "bare", locale: undefined };
    expect(getBrandHtmlProps(bare, "light", "de")).toMatchObject({ lang: "de", dir: "ltr" });
    expect(getBrandHtmlProps(bare, "light").lang).toBe("en");
  });
});
