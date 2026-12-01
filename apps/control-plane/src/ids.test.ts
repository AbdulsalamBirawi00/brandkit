import { describe, expect, it } from "vitest";

import { ID_PREFIXES, newId, PREFIXED_ID_PATTERN, ulid } from "./ids";

describe("ids", () => {
  it("encodes time first so IDs sort by creation time", () => {
    const zero = () => new Uint8Array(16);
    expect(ulid(0, zero)).toBe("0".repeat(26));
    expect(ulid(1_765_000_000_000, zero).slice(0, 10)).toBe("01KBS35CG0"); // checked with an independent base32 encoder;
    expect(ulid(1_000, zero) < ulid(2_000, zero)).toBe(true);
  });

  it("uses 80 random bits in Crockford base32", () => {
    const ones = () => new Uint8Array(16).fill(255);
    expect(ulid(0, ones).slice(10)).toBe("Z".repeat(16));
    expect(ulid()).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(new Set(Array.from({ length: 1000 }, () => ulid())).size).toBe(1000);
  });

  it("refuses times a ULID cannot hold", () => {
    expect(() => ulid(-1)).toThrow(RangeError);
    expect(() => ulid(2 ** 48)).toThrow(RangeError);
    expect(() => ulid(1.5)).toThrow(RangeError);
  });

  it.each(ID_PREFIXES)("makes %s IDs that match the contract pattern", (prefix) => {
    expect(newId(prefix)).toMatch(PREFIXED_ID_PATTERN);
    expect(newId(prefix).startsWith(`${prefix}_`)).toBe(true);
  });
});
