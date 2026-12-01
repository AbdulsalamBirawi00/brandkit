/**
 * Per-request brand resolution for Next.js (P4-02, P4-04, P4-07; G-10, G-12, G-17).
 *
 * A resolver is created once per app and holds only configuration. Every call works from the
 * request it is given, so concurrent requests for different tenants never share state.
 */
import {
  BrandKitError,
  BrandKitErrorCode,
  BrandNotFoundError,
  isValidBrandId,
  resolveBrand,
} from "@brandkit/core";
import type {
  BrandId,
  BrandRegistry,
  BrandResolutionInput,
  BrandResolver,
  ResolvedBrand,
} from "@brandkit/core";
import { validateBrand } from "@brandkit/core/validate";
import type { ValidateOptions } from "@brandkit/core/validate";
import { notFound } from "next/navigation";

import { readHostname } from "./hostname";
import type { HeaderReader } from "./hostname";

/**
 * Internal header that a proxy/middleware sets to the tenant ID it resolved (P4-07). Incoming
 * copies are always removed by {@link BrandResolverInstance.forwardHeaders}.
 */
export const BRAND_HEADER = "x-brandkit-brand";

/** What to do when no brand matches the request (G-12). */
export type UnknownTenantBehavior = "notFound" | "default" | "throw";

export interface BrandResolverOptions {
  /** Brands known at build time. With `loadBrand`, these serve as parents and as the default. */
  registry?: BrandRegistry;
  /**
   * Loads one tenant's brand config (e.g. from a database) by tenant ID. Return `null` or
   * `undefined` for an unknown tenant. The result is validated, and its `id` must equal the
   * tenant ID. Called once per resolution: wrap it in React `cache()` to share it within a
   * request, and key any longer-lived cache by tenant ID, never by hostname or request.
   */
  loadBrand?: (tenantId: BrandId) => unknown;
  /** Maps a request to a tenant ID, e.g. {@link hostnameMap}. Return `null` for unknown. */
  resolveTenant: BrandResolver;
  /**
   * Default `"notFound"`: an unknown host never shows another tenant's brand. Next.js does not
   * allow `notFound()` in a root layout; stop unknown hosts with `createBrandProxy` there.
   */
  onUnknownTenant?: UnknownTenantBehavior;
  /** Read `x-forwarded-host` instead of `host`. Enable only behind a proxy that sets it. Default false. */
  trustProxy?: boolean;
  /**
   * Trust {@link BRAND_HEADER} in `fromHeaders`. Enable only when your proxy/middleware calls
   * `forwardHeaders` on every route that renders a brand. Default false.
   */
  trustBrandHeader?: boolean;
  /** Options for validating configs returned by `loadBrand`. */
  validate?: ValidateOptions;
}

export interface BrandResolverInstance {
  /** App Router server components: `fromHeaders(await headers())`. */
  fromHeaders(headers: HeaderReader & Iterable<[string, string]>): Promise<ResolvedBrand>;
  /** Route handlers. Never trusts {@link BRAND_HEADER}, since the request comes from the client. */
  fromRequest(request: Request): Promise<ResolvedBrand>;
  /** Resolves a hostname directly (tests, scripts, background jobs). */
  fromHostname(hostname: string): Promise<ResolvedBrand>;
  /**
   * Proxy/middleware: returns a copy of the request headers with any incoming
   * {@link BRAND_HEADER} removed and, when a known tenant matches, set to its ID. Pass the result
   * to `NextResponse.next({ request: { headers } })`, or use {@link createBrandProxy}. Without a
   * `loadBrand`, "known" means in the registry; with one, any valid tenant ID.
   */
  forwardHeaders(request: Request): Promise<Headers>;
}

function parseCookies(header: string | null): Record<string, string> {
  const cookies: Record<string, string> = Object.create(null) as Record<string, string>;
  if (header === null) return cookies;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    const name = index < 0 ? "" : part.slice(0, index).trim();
    if (name === "") continue;
    const raw = part.slice(index + 1).trim();
    try {
      cookies[name] = decodeURIComponent(raw);
    } catch {
      cookies[name] = raw;
    }
  }
  return cookies;
}

function toInput(
  headers: HeaderReader & Iterable<[string, string]>,
  trustProxy: boolean,
  pathname?: string,
): BrandResolutionInput {
  const record: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const [name, value] of headers) record[name.toLowerCase()] = value;
  const input: BrandResolutionInput = {
    hostname: readHostname(headers, trustProxy),
    headers: record,
    cookies: parseCookies(headers.get("cookie")),
  };
  if (pathname !== undefined) input.pathname = pathname;
  return input;
}

