/**
 * Per-customer connection pools (P8-14, PLATFORM.md §5.1): one pool per customer, keyed by
 * customer ID + `connectionVersion`, never by hostname. When the version changes (password
 * rotation) a new pool opens and the old one closes after `closeDelayMs`, so queries still
 * running on it can finish.
 *
 * Bring your own driver: `open` gets the connection and returns whatever pool your database
 * library uses (`pg.Pool`, `mssql.ConnectionPool`, Prisma, …).
 */
import type { PlatformClient } from "./client";
import type { RuntimeConnection } from "./types";

export interface PoolCacheOptions<Pool> {
  client: Pick<PlatformClient, "getConnection">;
  open: (connection: RuntimeConnection, customerId: string) => Pool | Promise<Pool>;
  close?: (pool: Pool) => unknown;
  /** Delay before an outdated pool is closed. Default 60 s. */
  closeDelayMs?: number;
}

export interface PoolCache<Pool> {
  /** The customer's pool, opened on first use and replaced when its connection changes. */
  get(customerId: string): Promise<Pool>;
  /** Closes every pool now (shutdown). */
  closeAll(): Promise<void>;
}

export function createPoolCache<Pool>(options: PoolCacheOptions<Pool>): PoolCache<Pool> {
  const { client, open, close, closeDelayMs = 60_000 } = options;
  const pools = new Map<string, { version: number; pool: Promise<Pool> }>();

  const retire = (pool: Promise<Pool>) => {
    if (close === undefined) return;
    const timer = setTimeout(() => {
      void pool.then(close, () => undefined);
    }, closeDelayMs);
    (timer as { unref?: () => void }).unref?.();
  };

  return {
    async get(customerId) {
      const connection = await client.getConnection(customerId);
      const current = pools.get(customerId);
      if (current?.version === connection.connectionVersion) return current.pool;
      const pool = Promise.resolve().then(() => open(connection, customerId));
      pools.set(customerId, { version: connection.connectionVersion, pool });
      // A pool that failed to open is not kept: the next call tries again.
      pool.catch(() => {
        if (pools.get(customerId)?.pool === pool) pools.delete(customerId);
      });
      if (current !== undefined) retire(current.pool);
      return pool;
    },

    async closeAll() {
      const all = [...pools.values()].map((entry) => entry.pool);
      pools.clear();
      if (close === undefined) return;
      await Promise.allSettled(all.map((pool) => pool.then(close)));
    },
  };
}
