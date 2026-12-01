import { BrandKitValidationError } from "@brandkit/core";
import { acme, fixtureRegistry, nova } from "@brandkit/core/fixtures";
import { describe, expect, it, vi } from "vitest";

import { hostnameMap } from "./hostname";
import { BRAND_HEADER, createBrandResolver } from "./resolver";
import type { BrandResolverOptions } from "./resolver";

const resolveTenant = hostnameMap(
  {
    acme: "acme",
    premium: "acme-premium",
    nova: "nova",
    orbit: "orbit",
    ghost: "ghost",
    bad: "Bad!",
  },
  { subdomainOf: "example.com" },
);

function create(options: Partial<BrandResolverOptions> = {}) {
  return createBrandResolver({ registry: fixtureRegistry, resolveTenant, ...options });
}

const request = (host: string, init: Record<string, string> = {}, path = "/dashboard") =>
  new Request(`https://${host}${path}`, { headers: { host, ...init } });

describe("createBrandResolver", () => {
  it("resolves by hostname from headers, requests and plain hostnames", async () => {
    const resolver = create();
    expect((await resolver.fromHeaders(new Headers({ host: "acme.example.com" }))).id).toBe("acme");
    expect((await resolver.fromRequest(request("nova.example.com"))).id).toBe("nova");
    expect((await resolver.fromHostname("Premium.Example.com:443")).id).toBe("acme-premium");
    expect((await resolver.fromHostname("premium.example.com")).lineage).toEqual([
      "acme",
      "acme-premium",
    ]);
  });

  it("passes hostname, pathname, headers and cookies to resolveTenant", async () => {
    const spy = vi.fn(() => "orbit");
    await create({ resolveTenant: spy }).fromRequest(
      request("x.example.com", {
        cookie: "a=1; tenant=or%62it; bad=%E0%A4%A; =x; noeq",
        "X-Test": "y",
      }),
    );
    expect(spy).toHaveBeenCalledWith({
      hostname: "x.example.com",
      pathname: "/dashboard",
      headers: expect.objectContaining({ host: "x.example.com", "x-test": "y" }) as unknown,
      cookies: { a: "1", tenant: "orbit", bad: "%E0%A4%A" },
    });
  });

  it("supports an async resolveTenant", async () => {
    const resolver = create({ resolveTenant: async () => Promise.resolve("nova") });
    expect((await resolver.fromHostname("anything")).id).toBe("nova");
  });

  describe("onUnknownTenant (G-12)", () => {
    it('defaults to "notFound", which calls Next\'s notFound()', async () => {
      const resolver = create();
      await expect(resolver.fromHostname("unknown.example.com")).rejects.toMatchObject({
        digest: expect.stringContaining("404") as unknown,
      });
      await expect(resolver.fromHostname("ghost.example.com")).rejects.toMatchObject({
        digest: expect.stringContaining("404") as unknown,
      });
    });

    it('"default" falls back to the registry default brand', async () => {
      const resolver = create({ onUnknownTenant: "default" });
      expect((await resolver.fromHostname("unknown.example.com")).id).toBe("acme");
      expect((await resolver.fromHostname("bad.example.com")).id).toBe("acme");
    });

    it('"throw" throws a BK_E_BRAND_NOT_FOUND error', async () => {
      const resolver = create({ onUnknownTenant: "throw" });
      await expect(resolver.fromHostname("unknown.example.com")).rejects.toMatchObject({
        code: "BK_E_BRAND_NOT_FOUND",
        message: 'No brand matches hostname "unknown.example.com".',
      });
      await expect(resolver.fromHostname("ghost.example.com")).rejects.toMatchObject({
        code: "BK_E_BRAND_NOT_FOUND",
        brandId: "ghost",
      });
    });

    it("never passes an invalid tenant ID to the registry or loader", async () => {
      const loadBrand = vi.fn();
      const resolver = create({ onUnknownTenant: "throw", loadBrand });
      await expect(resolver.fromHostname("bad.example.com")).rejects.toMatchObject({
        brandId: "Bad!",
      });
      expect(loadBrand).not.toHaveBeenCalled();
    });

    it("does not treat inherited object keys as tenants", async () => {
      const resolver = create({ resolveTenant: () => "constructor", onUnknownTenant: "throw" });
      await expect(resolver.fromHostname("x")).rejects.toMatchObject({ brandId: "constructor" });
    });
  });

  describe("trustProxy (P4-04)", () => {
    const headers = new Headers({ host: "internal", "x-forwarded-host": "nova.example.com" });

    it("ignores x-forwarded-host by default", async () => {
      await expect(create({ onUnknownTenant: "throw" }).fromHeaders(headers)).rejects.toThrow(
        /internal/,
      );
    });

    it("reads x-forwarded-host when enabled", async () => {
      expect((await create({ trustProxy: true }).fromHeaders(headers)).id).toBe("nova");
    });
  });

  describe("loadBrand (G-17)", () => {
    it("loads by tenant ID, validates, and inherits from registry brands", async () => {
      const loadBrand = vi.fn(async (tenantId: string) =>
        Promise.resolve(
          tenantId === "tenant-7"
            ? { id: "tenant-7", extends: "acme", company: { name: "Tenant Seven" } }
            : null,
        ),
      );
      const resolver = create({
        loadBrand,
        resolveTenant: hostnameMap(
          { seven: "tenant-7", acme: "acme" },
          { subdomainOf: "example.com" },
        ),
      });
      const brand = await resolver.fromHostname("seven.example.com");
      expect(brand).toMatchObject({ id: "tenant-7", lineage: ["acme", "tenant-7"] });
      expect(brand.company.name).toBe("Tenant Seven");
      expect(brand.theme.modes.light.colors?.primary).toBe(acme.theme.modes.light.colors.primary);
      expect(loadBrand).toHaveBeenCalledWith("tenant-7");

      // The loader is the tenant source: registry brands it does not return are unknown.
      await expect(resolver.fromHostname("acme.example.com")).rejects.toMatchObject({
        digest: expect.stringContaining("404") as unknown,
      });
    });

    it("works without a registry for standalone brands", async () => {
      const resolver = createBrandResolver({
        loadBrand: () => ({ ...nova }),
        resolveTenant: () => "nova",
      });
      expect((await resolver.fromHostname("x")).id).toBe("nova");
    });

    it("calls the loader on every resolution and never mixes tenants", async () => {
      let version = 0;
      const loadBrand = vi.fn((tenantId: string) => {
        version += 1;
        return { ...nova, id: tenantId, company: { name: `${tenantId} v${version}` } };
      });
      const resolver = createBrandResolver({
        loadBrand,
        resolveTenant: ({ hostname }) => hostname?.split(".")[0] ?? null,
      });
      expect((await resolver.fromHostname("one.example")).company.name).toBe("one v1");
      expect((await resolver.fromHostname("two.example")).company.name).toBe("two v2");
      expect((await resolver.fromHostname("one.example")).company.name).toBe("one v3");
      expect(loadBrand.mock.calls.map(([id]) => id)).toEqual(["one", "two", "one"]);
    });

    it("rejects invalid configs and mismatched IDs", async () => {
      const invalid = createBrandResolver({
        loadBrand: () => ({ id: "nova" }),
        resolveTenant: () => "nova",
      });
      await expect(invalid.fromHostname("x")).rejects.toBeInstanceOf(BrandKitValidationError);

      const mismatch = createBrandResolver({
        loadBrand: () => ({ ...nova }),
        resolveTenant: () => "acme",
      });
      await expect(mismatch.fromHostname("x")).rejects.toMatchObject({ code: "BK_E_ID_MISMATCH" });
    });

    it("treats undefined from the loader as unknown", async () => {
      const resolver = create({ loadBrand: () => undefined, onUnknownTenant: "default" });
      expect((await resolver.fromHostname("nova.example.com")).id).toBe("acme");
    });
  });

  it("rejects incomplete options", () => {
    expect(() => createBrandResolver({ resolveTenant })).toThrow(/registry, a loadBrand/);
    expect(() =>
      createBrandResolver({ loadBrand: () => null, resolveTenant, onUnknownTenant: "default" }),
    ).toThrow(/needs a registry/);
  });

  describe("proxy / middleware header (P4-07)", () => {
    it("forwardHeaders strips a spoofed copy and sets the resolved tenant", async () => {
      const resolver = create();
      const headers = await resolver.forwardHeaders(
        request("nova.example.com", { [BRAND_HEADER]: "acme", "x-other": "kept" }),
      );
      expect(headers.get(BRAND_HEADER)).toBe("nova");
      expect(headers.get("x-other")).toBe("kept");
    });

    it("forwardHeaders leaves unknown or invalid tenants unset", async () => {
      const resolver = create();
      for (const host of ["unknown.example.com", "bad.example.com", "ghost.example.com"]) {
        const headers = await resolver.forwardHeaders(request(host, { [BRAND_HEADER]: "acme" }));
        expect(headers.has(BRAND_HEADER)).toBe(false);
      }
    });

    it("fromHeaders uses the header only when trustBrandHeader is set", async () => {
      const spoofed = new Headers({ host: "nova.example.com", [BRAND_HEADER]: "acme" });
      expect((await create().fromHeaders(spoofed)).id).toBe("nova");

      const resolveSpy = vi.fn(resolveTenant);
      const trusted = create({ trustBrandHeader: true, resolveTenant: resolveSpy });
      expect((await trusted.fromHeaders(spoofed)).id).toBe("acme");
      expect(resolveSpy).not.toHaveBeenCalled();
      expect((await trusted.fromHeaders(new Headers({ host: "orbit.example.com" }))).id).toBe(
        "orbit",
      );
      await expect(
        create({ trustBrandHeader: true, onUnknownTenant: "throw" }).fromHeaders(
          new Headers({ host: "nova.example.com", [BRAND_HEADER]: "ghost" }),
        ),
      ).rejects.toMatchObject({ brandId: "ghost" });
    });

    it("fromRequest never trusts the header", async () => {
      const resolver = create({ trustBrandHeader: true });
      const brand = await resolver.fromRequest(
        request("nova.example.com", { [BRAND_HEADER]: "acme" }),
      );
      expect(brand.id).toBe("nova");
    });
  });
});
