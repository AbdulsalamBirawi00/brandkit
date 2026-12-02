/**
 * Secrets at rest (P8-05, PLATFORM.md §7.3).
 *
 * Every secret column holds `v1:<keyId>:<iv>:<ciphertext>:<tag>` (base64url parts): AES-256-GCM
 * with a random 96-bit IV and AAD = `table:column:recordId`, so a ciphertext copied to another row
 * or column no longer decrypts. Keys come from `BRANDKIT_SECRET_KEYS` (`keyId=base64key,…`); the
 * first key encrypts, every key decrypts, and `control-plane rotate-secrets` re-encrypts old values
 * with the first key.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = "v1";
const KEY_ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
const IV_BYTES = 12;
const TAG_BYTES = 16;

export interface SecretKey {
  id: string;
  key: Buffer;
}

/** Where a secret lives; bound into the ciphertext as AAD. */
export interface SecretLocation {
  table: string;
  column: string;
  recordId: string;
}

export interface SecretBox {
  /** ID of the key that encrypts new values. */
  readonly currentKeyId: string;
  encrypt(plaintext: string, at: SecretLocation): string;
  /** @throws when the value is malformed, uses an unknown key, or was moved to another location. */
  decrypt(ciphertext: string, at: SecretLocation): string;
  /** The key ID a stored value was encrypted with. */
  keyIdOf(ciphertext: string): string;
}

/**
 * Parses `BRANDKIT_SECRET_KEYS`: comma-separated `keyId=base64key` pairs, each key 32 bytes.
 *
 * @throws listing the first problem (never echoing key material).
 */
export function parseSecretKeys(value: string): SecretKey[] {
  const entries = value
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
  if (entries.length === 0) throw new Error("BRANDKIT_SECRET_KEYS: no keys given");
  const keys: SecretKey[] = [];
  for (const [index, entry] of entries.entries()) {
    const separator = entry.indexOf("=");
    const id = separator === -1 ? "" : entry.slice(0, separator);
    if (!KEY_ID_PATTERN.test(id)) {
      throw new Error(
        `BRANDKIT_SECRET_KEYS: entry ${index + 1} needs a key ID ([A-Za-z0-9_-], up to 32) before "="`,
      );
    }
    const key = Buffer.from(entry.slice(separator + 1), "base64");
    if (key.length !== 32) {
      throw new Error(`BRANDKIT_SECRET_KEYS: key "${id}" must be 32 bytes of base64`);
    }
    if (keys.some((existing) => existing.id === id)) {
      throw new Error(`BRANDKIT_SECRET_KEYS: key ID "${id}" is listed twice`);
    }
    keys.push({ id, key });
  }
  return keys;
}

/** A new random key, formatted for `BRANDKIT_SECRET_KEYS`. */
export function generateSecretKey(id: string): string {
  if (!KEY_ID_PATTERN.test(id)) throw new Error(`Invalid key ID "${id}"`);
  return `${id}=${randomBytes(32).toString("base64")}`;
}

const aad = ({ table, column, recordId }: SecretLocation) =>
  Buffer.from(`${table}:${column}:${recordId}`, "utf8");

function split(ciphertext: string) {
  const parts = ciphertext.split(":");
  if (parts.length !== 5 || parts[0] !== VERSION) throw new Error("Malformed secret value");
  const [, keyId, iv, data, tag] = parts as [string, string, string, string, string];
  return {
    keyId,
    iv: Buffer.from(iv, "base64url"),
    data: Buffer.from(data, "base64url"),
    tag: Buffer.from(tag, "base64url"),
  };
}

export function createSecretBox(keys: readonly SecretKey[]): SecretBox {
  const [current] = keys;
  if (current === undefined) throw new Error("createSecretBox: at least one key is required");
  const byId = new Map(keys.map((entry) => [entry.id, entry.key]));

  return {
    currentKeyId: current.id,
    encrypt(plaintext, at) {
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv("aes-256-gcm", current.key, iv);
      cipher.setAAD(aad(at));
      const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
      const tag = cipher.getAuthTag();
      return [VERSION, current.id, iv, data, tag]
        .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
        .join(":");
    },
    decrypt(ciphertext, at) {
      const { keyId, iv, data, tag } = split(ciphertext);
      const key = byId.get(keyId);
      if (key === undefined) throw new Error(`Secret encrypted with unknown key "${keyId}"`);
      if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
        throw new Error("Malformed secret value");
      }
      const decipher = createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAAD(aad(at));
      decipher.setAuthTag(tag);
      try {
        return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
      } catch {
        throw new Error(
          `Secret at ${at.table}.${at.column} (${at.recordId}) failed authentication`,
        );
      }
    },
    keyIdOf(ciphertext) {
      return split(ciphertext).keyId;
    },
  };
}
