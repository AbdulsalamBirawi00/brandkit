import { describe, expect, it } from "vitest";
import type { z } from "zod";

import { BrandKitValidationError, formatIssue } from "../errors";
import type { BrandKitIssue } from "../errors";

import {
  safeValidateBrand,
  safeValidateRegistry,
  toBrandKitIssues,
  validateBrand,
  validateRegistry,
} from "./validate";

const validJson = JSON.stringify({
  defaultBrand: "acme",
  brands: {
    acme: {
      id: "acme",
      company: { name: "Acme Finance", website: "https://acme.test" },
      assets: { logo: "/brands/acme/logo.svg", favicon: "https://cdn.acme.test/favicon.png" },
      theme: {
        modes: {
          light: {
            colors: { primary: "#0b5fff", brandAccent: "oklch(0.7 0.2 60)" },
            font: { family: "Inter, sans-serif" },
            space: { md: "1rem" },
          },
        },
      },
      layout: {
        navigation: [
          { id: "home", label: "Home", href: "/", children: [{ id: "a", label: "A", href: "/a" }] },
        ],
        footer: { links: [{ label: "Help", href: "mailto:help@acme.test" }] },
      },
      head: { themeColor: "#0b5fff" },
      features: { payments: true },
      metadata: { tier: "gold", _internal: null },
    },
    "acme-premium": { id: "acme-premium", extends: "acme" },
  },
});

function issuesOf(input: unknown): BrandKitIssue[] {
  const result = safeValidateBrand(input);
  if (result.success) throw new Error("expected validation to fail");
  return result.issues;
}

function brandWith(patch: Record<string, unknown>): unknown {
  return { id: "acme", ...patch };
}

describe("validateRegistry with external JSON (P1-27)", () => {
  it("accepts a valid registry and returns a fresh copy", () => {
    const input: unknown = JSON.parse(validJson);
    const registry = validateRegistry(input);
    expect(registry).toEqual(input);
    expect(registry).not.toBe(input);
    expect(registry.brands["acme-premium"]?.extends).toBe("acme");
  });

  it("reports the plan §11 example exactly", () => {
    const input = JSON.parse(validJson) as {
      brands: { acme: { theme: { modes: { light: { colors: { primary: string } } } } } };
    };
    input.brands.acme.theme.modes.light.colors.primary = "blue;}body{display:none";

    const error = (() => {
      try {
        validateRegistry(input);
      } catch (caught) {
        return caught;
      }
      throw new Error("expected a throw");
    })();

    expect(error).toBeInstanceOf(BrandKitValidationError);
    const { issues, code } = error as BrandKitValidationError;
    expect(code).toBe("BK_E_INVALID_COLOR");
    expect(issues).toHaveLength(1);
    expect(formatIssue(issues[0] as BrandKitIssue)).toBe(
      [
        "BrandKit validation error [BK_E_INVALID_COLOR]",
        "brands.acme.theme.modes.light.colors.primary",
        'Expected a valid color value. Received: "blue;}body{display:none"',
      ].join("\n"),
    );
  });

  it("collects every problem, with paths through records and arrays", () => {
    const input = JSON.parse(validJson) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- test mutation of parsed JSON
    input.defaultBrand = "Acme";
    input.brands.acme.layout.navigation[0].children[0].href = "javascript:alert(1)";
    input.brands.acme.assets.logo = "file:///etc/passwd";
    input.brands["acme-premium"].extends = "ACME";

    const result = safeValidateRegistry(input);
    expect(result.success).toBe(false);
    if (result.success) return;
    const summary = result.issues.map((issue) => [issue.code, issue.path.join(".")]);
    expect(summary).toEqual(
      expect.arrayContaining([
        ["BK_E_INVALID_BRAND_ID", "defaultBrand"],
        ["BK_E_INVALID_HREF", "brands.acme.layout.navigation.0.children.0.href"],
        ["BK_E_INVALID_ASSET_URL", "brands.acme.assets.logo"],
        ["BK_E_INVALID_BRAND_ID", "brands.acme-premium.extends"],
      ]),
    );
    expect(result.issues).toHaveLength(4);
  });
});

