import { describe, expect, it } from "vitest";

import { createSecretBox, generateSecretKey, parseSecretKeys } from "./secrets";

const key = (fill: number) => Buffer.alloc(32, fill).toString("base64");
const at = { table: "customer_databases", column: "connection", recordId: "acme" };

describe("parseSecretKeys", () => {
  it("reads keyId=base64 pairs in order", () => {
    const keys = parseSecretKeys(` new=${key(1)}, old=${key(2)} `);
    expect(keys.map((entry) => entry.id)).toEqual(["new", "old"]);
    expect(keys[0]?.key).toHaveLength(32);
  });

  it.each([
    ["", /no keys/],
    [key(1), /needs a key ID/],
    [`bad id=${key(1)}`, /needs a key ID/],
    ["short=c2hvcnQ=", /must be 32 bytes/],
    [`a=${key(1)},a=${key(2)}`, /listed twice/],
  ])("refuses %j", (value, message) => {
    expect(() => parseSecretKeys(value)).toThrow(message);
  });

  it("never echoes key material in errors", () => {
    const secret = Buffer.alloc(16, 3).toString("base64");
    expect(() => parseSecretKeys(`k=${secret}`)).toThrow(/^((?!AwMD).)*$/s);
  });

  it("generates usable keys", () => {
    const [parsed] = parseSecretKeys(generateSecretKey("k2026"));
    expect(parsed?.id).toBe("k2026");
    expect(() => generateSecretKey("no spaces")).toThrow();
  });
});

describe("createSecretBox", () => {
  const box = createSecretBox(parseSecretKeys(`k1=${key(1)}`));

  it("round-trips and uses the v1:<keyId>: format the database requires", () => {
    const ciphertext = box.encrypt("postgres://u:p@db/acme", at);
    expect(ciphertext).toMatch(/^v1:k1:[\w-]{16}:[\w-]+:[\w-]{22}$/);
    expect(ciphertext).not.toContain("postgres");
    expect(box.decrypt(ciphertext, at)).toBe("postgres://u:p@db/acme");
    expect(box.keyIdOf(ciphertext)).toBe("k1");
  });

  it("uses a fresh IV every time", () => {
    expect(box.encrypt("same", at)).not.toBe(box.encrypt("same", at));
  });

  it("refuses a ciphertext copied to another row or column (AAD)", () => {
    const ciphertext = box.encrypt("secret", at);
    expect(() => box.decrypt(ciphertext, { ...at, recordId: "nova" })).toThrow(/authentication/);
    expect(() => box.decrypt(ciphertext, { ...at, column: "other" })).toThrow(/authentication/);
  });

  it("refuses tampered, malformed and unknown-key values", () => {
    const ciphertext = box.encrypt("secret", at);
    const parts = ciphertext.split(":");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => box.decrypt(parts.join(":"), at)).toThrow(/authentication/);
    expect(() => box.decrypt("plain", at)).toThrow(/Malformed/);
    expect(() => box.decrypt("v1:k1:a:b:c", at)).toThrow(/Malformed/);
    expect(() => box.decrypt(ciphertext.replace("v1:k1:", "v1:k9:"), at)).toThrow(
      /unknown key "k9"/,
    );
  });

  it("decrypts with older keys and encrypts with the first", () => {
    const rotated = createSecretBox(parseSecretKeys(`k2=${key(2)},k1=${key(1)}`));
    const old = box.encrypt("secret", at);
    expect(rotated.decrypt(old, at)).toBe("secret");
    expect(rotated.keyIdOf(rotated.encrypt("secret", at))).toBe("k2");
    expect(rotated.currentKeyId).toBe("k2");
  });

  it("needs at least one key", () => {
    expect(() => createSecretBox([])).toThrow();
  });
});
