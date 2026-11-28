import { describe, expect, it } from "vitest";

import {
  BrandKitError,
  BrandKitErrorCode,
  BrandKitValidationError,
  BrandNotFoundError,
  CircularInheritanceError,
  formatIssue,
  formatPath,
} from "./errors";

describe("formatPath", () => {
  it("writes identifiers with dots and indices with brackets", () => {
    expect(formatPath(["brands", "acme", "layout", "navigation", 0, "href"])).toBe(
      "brands.acme.layout.navigation[0].href",
    );
  });

  it("quotes keys that are not identifiers", () => {
    expect(formatPath(["brands", "acme-premium", "id"])).toBe('brands["acme-premium"].id');
    expect(formatPath(["0day"])).toBe('["0day"]');
  });

  it("names the root", () => {
    expect(formatPath([])).toBe("(root)");
  });
});

describe("formatIssue", () => {
  it("matches the plan §11 format", () => {
    const text = formatIssue({
      code: BrandKitErrorCode.InvalidColor,
      path: ["brands", "acme", "theme", "modes", "light", "colors", "primary"],
      message: "Expected a valid color value.",
      received: "blue;}body{display:none",
    });
    expect(text).toBe(
      [
        "BrandKit validation error [BK_E_INVALID_COLOR]",
        "brands.acme.theme.modes.light.colors.primary",
        'Expected a valid color value. Received: "blue;}body{display:none"',
      ].join("\n"),
    );
  });

  it("omits Received when there is no value, and shows undefined when the value is undefined", () => {
    const base = { code: BrandKitErrorCode.UnknownKey, path: ["x"], message: "Unknown key." };
    expect(formatIssue(base)).not.toContain("Received");
    expect(formatIssue({ ...base, received: undefined })).toContain("Received: undefined");
  });

  it("truncates long values and survives values JSON cannot encode", () => {
    const long = formatIssue({
      code: BrandKitErrorCode.UnsafeToken,
      path: [],
      message: "m",
      received: "x".repeat(500),
    });
    expect(long.length).toBeLessThan(200);
    expect(long.endsWith("…")).toBe(true);

    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(
      formatIssue({
        code: BrandKitErrorCode.Validation,
        path: [],
        message: "m",
        received: circular,
      }),
    ).toContain("[object Object]");
    expect(
      formatIssue({
        code: BrandKitErrorCode.Validation,
        path: [],
        message: "m",
        received: () => 1,
      }),
    ).toContain("Received: () => 1");
  });
});

describe("error classes", () => {
  it("BrandKitValidationError takes the first issue's code and lists every issue", () => {
    const error = new BrandKitValidationError([
      { code: BrandKitErrorCode.InvalidColor, path: ["a"], message: "first" },
      { code: BrandKitErrorCode.UnknownKey, path: ["b"], message: "second" },
    ]);
    expect(error).toBeInstanceOf(BrandKitError);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("BrandKitValidationError");
    expect(error.code).toBe("BK_E_INVALID_COLOR");
    expect(error.issues).toHaveLength(2);
    expect(error.message).toContain("first");
    expect(error.message).toContain("second");
    expect(error.message).toContain("(2 issues)");
  });

  it("BrandKitValidationError with no issues still has a code", () => {
    const error = new BrandKitValidationError([]);
    expect(error.code).toBe("BK_E_VALIDATION");
    expect(error.message).toBe("BrandKit validation error");
  });

  it("BrandNotFoundError and CircularInheritanceError carry their details", () => {
    const missing = new BrandNotFoundError("nope");
    expect(missing.code).toBe("BK_E_BRAND_NOT_FOUND");
    expect(missing.brandId).toBe("nope");
    expect(missing.message).toContain('"nope"');

    const loop = new CircularInheritanceError(["a", "b", "c", "a"]);
    expect(loop.code).toBe("BK_E_CIRCULAR_INHERITANCE");
    expect(loop.chain).toEqual(["a", "b", "c", "a"]);
    expect(loop.message).toContain("a → b → c → a");
  });

  it("all codes are unique BK_E_ strings", () => {
    const codes = Object.values(BrandKitErrorCode);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) expect(code).toMatch(/^BK_E_[A-Z_]+$/);
  });
});
