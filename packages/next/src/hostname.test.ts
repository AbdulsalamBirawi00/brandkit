import { describe, expect, it } from "vitest";

import { hostnameMap, normalizeHostname, readHostname } from "./hostname";

describe("normalizeHostname", () => {
  it.each([
    ["Acme.Example.COM", "acme.example.com"],
    ["acme.example.com:3000", "acme.example.com"],
    ["acme.example.com.", "acme.example.com"],
    ["  acme.localhost:3000  ", "acme.localhost"],
    ["bücher.example", "xn--bcher-kva.example"],
    ["[::1]:3000", "[::1]"],
    ["127.0.0.1:80", "127.0.0.1"],
  ])("normalizes %s", (input, expected) => {
    expect(normalizeHostname(input)).toBe(expected);
  });

  it.each([
    "",
    "   ",
    "evil.com@acme.example.com",
    "acme.example.com/path",
    "acme.example.com?x",
    "acme.example.com#x",
    "acme.example.com\\x",
    "ac%6De.example.com",
    "a.example.com, b.example.com",
    "acme example.com",
    "[::1",
    `${"a".repeat(300)}.com`,
  ])("rejects %j", (input) => {
    expect(normalizeHostname(input)).toBe("");
  });
});

describe("readHostname", () => {
  const headers = new Headers({
    host: "internal:8080",
    "x-forwarded-host": "Acme.Example.com, proxy.internal",
  });

  it("ignores x-forwarded-host unless the proxy is trusted", () => {
    expect(readHostname(headers, false)).toBe("internal");
    expect(readHostname(headers, true)).toBe("acme.example.com");
  });

  it("falls back to host when the forwarded header is missing or empty", () => {
    expect(readHostname(new Headers({ host: "nova.example" }), true)).toBe("nova.example");
    expect(readHostname(new Headers({ host: "nova.example", "x-forwarded-host": " " }), true)).toBe(
      "nova.example",
    );
    expect(readHostname(new Headers(), false)).toBe("");
  });
});

describe("hostnameMap", () => {
  it("matches normalized full hostnames", () => {
    const resolve = hostnameMap({ "Acme.Example.com": "acme", "nova.example:443": "nova" });
    expect(resolve({ hostname: "acme.example.com" })).toBe("acme");
    expect(resolve({ hostname: "NOVA.example." })).toBe("nova");
    expect(resolve({ hostname: "other.example" })).toBeNull();
    expect(resolve({})).toBeNull();
    expect(resolve({ hostname: "evil@acme.example.com" })).toBeNull();
  });

  it("looks up one subdomain label under subdomainOf", () => {
    const resolve = hostnameMap(
      { acme: "acme", nova: "nova", "pay.custom.example": "nova" },
      { subdomainOf: "localhost" },
    );
    expect(resolve({ hostname: "acme.localhost" })).toBe("acme");
    expect(resolve({ hostname: "nova.localhost:3000" })).toBe("nova");
    expect(resolve({ hostname: "pay.custom.example" })).toBe("nova");
    expect(resolve({ hostname: "a.acme.localhost" })).toBeNull();
    expect(resolve({ hostname: "orbit.localhost" })).toBeNull();
    expect(resolve({ hostname: "acme.example.com" })).toBeNull();
  });

  it("never matches inherited object keys", () => {
    const resolve = hostnameMap({ acme: "acme" }, { subdomainOf: "localhost" });
    expect(resolve({ hostname: "constructor.localhost" })).toBeNull();
    expect(resolve({ hostname: "__proto__.localhost" })).toBeNull();
  });

  it("rejects invalid and duplicate keys and an invalid parent domain", () => {
    expect(() => hostnameMap({ "a/b": "acme" })).toThrow(/not a valid hostname/);
    expect(() => hostnameMap({ "acme.example": "acme", "ACME.example:80": "nova" })).toThrow(
      /same hostname/,
    );
    expect(() => hostnameMap({}, { subdomainOf: "" })).toThrow(/subdomainOf/);
  });
});
