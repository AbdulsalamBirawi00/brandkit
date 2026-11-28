import { afterEach, describe, expect, it, vi } from "vitest";

import { CLIENT_BRAND_WARN_BYTES, toClientBrand } from "./client";
import { fixtureRegistry } from "./fixtures";
import { resolveBrand } from "./resolve";
import type { ResolvedBrand } from "./types";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("toClientBrand (P1-23, G-18)", () => {
  it("drops server-only metadata keys and keeps the rest", () => {
    const acme = resolveBrand(fixtureRegistry, "acme");
    expect(acme.metadata).toHaveProperty("_crmId");
    const client = toClientBrand(acme);
    expect(client.metadata).toEqual({ plan: "business", region: "eu" });
    expect(client.company).toEqual(acme.company);
    expect(client.lineage).toEqual(["acme"]);
  });

  it("returns a frozen copy that shares nothing and survives structuredClone and JSON", () => {
    const acme = resolveBrand(fixtureRegistry, "acme");
    const client = toClientBrand(acme);
    expect(client).not.toBe(acme);
    expect(client.theme).not.toBe(acme.theme);
    expect(Object.isFrozen(client.theme.modes.light)).toBe(true);
    expect(structuredClone(client)).toEqual(client);
    expect(JSON.parse(JSON.stringify(client))).toEqual(client);
  });

  it("leaves brands without metadata alone", () => {
    const orbit = resolveBrand(fixtureRegistry, "orbit");
    expect(toClientBrand(orbit).metadata).toBeUndefined();
  });

  it("warns once per brand when the payload is over 32 kB", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const big = {
      ...resolveBrand(fixtureRegistry, "nova"),
      company: { name: "ن".repeat(CLIENT_BRAND_WARN_BYTES / 2) },
    } as ResolvedBrand;
    toClientBrand(big);
    toClientBrand(big);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]?.[0]).toMatch(
      /^\[BrandKit\] Client payload for brand "nova" is 3\d kB/,
    );

    toClientBrand(resolveBrand(fixtureRegistry, "nova"));
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("counts UTF-8 bytes, including 4-byte characters", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const emoji = {
      ...resolveBrand(fixtureRegistry, "nova"),
      company: { name: "🙂".repeat(CLIENT_BRAND_WARN_BYTES / 4) },
    } as ResolvedBrand;
    toClientBrand(emoji);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