describe("validateBrand — structure", () => {
  it("accepts a child brand that only names its parent", () => {
    expect(validateBrand({ id: "child", extends: "acme" })).toEqual({
      id: "child",
      extends: "acme",
    });
  });

  it("reports a missing required field", () => {
    expect(issuesOf({ company: { name: "X" } })).toEqual([
      { code: "BK_E_INVALID_TYPE", path: ["id"], message: "Required: expected string." },
    ]);
  });

  it("reports a wrong type with the received value", () => {
    expect(issuesOf(brandWith({ features: { payments: "yes" } }))).toEqual([
      {
        code: "BK_E_INVALID_TYPE",
        path: ["features", "payments"],
        message: "Expected boolean.",
        received: "yes",
      },
    ]);
  });

  it("reports unknown keys one by one (typos)", () => {
    const issues = issuesOf(brandWith({ compnay: {}, layout: { sidebar: { postion: "start" } } }));
    expect(issues).toHaveLength(2);
    expect(issues.map((issue) => [issue.code, issue.path.join(".")])).toEqual(
      expect.arrayContaining([
        ["BK_E_UNKNOWN_KEY", "compnay"],
        ["BK_E_UNKNOWN_KEY", "layout.sidebar.postion"],
      ]),
    );
  });

  it("reports values outside an enum or literal", () => {
    const issues = issuesOf(
      brandWith({ schemaVersion: 2, layout: { sidebar: { position: "left" } } }),
    );
    expect(issues.map((issue) => issue.code)).toEqual(["BK_E_INVALID_VALUE", "BK_E_INVALID_VALUE"]);
    expect(issues[1]?.message).toBe('Expected one of: "start", "end".');
    expect(issues[1]?.received).toBe("left");
  });

  it("reports non-primitive metadata", () => {
    expect(issuesOf(brandWith({ metadata: { deep: { a: 1 } } }))).toEqual([
      {
        code: "BK_E_INVALID_TYPE",
        path: ["metadata", "deep"],
        message: "Expected a string, number, boolean or null.",
        received: { a: 1 },
      },
    ]);
  });

  it("rejects a non-object input", () => {
    expect(issuesOf("acme")[0]?.code).toBe("BK_E_INVALID_TYPE");
    expect(issuesOf(null)[0]?.code).toBe("BK_E_INVALID_TYPE");
  });
});

