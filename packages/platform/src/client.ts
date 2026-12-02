/**
 * Runtime API client (P8-14, PLATFORM.md §5, §9).
 *
 * - `resolveHost` / `getCustomer`: fresh for 30 s, then revalidated with `If-None-Match` (a `304`
 *   costs no body); when the control plane fails, the last answer is served for up to 10 more
 *   minutes (stale-if-error). Unknown customers (`404`) are cached too, so a scan of random hosts
 *   cannot turn into one request each. `401`/`403` are never hidden behind the cache.
 * - `getConnection`: cached for 5 minutes, less than the 10 minutes an old password stays valid
 *   after a rotation (PLATFORM.md §7.4), so pools move to the new `connectionVersion` in time.
 *   While the control plane is down or overloaded (network error, `429`, `5xx`) the last
 *   connection is kept for up to 10 more minutes; any other answer (`404`, `409` not active,
 *   `401`, `403`) drops it at once.
 * - Concurrent calls for the same key share one request.
 *
 * Entries are keyed by hostname or customer ID, never by request, so customers never share data.
 */
import { PlatformErrorCode } from "@brandkit/platform-contract";

import { PlatformError } from "./errors";
import type { Heartbeat, Resolution, RuntimeConnection } from "./types";

export interface PlatformClientOptions {
  /** Base URL of the control plane, e.g. `https://cp.example.com`. */
  url: string;
  /** Service token (`bkst_…`). Frontends: `runtime:resolve` only. */
  token: string;
  /** Default: the global `fetch`. */
  fetch?: typeof fetch;
  /** Clock in ms, for tests. Default `Date.now`. */
  now?: () => number;
  /** How long a resolution is used without asking again. Default 30 s. */
  freshMs?: number;
  /** How much longer a resolution may be served while the control plane fails. Default 10 min. */
  staleIfErrorMs?: number;
  /** How long a connection is reused before asking again. Default 5 min. */
  connectionTtlMs?: number;
  /** Most cached resolutions (oldest go first). Default 10 000. */
  maxEntries?: number;
  /** Per-request timeout. Default 5 s. */
  timeoutMs?: number;
}

export interface PlatformClient {
  /** The customer serving a hostname (the request's trusted host), or `null` if none. */
  resolveHost(hostname: string): Promise<Resolution | null>;
  /** A customer by ID (dedicated deployments: `BRANDKIT_CUSTOMER_ID`), or `null` if out of reach. */
  getCustomer(customerId: string): Promise<Resolution | null>;
  /** The active customer's database connection. Needs `runtime:connection`. Never log it. */
  getConnection(customerId: string): Promise<RuntimeConnection>;
  /** Reports this instance's release and health (call every 60 s). */
  heartbeat(input: Heartbeat): Promise<void>;
  /** Forgets cached answers: one customer's (e.g. on a `customer.updated` webhook) or all. */
  invalidate(customerId?: string): void;
}

interface Entry<T> {
  value: T;
  etag: string | undefined;
  fetchedAt: number;
}

/** `Pos.Acme.com.:443` → `pos.acme.com`. */
export function normalizeHost(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
}

