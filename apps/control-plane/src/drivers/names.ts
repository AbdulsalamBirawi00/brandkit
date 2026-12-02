/** Names and passwords for customer databases (PLATFORM.md §6.1). */
import { createHash, randomBytes } from "node:crypto";

/** PostgreSQL's identifier limit (63 bytes); SQL Server allows 128, so one rule fits both. */
const MAX_IDENTIFIER = 63;

/** `stem + suffix`, shortened with a hash of the stem when too long, so it stays unique. */
function fit(stem: string, suffix: string) {
  const full = stem + suffix;
  if (full.length <= MAX_IDENTIFIER) return full;
  const hash = createHash("sha256").update(stem).digest("hex").slice(0, 8);
  return `${stem.slice(0, MAX_IDENTIFIER - suffix.length - hash.length - 1)}_${hash}${suffix}`;
}

/**
 * Database `bk_<customerId>` and login `bk_<customerId>_app` (hyphens → underscores). Customer
 * IDs are `[a-z0-9][a-z0-9-]*`, so the result is always a plain lowercase identifier.
 */
export function customerDatabaseNames(customerId: string) {
  const stem = `bk_${customerId.replace(/-/g, "_")}`;
  return { name: fit(stem, ""), login: fit(stem, "_app") };
}

const POLICY = [/[a-z]/, /[A-Z]/, /[0-9]/];

/**
 * A 32-byte random password (base64url). It always has lower case, upper case and digits, so it
 * passes SQL Server's password policy.
 */
export function newDatabasePassword(): string {
  for (;;) {
    const password = randomBytes(32).toString("base64url");
    if (POLICY.every((pattern) => pattern.test(password))) return password;
  }
}