/**
 * Creates the app's brand resolver (plan §9.3). Create it once in a server-only module.
 *
 * @throws {BrandKitError} `BK_E_INVALID_VALUE` when neither `registry` nor `loadBrand` is given,
 * or `onUnknownTenant: "default"` has no registry.
 */
export function createBrandResolver(options: BrandResolverOptions): BrandResolverInstance {
  const {
    registry,
    loadBrand,
    resolveTenant,
    onUnknownTenant = "notFound",
    trustProxy = false,
    trustBrandHeader = false,
    validate,
  } = options;
  if (registry === undefined && loadBrand === undefined) {
    throw new BrandKitError(
      BrandKitErrorCode.InvalidValue,
      "createBrandResolver needs a registry, a loadBrand function, or both.",
    );
  }
  if (onUnknownTenant === "default" && registry === undefined) {
    throw new BrandKitError(
      BrandKitErrorCode.InvalidValue,
      'onUnknownTenant: "default" needs a registry, whose defaultBrand is the fallback.',
    );
  }

  async function load(tenantId: BrandId): Promise<ResolvedBrand | null> {
    if (loadBrand === undefined) {
      if (registry === undefined || !Object.hasOwn(registry.brands, tenantId)) return null;
      return resolveBrand(registry, tenantId);
    }
    const raw: unknown = await loadBrand(tenantId);
    if (raw === null || raw === undefined) return null;
    const config = validateBrand(raw, validate);
    if (config.id !== tenantId) {
      throw new BrandKitError(
        BrandKitErrorCode.IdMismatch,
        `loadBrand("${tenantId}") returned a brand with id "${config.id}". They must be equal.`,
      );
    }
    // A fresh registry per call: nothing loaded for one tenant is kept for another (G-17).
    const scoped: BrandRegistry = {
      defaultBrand: tenantId,
      brands: { ...registry?.brands, [tenantId]: config },
    };
    return resolveBrand(scoped, tenantId);
  }

  function unknown(hostname: string | undefined, tenantId: string | null): ResolvedBrand {
    switch (onUnknownTenant) {
      case "default":
        return resolveBrand(registry as BrandRegistry, (registry as BrandRegistry).defaultBrand);
      case "throw":
        if (tenantId !== null) throw new BrandNotFoundError(tenantId);
        throw new BrandKitError(
          BrandKitErrorCode.BrandNotFound,
          `No brand matches hostname "${hostname ?? ""}".`,
        );
      default:
        return notFound();
    }
  }

  /**
   * Cheap check used by the proxy: a valid ID that is in the registry. With `loadBrand` the
   * proxy cannot know without loading, so any valid ID passes and the layout decides.
   */
  function isKnownTenant(tenantId: string | null): tenantId is string {
    if (tenantId === null || !isValidBrandId(tenantId)) return false;
    return loadBrand !== undefined || Object.hasOwn((registry as BrandRegistry).brands, tenantId);
  }

  async function fromTenant(
    tenantId: string | null,
    hostname: string | undefined,
  ): Promise<ResolvedBrand> {
    const brand = tenantId !== null && isValidBrandId(tenantId) ? await load(tenantId) : null;
    return brand ?? unknown(hostname, tenantId);
  }

  async function fromInput(input: BrandResolutionInput): Promise<ResolvedBrand> {
    return fromTenant(await resolveTenant(input), input.hostname);
  }

  return {
    async fromHeaders(headers) {
      const input = toInput(headers, trustProxy);
      const forwarded = trustBrandHeader ? headers.get(BRAND_HEADER) : null;
      if (forwarded !== null && forwarded !== "") return fromTenant(forwarded, input.hostname);
      return fromInput(input);
    },
    fromRequest(request) {
      return fromInput(toInput(request.headers, trustProxy, new URL(request.url).pathname));
    },
    fromHostname(hostname) {
      return fromInput({ hostname: readHostname(new Headers({ host: hostname }), false) });
    },
    async forwardHeaders(request) {
      const headers = new Headers(request.headers);
      headers.delete(BRAND_HEADER);
      const tenantId = await resolveTenant(
        toInput(request.headers, trustProxy, new URL(request.url).pathname),
      );
      if (isKnownTenant(tenantId)) headers.set(BRAND_HEADER, tenantId);
      return headers;
    },
  };
}