export function createPlatformClient(options: PlatformClientOptions): PlatformClient {
  const {
    token,
    now = Date.now,
    freshMs = 30_000,
    staleIfErrorMs = 10 * 60_000,
    connectionTtlMs = 5 * 60_000,
    maxEntries = 10_000,
    timeoutMs = 5_000,
  } = options;
  const base = options.url.replace(/\/+$/, "");
  const doFetch = options.fetch ?? fetch;
  const resolutions = new Map<string, Entry<Resolution | null>>();
  const connections = new Map<string, Entry<RuntimeConnection>>();
  const inflight = new Map<string, Promise<unknown>>();

  /** Keeps a map within `maxEntries`, dropping the least recently stored. */
  function store<T>(map: Map<string, Entry<T>>, key: string, entry: Entry<T>) {
    map.delete(key);
    map.set(key, entry);
    while (map.size > maxEntries) {
      const oldest = map.keys().next().value;
      if (oldest === undefined) break;
      map.delete(oldest);
    }
  }

  async function request(path: string, init: RequestInit = {}): Promise<Response> {
    try {
      return await doFetch(`${base}${path}`, {
        ...init,
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/json",
          ...(init.headers as Record<string, string> | undefined),
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new PlatformError(
        `The control plane could not be reached (${path.split("?")[0] ?? ""}).`,
        {
          status: 0,
          cause: error,
        },
      );
    }
  }

  async function failure(response: Response, path: string): Promise<PlatformError> {
    let code: unknown;
    let detail = "";
    try {
      const problem = (await response.json()) as { code?: unknown; detail?: unknown };
      code = problem.code;
      if (typeof problem.detail === "string") detail = `: ${problem.detail}`;
    } catch {
      // Not a problem document.
    }
    const retryAfter = Number(response.headers.get("retry-after"));
    return new PlatformError(`${path.split("?")[0] ?? ""} answered ${response.status}${detail}`, {
      status: response.status,
      code,
      retryAfter: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
    });
  }

  /** One request per key at a time. */
  function once<T>(key: string, run: () => Promise<T>): Promise<T> {
    const running = inflight.get(key) as Promise<T> | undefined;
    if (running !== undefined) return running;
    const promise = run().finally(() => inflight.delete(key));
    inflight.set(key, promise);
    return promise;
  }

  async function resolution(key: string, path: string): Promise<Resolution | null> {
    const cached = resolutions.get(key);
    if (cached !== undefined && now() - cached.fetchedAt < freshMs) return cached.value;
    return once(key, async () => {
      const stale = () =>
        cached !== undefined && now() - cached.fetchedAt < freshMs + staleIfErrorMs;
      let response: Response;
      try {
        response = await request(
          path,
          cached?.etag === undefined ? {} : { headers: { "if-none-match": cached.etag } },
        );
      } catch (error) {
        if (stale()) return (cached as Entry<Resolution | null>).value;
        throw error;
      }
      if (response.status === 304 && cached !== undefined) {
        store(resolutions, key, { ...cached, fetchedAt: now() });
        return cached.value;
      }
      if (response.ok) {
        const value = (await response.json()) as Resolution;
        const etag = response.headers.get("etag") ?? undefined;
        store(resolutions, key, { value, etag, fetchedAt: now() });
        // The same answer by ID: a brand loader asking next costs no request.
        if (key.startsWith("host:")) {
          store(resolutions, `id:${value.customer.id}`, { value, etag, fetchedAt: now() });
        }
        return value;
      }
      const error = await failure(response, path);
      if (error.code === PlatformErrorCode.CustomerNotFound) {
        store(resolutions, key, { value: null, etag: undefined, fetchedAt: now() });
        return null;
      }
      // A revoked or under-scoped token must stop working, cache or not.
      if (response.status !== 401 && response.status !== 403 && stale()) {
        return (cached as Entry<Resolution | null>).value;
      }
      throw error;
    });
  }

  return {
    resolveHost(hostname) {
      const host = normalizeHost(hostname);
      if (host === "") return Promise.resolve(null);
      return resolution(`host:${host}`, `/v1/runtime/resolve?host=${encodeURIComponent(host)}`);
    },

    getCustomer(customerId) {
      return resolution(
        `id:${customerId}`,
        `/v1/runtime/customers/${encodeURIComponent(customerId)}`,
      );
    },

    getConnection(customerId) {
      const cached = connections.get(customerId);
      if (cached !== undefined && now() - cached.fetchedAt < connectionTtlMs) {
        return Promise.resolve(cached.value);
      }
      return once(`connection:${customerId}`, async () => {
        const path = `/v1/runtime/customers/${encodeURIComponent(customerId)}/connection`;
        const stale = () =>
          cached !== undefined && now() - cached.fetchedAt < connectionTtlMs + staleIfErrorMs;
        let response: Response;
        try {
          response = await request(path);
        } catch (error) {
          if (stale()) return (cached as Entry<RuntimeConnection>).value;
          throw error;
        }
        if (!response.ok) {
          const error = await failure(response, path);
          if ((response.status === 429 || response.status >= 500) && stale()) {
            return (cached as Entry<RuntimeConnection>).value;
          }
          connections.delete(customerId);
          throw error;
        }
        const value = (await response.json()) as RuntimeConnection;
        store(connections, customerId, { value, etag: undefined, fetchedAt: now() });
        return value;
      });
    },

    async heartbeat(input) {
      const path = "/v1/runtime/heartbeat";
      const response = await request(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!response.ok) throw await failure(response, path);
    },

    invalidate(customerId) {
      if (customerId === undefined) {
        resolutions.clear();
        connections.clear();
        return;
      }
      connections.delete(customerId);
      for (const [key, entry] of resolutions) {
        if (key === `id:${customerId}` || entry.value?.customer.id === customerId) {
          resolutions.delete(key);
        }
      }
    },
  };
}
