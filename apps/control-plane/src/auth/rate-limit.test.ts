import { describe, expect, it } from "vitest";

import { createRateLimiter } from "./rate-limit";

describe("createRateLimiter", () => {
  it("blocks after the limit until the window ends", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 10_000 });
    expect(limiter.retryAfter("k", 0)).toBe(0);
    limiter.fail("k", 0);
    expect(limiter.retryAfter("k", 1)).toBe(0);
    limiter.fail("k", 1_000);
    expect(limiter.retryAfter("k", 2_000)).toBe(8);
    expect(limiter.retryAfter("other", 2_000)).toBe(0);
    expect(limiter.retryAfter("k", 10_000)).toBe(0);
    limiter.fail("k", 10_000);
    expect(limiter.retryAfter("k", 10_001)).toBe(0);
  });

  it("resets on success", () => {
    const limiter = createRateLimiter({ limit: 1 });
    limiter.fail("k");
    expect(limiter.retryAfter("k")).toBeGreaterThan(0);
    limiter.reset("k");
    expect(limiter.retryAfter("k")).toBe(0);
  });

  it("drops expired keys when full", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 10, maxKeys: 2 });
    limiter.fail("a", 0);
    limiter.fail("b", 0);
    limiter.fail("c", 100);
    expect(limiter.retryAfter("c", 100)).toBeGreaterThan(0);
    expect(limiter.retryAfter("a", 100)).toBe(0);
  });
});
