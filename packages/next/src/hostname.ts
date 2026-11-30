/**
 * Hostname helpers (P4-03, P4-04). Pure functions: no request data is kept between calls.
 */
import { BrandKitError, BrandKitErrorCode } from "@brandkit/core";
import type { BrandId, BrandResolver } from "@brandkit/core";

/** Characters that never belong in a Host header value (userinfo, paths, lists, escapes). */
const INVALID_HOST = /[\s/\\?#@%,]/;
const MAX_HOST_LENGTH = 253 + 7; // longest DNS name plus ":65535" and a trailing dot

/**
 * Normalizes a Host value: lowercase, port and trailing dot removed, IDN converted to punycode.
 * Returns `""` for anything that is not a plain host (userinfo, paths, lists, escapes).
 */
export function normalizeHostname(host: string): string {
  const value = host.trim();
  if (value === "" || value.length > MAX_HOST_LENGTH || INVALID_HOST.test(value)) return "";
  let hostname: string;
  try {
    hostname = new URL(`http://${value}`).hostname;
  } catch {
    return "";
  }
  return hostname.endsWith(".") ? hostname.slice(0, -1) : hostname;
}

/** Anything with a `get(name)` method, e.g. `Headers` or Next's `ReadonlyHeaders`. */
export interface HeaderReader {
  get(name: string): string | null;
}

/**
 * Reads the request's hostname. `x-forwarded-host` (its first entry) is used only when
 * `trustProxy` is true; otherwise only `host` is read, so clients cannot pick a tenant (P4-04).
 */
export function readHostname(headers: HeaderReader, trustProxy: boolean): string {
  if (trustProxy) {
    const forwarded = headers.get("x-forwarded-host")?.split(",")[0];
    if (forwarded !== undefined && forwarded.trim() !== "") return normalizeHostname(forwarded);
  }
  return normalizeHostname(headers.get("host") ?? "");
}

export interface HostnameMapOptions {
  /**
   * Parent domain for subdomain tenants, e.g. `"example.com"` or `"localhost"`. A host one label
   * below it (`acme.example.com`) is looked up by that label (`acme`) when no full hostname matches.
   */
  subdomainOf?: string;
}

/**
 * Creates a tenant resolver from a fixed hostname → brand ID map. Keys are normalized, so
 * `"Acme.Example.com:443"` and `"acme.example.com"` are the same key. Unknown hosts give `null`.
 *
 * @throws {BrandKitError} `BK_E_INVALID_VALUE` for an invalid or duplicate key, or an invalid `subdomainOf`.
 */
export function hostnameMap(
  map: Readonly<Record<string, BrandId>>,
  options: HostnameMapOptions = {},
): BrandResolver {
  const entries = new Map<string, BrandId>();
  for (const [key, brandId] of Object.entries(map)) {
    const host = normalizeHostname(key);
    if (host === "") {
      throw new BrandKitError(
        BrandKitErrorCode.InvalidValue,
        `hostnameMap: "${key}" is not a valid hostname.`,
      );
    }
    if (entries.has(host)) {
      throw new BrandKitError(
        BrandKitErrorCode.InvalidValue,
        `hostnameMap: "${key}" is the same hostname as another key ("${host}").`,
      );
    }
    entries.set(host, brandId);
  }

  let suffix: string | undefined;
  if (options.subdomainOf !== undefined) {
    const parent = normalizeHostname(options.subdomainOf);
    if (parent === "") {
      throw new BrandKitError(
        BrandKitErrorCode.InvalidValue,
        `hostnameMap: subdomainOf "${options.subdomainOf}" is not a valid hostname.`,
      );
    }
    suffix = `.${parent}`;
  }

  return ({ hostname }) => {
    const host = normalizeHostname(hostname ?? "");
    if (host === "") return null;
    const exact = entries.get(host);
    if (exact !== undefined) return exact;
    if (suffix === undefined || !host.endsWith(suffix)) return null;
    const label = host.slice(0, -suffix.length);
    return label.includes(".") ? null : (entries.get(label) ?? null);
  };
}