describe("validateBrand — value policies (P1-11)", () => {
  it("rejects invalid brand IDs", () => {
    expect(issuesOf({ id: "Acme Inc" })[0]).toMatchObject({
      code: "BK_E_INVALID_BRAND_ID",
      path: ["id"],
    });
  });

  it("checks colors, including head.themeColor", () => {
    const issues = issuesOf(
      brandWith({
        theme: {
          modes: {
            light: { colors: { primary: "url(x)" } },
            dark: { colors: { surface: "nope" } },
          },
        },
        head: { themeColor: "red;" },
      }),
    );
    expect(issues.map((issue) => [issue.code, issue.path.join(".")])).toEqual([
      ["BK_E_INVALID_COLOR", "theme.modes.light.colors.primary"],
      ["BK_E_INVALID_COLOR", "theme.modes.dark.colors.surface"],
      ["BK_E_INVALID_COLOR", "head.themeColor"],
    ]);
  });

  it("checks token keys in every group", () => {
    const issues = issuesOf(
      brandWith({
        theme: {
          modes: {
            light: {
              colors: { "brand-accent": "#fff" },
              font: { "body font": "Inter" },
              radius: { "2xl": "1rem" },
              space: { md: "1rem" },
              shadow: { "card-lg": "0 1px 2px black" },
            },
          },
        },
      }),
    );
    expect(issues.map((issue) => [issue.code, issue.path.at(-1)])).toEqual([
      ["BK_E_INVALID_TOKEN_KEY", "brand-accent"],
      ["BK_E_INVALID_TOKEN_KEY", "body font"],
      ["BK_E_INVALID_TOKEN_KEY", "2xl"],
      ["BK_E_INVALID_TOKEN_KEY", "card-lg"],
    ]);
  });

  it("rejects unsafe values in non-color token groups (G-06)", () => {
    const issues = issuesOf(
      brandWith({
        theme: {
          modes: {
            light: {
              font: { family: 'x"}body{display:none' },
              radius: { md: "1rem;" },
              space: { md: "expression(alert(1))" },
              shadow: { card: "0 0 0 url(x)" },
            },
          },
        },
      }),
    );
    expect(issues.map((issue) => [issue.code, issue.path.join(".")])).toEqual([
      ["BK_E_UNSAFE_TOKEN", "theme.modes.light.font.family"],
      ["BK_E_UNSAFE_TOKEN", "theme.modes.light.radius.md"],
      ["BK_E_UNSAFE_TOKEN", "theme.modes.light.space.md"],
      ["BK_E_UNSAFE_TOKEN", "theme.modes.light.shadow.card"],
    ]);
  });

  it("checks asset URLs in assets and login", () => {
    const issues = issuesOf(
      brandWith({
        assets: { logo: "javascript:alert(1)", hero: "//evil.test/x.png" },
        login: { logo: "blob:x", backgroundImage: "http://acme.test/bg.png" },
      }),
    );
    expect(issues.map((issue) => [issue.code, issue.path.join(".")])).toEqual([
      ["BK_E_INVALID_ASSET_URL", "assets.logo"],
      ["BK_E_INVALID_ASSET_URL", "assets.hero"],
      ["BK_E_INVALID_ASSET_URL", "login.logo"],
      ["BK_E_INVALID_ASSET_URL", "login.backgroundImage"],
    ]);
  });

  it("applies asset options: allowHttp, allowSvgData, allowedHosts", () => {
    const brand = brandWith({
      assets: { logo: "http://cdn.acme.test/logo.png", icon: "data:image/svg+xml,%3Csvg%3E" },
    });
    expect(safeValidateBrand(brand).success).toBe(false);
    expect(
      safeValidateBrand(brand, { assets: { allowHttp: true, allowSvgData: true } }).success,
    ).toBe(true);
    const hosted = brandWith({ assets: { logo: "https://evil.test/logo.png" } });
    expect(safeValidateBrand(hosted).success).toBe(true);
    expect(safeValidateBrand(hosted, { assets: { allowedHosts: ["cdn.acme.test"] } }).success).toBe(
      false,
    );
  });

  it("checks link hrefs in footer, login, navigation and company.website", () => {
    const issues = issuesOf(
      brandWith({
        company: { website: "javascript:alert(1)" },
        layout: {
          footer: { links: [{ label: "x", href: "vbscript:x" }] },
          navigation: [{ id: "n", label: "N", href: "data:text/html,x" }],
        },
        login: { links: [{ label: "y", href: "//evil.test" }] },
      }),
    );
    expect(issues.map((issue) => [issue.code, issue.path.join(".")])).toEqual([
      ["BK_E_INVALID_HREF", "company.website"],
      ["BK_E_INVALID_HREF", "layout.footer.links.0.href"],
      ["BK_E_INVALID_HREF", "layout.navigation.0.href"],
      ["BK_E_INVALID_HREF", "login.links.0.href"],
    ]);
  });
});

describe("validateBrand — reserved keys (G-21)", () => {
  it("reports __proto__ once, even inside strict objects, and pollutes nothing", () => {
    const input: unknown = JSON.parse(
      '{"id":"acme","company":{"__proto__":{"polluted":true}},"features":{"__proto__":{"x":true}},"layout":{"navigation":[{"id":"a","label":"A","constructor":{}}]}}',
    );
    const issues = issuesOf(input);
    expect(issues.map((issue) => [issue.code, issue.path.join(".")])).toEqual(
      expect.arrayContaining([
        ["BK_E_RESERVED_KEY", "company.__proto__"],
        ["BK_E_RESERVED_KEY", "features.__proto__"],
        ["BK_E_RESERVED_KEY", "layout.navigation.0.constructor"],
      ]),
    );
    expect(issues.filter((issue) => issue.code === "BK_E_UNKNOWN_KEY")).toEqual([]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("throws BrandKitValidationError from validateBrand", () => {
    expect(() => validateBrand(JSON.parse('{"id":"acme","prototype":1}'))).toThrow(
      BrandKitValidationError,
    );
  });
});

describe("toBrandKitIssues", () => {
  it("falls back to BK_E_VALIDATION for other Zod issues and custom issues without a code", () => {
    const issues = [
      {
        code: "too_small",
        origin: "string",
        minimum: 1,
        path: ["a"],
        message: "Too small",
        input: "",
      },
      { code: "custom", params: { bkCode: 5 }, path: ["b"], message: "Custom", input: 1 },
    ] as unknown as z.core.$ZodIssue[];
    expect(toBrandKitIssues(issues)).toEqual([
      { code: "BK_E_VALIDATION", path: ["a"], message: "Too small", received: "" },
      { code: "BK_E_VALIDATION", path: ["b"], message: "Custom", received: 1 },
    ]);
  });
});
