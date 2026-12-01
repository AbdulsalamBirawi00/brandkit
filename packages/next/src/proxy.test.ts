import { fixtureRegistry } from "@brandkit/core/fixtures";
import { describe, expect, it } from "vitest";

import { hostnameMap } from "./hostname";
import { createBrandProxy } from "./proxy";
import { BRAND_HEADER, createBrandResolver } from "./resolver";

const resolver = createBrandResolver({
  registry: fixtureRegistry,
  resolveTenant: hostnameMap(
    { acme: "acme", nova: "nova", ghost: "ghost" },
    { subdomainOf: "example.com" },
  ),
});

const request = (host: string, headers: Record<string, string> = {}) =>
  new Request(`https://${host}/page`, { headers: { host, ...headers } });

describe("createBrandProxy", () => {
  it("forwards known tenants with the brand header, replacing spoofed copies", async () => {
    const response = await createBrandProxy(resolver)(
      request("nova.example.com", { [BRAND_HEADER]: "acme" }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get(`x-middleware-request-${BRAND_HEADER}`)).toBe("nova");
  });

  it("asks for the color-scheme client hint, unless turned off", async () => {
    const response = await createBrandProxy(resolver)(request("nova.example.com"));
    expect(response.headers.get("accept-ch")).toBe("Sec-CH-Prefers-Color-Scheme");
    expect(response.headers.get("critical-ch")).toBe("Sec-CH-Prefers-Color-Scheme");
    expect(response.headers.get("vary")).toContain("Sec-CH-Prefers-Color-Scheme");

    const off = await createBrandProxy(resolver, { colorSchemeHint: false })(
      request("nova.example.com"),
    );
    expect(off.headers.has("accept-ch")).toBe(false);
  });

  it("answers unknown hosts and unregistered tenants with an unbranded 404", async () => {
    const proxy = createBrandProxy(resolver);
    for (const host of ["unknown.example.com", "ghost.example.com"]) {
      const response = await proxy(request(host, { [BRAND_HEADER]: "acme" }));
      expect(response.status).toBe(404);
      expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
      const body = await response.text();
      expect(body).toContain("Unknown site");
      expect(body).not.toMatch(/acme|nova/i);
    }
  });

  it("uses a custom unknown-tenant response", async () => {
    const proxy = createBrandProxy(resolver, {
      onUnknownTenant: (req) => Response.redirect(new URL("https://example.com/", req.url), 307),
    });
    const response = await proxy(request("unknown.example.com"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://example.com/");
  });

  it("lets every valid tenant through when brands are loaded at request time", async () => {
    const loading = createBrandResolver({
      loadBrand: () => null,
      resolveTenant: () => "maybe-tenant",
    });
    const response = await createBrandProxy(loading)(request("x.example.com"));
    expect(response.headers.get(`x-middleware-request-${BRAND_HEADER}`)).toBe("maybe-tenant");
  });
});
