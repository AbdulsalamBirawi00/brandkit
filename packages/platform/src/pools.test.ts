import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createPoolCache } from "./pools";
import type { RuntimeConnection } from "./types";

const connection = (version: number): RuntimeConnection => ({
  engine: "postgres",
  connectionString: `postgres://u:p${version}@db/x`,
  connectionVersion: version,
});

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("createPoolCache", () => {
  it("opens one pool per customer and connection version", async () => {
    let version = 1;
    const opened: string[] = [];
    const closed: string[] = [];
    const pools = createPoolCache({
      client: {
        getConnection: (id) =>
          Promise.resolve({ ...connection(version), engine: "postgres", connectionString: id }),
      },
      open: (c, id) => {
        opened.push(`${id}@${c.connectionVersion}`);
        return `${id}@${c.connectionVersion}`;
      },
      close: (pool) => closed.push(pool),
      closeDelayMs: 1_000,
    });
    const [a, b] = await Promise.all([pools.get("acme"), pools.get("acme")]);
    expect(a).toBe("acme@1");
    expect(b).toBe("acme@1");
    expect(await pools.get("globex")).toBe("globex@1");
    expect(opened).toEqual(["acme@1", "globex@1"]);

    // A rotated password: a new pool; the old one closes after the delay.
    version = 2;
    expect(await pools.get("acme")).toBe("acme@2");
    expect(closed).toEqual([]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(closed).toEqual(["acme@1"]);

    await pools.closeAll();
    // Shutdown closes the current pools (the retired one was closed already).
    expect(closed).toEqual(["acme@1", "acme@2", "globex@1"]);
  });

  it("tries again after a pool failed to open", async () => {
    let fail = true;
    const pools = createPoolCache({
      client: { getConnection: () => Promise.resolve(connection(1)) },
      open: () => {
        if (fail) throw new Error("cannot connect");
        return "pool";
      },
    });
    await expect(pools.get("acme")).rejects.toThrow("cannot connect");
    fail = false;
    expect(await pools.get("acme")).toBe("pool");
    // Without `close`, retiring and closing are no-ops.
    await pools.closeAll();
  });

  it("passes connection errors through", async () => {
    const pools = createPoolCache({
      client: { getConnection: () => Promise.reject(new Error("not active")) },
      open: () => "pool",
    });
    await expect(pools.get("acme")).rejects.toThrow("not active");
  });

  it("retires without closing when no close function is given", async () => {
    let version = 1;
    const pools = createPoolCache({
      client: { getConnection: () => Promise.resolve(connection(version)) },
      open: (c) => c.connectionVersion,
    });
    expect(await pools.get("acme")).toBe(1);
    version = 2;
    expect(await pools.get("acme")).toBe(2);
    await vi.runAllTimersAsync();
  });
});
