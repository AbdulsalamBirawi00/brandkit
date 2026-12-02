/**
 * Login rate limit: 5 failed attempts per 15 minutes per email + IP (PLATFORM.md §7.2).
 *
 * In memory, so it is per process. One control-plane process serves the panel; when it runs
 * several, put the limit in front (proxy) as well.
 */
export interface RateLimiter {
  /** Seconds to wait, or 0 when another attempt is allowed. */
  retryAfter(key: string, now?: number): number;
  fail(key: string, now?: number): void;
  reset(key: string): void;
}

export function createRateLimiter({
  limit = 5,
  windowMs = 15 * 60_000,
  maxKeys = 10_000,
} = {}): RateLimiter {
  const attempts = new Map<string, { count: number; resetAt: number }>();

  const prune = (now: number) => {
    for (const [key, entry] of attempts) if (entry.resetAt <= now) attempts.delete(key);
  };

  return {
    retryAfter(key, now = Date.now()) {
      const entry = attempts.get(key);
      if (entry === undefined || entry.resetAt <= now || entry.count < limit) return 0;
      return Math.ceil((entry.resetAt - now) / 1000);
    },
    fail(key, now = Date.now()) {
      const entry = attempts.get(key);
      if (entry === undefined || entry.resetAt <= now) {
        if (attempts.size >= maxKeys) prune(now);
        attempts.set(key, { count: 1, resetAt: now + windowMs });
      } else {
        entry.count += 1;
      }
    },
    reset(key) {
      attempts.delete(key);
    },
  };
}
