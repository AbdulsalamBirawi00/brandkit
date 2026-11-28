/**
 * Client payload (P1-23, G-18). The only safe way to send a resolved brand to the browser
 * (plan §21 rule 6).
 */
import { deepFreeze } from "./freeze";
import { mergeDeep } from "./merge";
import type { BrandMetadataValue, ResolvedBrand } from "./types";
import { warn } from "./warn";

/** Payloads above this size get a development warning (G-18). */
export const CLIENT_BRAND_WARN_BYTES = 32 * 1024;

function utf8Length(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

const warnedLarge = new WeakSet<object>();

/**
 * Returns a structured-clone-safe copy of a resolved brand for the client:
 * `metadata` keys starting with `_` are removed (server-only by convention), and nothing is
 * shared with the input. The copy is frozen. In development, warns once per brand when the
 * JSON payload is larger than 32 kB.
 */
export function toClientBrand(brand: ResolvedBrand): ResolvedBrand {
  const copy = mergeDeep(brand, undefined) as ResolvedBrand & {
    metadata?: Record<string, BrandMetadataValue>;
  };
  if (copy.metadata !== undefined) {
    const metadata: Record<string, BrandMetadataValue> = {};
    for (const [key, value] of Object.entries(copy.metadata)) {
      if (!key.startsWith("_")) metadata[key] = value;
    }
    copy.metadata = metadata;
  }

  if (!warnedLarge.has(brand)) {
    const bytes = utf8Length(JSON.stringify(copy));
    if (bytes > CLIENT_BRAND_WARN_BYTES) {
      warnedLarge.add(brand);
      warn(
        `Client payload for brand "${brand.id}" is ${Math.ceil(bytes / 1024)} kB (over ${CLIENT_BRAND_WARN_BYTES / 1024} kB). Large inline data URLs or navigation trees slow every page load.`,
      );
    }
  }
  return deepFreeze(copy);
}
