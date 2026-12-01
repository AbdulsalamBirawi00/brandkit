/**
 * Prefixed ULIDs for control-plane records (PLATFORM.md §3): `prd_01J…`, `job_01J…`.
 * 48-bit millisecond time + 80 random bits, Crockford base32: sortable by creation time.
 */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export const ID_PREFIXES = ["prd", "pln", "srv", "ins", "tok", "job", "adm", "whk", "evt"] as const;
export type IdPrefix = (typeof ID_PREFIXES)[number];

export const PREFIXED_ID_PATTERN = /^(prd|pln|srv|ins|tok|job|adm|whk|evt)_[0-9A-HJKMNP-TV-Z]{26}$/;

/** A new ULID (26 characters). `now` and `random` are injectable for tests. */
export function ulid(
  now: number = Date.now(),
  random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array = (bytes) => crypto.getRandomValues(bytes),
): string {
  if (!Number.isInteger(now) || now < 0 || now > 2 ** 48 - 1) {
    throw new RangeError(`ULID time out of range: ${now}`);
  }
  let time = "";
  let rest = now;
  for (let index = 0; index < 10; index += 1) {
    time = ALPHABET[rest % 32] + time;
    rest = Math.floor(rest / 32);
  }
  // 16 characters × 5 bits = 80 bits; one byte per character, masked to 5 bits.
  const bytes = random(new Uint8Array(16));
  let entropy = "";
  for (const byte of bytes) entropy += ALPHABET[byte & 31];
  return time + entropy;
}

/** A new prefixed record ID, e.g. `newId("job")` → `job_01JDZ…`. */
export function newId(prefix: IdPrefix, now?: number): string {
  return `${prefix}_${ulid(now)}`;
}
