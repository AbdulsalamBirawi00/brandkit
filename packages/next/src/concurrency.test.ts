/**
 * P4-11: interleaved requests for different tenants never get each other's brand.
 */
import { fixtureRegistry } from "@brandkit/core/fixtures";
import { describe, expect, it } from "vitest";

import { hostnameMap } from "./hostname";
import { createBrandResolver } from "./resolver";

const TENANTS = ["acme", "acme-premium", "nova", "orbit"] as const;
const COMPANY: Record<string, string> = {
  acme: "Acme Finance",
  "acme-premium": "Acme Premium",
  nova: "Nova Pay",
  orbit: "بنك أوربت",
};

/** Deterministic pseudo-random delays so requests finish out of order. */
function delays(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state % 7;
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("concurrent mixed-tenant requests", () => {
  it.each([
    ["registry", false],
    ["async loader", true],
  ])("resolves 400 interleaved requests with no mismatches (%s)", async (_name, useLoader) => {
    const nextDelay = delays(42);
    const tenantFor = hostnameMap(Object.fromEntries(TENANTS.map((id) => [id, id])), {
      subdomainOf: "example.com",
    });
    const resolver = createBrandResolver({
      registry: fixtureRegistry,
      ...(useLoader
        ? {
            loadBrand: async (tenantId: string) => {
              await sleep(nextDelay());
              return fixtureRegistry.brands[tenantId as keyof typeof fixtureRegistry.brands];
            },
          }
        : {}),
      resolveTenant: async (input) => {
        await sleep(nextDelay());
        return tenantFor(input);
      },
      onUnknownTenant: "throw",
    });

    const expected = Array.from(
      { length: 400 },
      (_, index) => TENANTS[(index * 7) % TENANTS.length] ?? "acme",
    );
    const results = await Promise.all(
      expected.map((tenant, index) =>
        index % 2 === 0
          ? resolver.fromRequest(
              new Request(`https://${tenant}.example.com/`, {
                headers: { host: `${tenant}.example.com` },
              }),
            )
          : resolver.fromHeaders(new Headers({ host: `${tenant}.example.com` })),
      ),
    );

    const mismatches = results.filter((brand, index) => brand.id !== expected[index]);
    expect(mismatches).toEqual([]);
    for (const brand of results) expect(brand.company.name).toBe(COMPANY[brand.id]);
  });
});
