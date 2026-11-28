import { describe, expect, it } from "vitest";

import {
  isAllowedAssetUrl,
  isAllowedHref,
  isUnsafeTokenValue,
  isValidBrandId,
  isValidColor,
  isValidTokenKey,
  MAX_DATA_URL_LENGTH,
} from "./policy";

describe("isValidBrandId (G-22)", () => {
  it.each(["acme", "acme-premium", "a", "0day", "x".repeat(63)])("accepts %s", (id) => {
    expect(isValidBrandId(id)).toBe(true);
  });
  it.each([
    "",
    "-acme",
    "Acme",
    "acme_premium",
    "acme.com",
    "acme premium",
    "x".repeat(64),
    "ácme",
  ])("rejects %j", (id) => {
    expect(isValidBrandId(id)).toBe(false);
  });
});

describe("isValidTokenKey", () => {
  it.each(["primary", "onPrimary", "md", "shadowXl", "space2"])("accepts %s", (key) => {
    expect(isValidTokenKey(key)).toBe(true);
  });
  it.each(["", "2xl", "on-primary", "on_primary", "__proto__", "a b"])("rejects %j", (key) => {
    expect(isValidTokenKey(key)).toBe(false);
  });
});

describe("isUnsafeTokenValue (G-06)", () => {
  it.each([
    "1rem",
    "Inter, sans-serif",
    "0 1px 2px rgb(0 0 0 / 0.2)",
    "'Gamila Arabic'",
    "x".repeat(128),
  ])("accepts %j", (value) => {
    expect(isUnsafeTokenValue(value)).toBe(false);
  });
  it.each([
    "red;}body{display:none",
    "a{",
    "a}",
    "<script>",
    "a>b",
    "a\\9",
    '"quoted"',
    "line\nbreak",
    "tab\there",
    "url(https://evil.test/x.png)",
    "URL(x)",
    "expression(alert(1))",
    "a /* comment */",
    "x".repeat(129),
  ])("rejects %j", (value) => {
    expect(isUnsafeTokenValue(value)).toBe(true);
  });
});

describe("isValidColor (G-04)", () => {
  it.each([
    "#fff",
    "#ffff",
    "#0b5fff",
    "#0B5FFF80",
    "rgb(11 95 255)",
    "rgba(11, 95, 255, 0.5)",
    "hsl(220 100% 52%)",
    "hsla(220, 100%, 52%, .5)",
    "hwb(220 4% 0%)",
    "lab(45% 20 -80)",
    "lch(45% 80 280)",
    "oklab(0.55 -0.03 -0.2)",
    "oklch(0.55 0.22 260)",
    "color(display-p3 0.1 0.4 1)",
    "color-mix(in oklab, #0b5fff 70%, white)",
    "rebeccapurple",
    "RED",
    "transparent",
    "currentColor",
    "var(--brand-primary)",
    "var(--brand-primary, #0b5fff)",
    "var(--a, var(--b, red))",
    " #fff ",
  ])("accepts %j", (value) => {
    expect(isValidColor(value)).toBe(true);
  });

  it.each([
    "",
    "#ff",
    "#fffff",
    "#ggg",
    "blue;}body{display:none",
    "notacolor",
    "rgb(0 0 0",
    "rgb(0 0 0))",
    "rgb(0 0 0); x",
    "calc(1px + 2px)",
    "url(x)",
    "expression(alert(1))",
    "var(brand)",
    "var(--a, notacolor)",
    "rgb(0 0 0 / 0.5) red",
    "rgb('0')",
    "rgb(0 0 0 /* x */)",
    `rgb(${"1 ".repeat(70)})`,
  ])("rejects %j", (value) => {
    expect(isValidColor(value)).toBe(false);
  });
});

describe("isAllowedAssetUrl (G-05)", () => {
  const png = "data:image/png;base64,iVBORw0KGgo=";

  it.each([
    "/logo.svg",
    "./logo.png",
    "../assets/logo.png",
    "https://cdn.acme.test/logo.svg",
    "https://cdn.acme.test:8443/logo.svg?v=2#x",
    "HTTPS://cdn.acme.test/logo.svg",
    png,
    "data:image/jpeg;base64,/9j/4AAQ",
    "data:image/webp,UklGR",
    "data:image/gif;base64,R0lGOD",
    "data:image/avif;base64,AAAA",
  ])("accepts %j by default", (value) => {
    expect(isAllowedAssetUrl(value)).toBe(true);
  });

  it.each([
    "",
    "logo.png",
    "//cdn.acme.test/logo.png",
    "http://cdn.acme.test/logo.png",
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "blob:https://acme.test/uuid",
    "data:image/svg+xml,<svg onload=alert(1)>",
    "data:text/html,<script>alert(1)</script>",
    "data:image/png",
    "/logo .png",
    "/logo.png\n",
    " /logo.png",
    "/logo\u0000.png",
    "https://user:pass@acme.test/logo.png",
    "https://",
    "ftp://acme.test/logo.png",
  ])("rejects %j by default", (value) => {
    expect(isAllowedAssetUrl(value)).toBe(false);
  });

  it("rejects data URLs over 64 kB", () => {
    const prefix = "data:image/png;base64,";
    const exact = prefix + "A".repeat(MAX_DATA_URL_LENGTH - prefix.length);
    expect(isAllowedAssetUrl(exact)).toBe(true);
    expect(isAllowedAssetUrl(exact + "A")).toBe(false);
  });

  it("accepts http:// only with allowHttp", () => {
    expect(isAllowedAssetUrl("http://cdn.acme.test/a.png", { allowHttp: true })).toBe(true);
  });

  it("accepts SVG data URLs only with allowSvgData", () => {
    const svg = "data:image/svg+xml;charset=utf-8,%3Csvg%3E%3C%2Fsvg%3E";
    expect(isAllowedAssetUrl(svg)).toBe(false);
    expect(isAllowedAssetUrl(svg, { allowSvgData: true })).toBe(true);
  });

  it("restricts remote hosts with allowedHosts, case-insensitively", () => {
    const options = { allowedHosts: ["cdn.acme.test"] };
    expect(isAllowedAssetUrl("https://CDN.acme.test/a.png", options)).toBe(true);
    expect(isAllowedAssetUrl("https://evil.test/a.png", options)).toBe(false);
    expect(isAllowedAssetUrl("https://cdn.acme.test.evil.test/a.png", options)).toBe(false);
    expect(isAllowedAssetUrl("/local.png", options)).toBe(true);
  });
});

describe("isAllowedHref (plan §11)", () => {
  it.each([
    "/",
    "/pricing",
    "./docs",
    "../up",
    "pricing",
    "#top",
    "?tab=2",
    "https://acme.test/privacy",
    "http://acme.test",
    "mailto:help@acme.test",
    "tel:+966500000000",
    "HTTPS://acme.test",
  ])("accepts %j", (value) => {
    expect(isAllowedHref(value)).toBe(true);
  });

  it.each([
    "",
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    "vbscript:x",
    "data:text/html,x",
    "file:///etc/passwd",
    "//evil.test",
    "https://",
    "https://user@evil.test",
    "/path with space",
    "java\nscript:alert(1)",
    "\tjavascript:alert(1)",
    "/\\evil.test",
  ])("rejects %j", (value) => {
    expect(isAllowedHref(value)).toBe(false);
  });
});
