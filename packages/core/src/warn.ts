/**
 * Development-only warnings. Core has no Node or DOM types, so the two globals it needs are
 * declared here. `process.env.NODE_ENV` is written out in full so bundlers can replace it; when
 * it is missing (plain browser, no bundler) warnings stay off.
 */
declare const process: { env: Record<string, string | undefined> };
declare const console: { warn: (...args: unknown[]) => void };

/** True outside production builds. */
export function isDevelopment(): boolean {
  try {
    return process.env.NODE_ENV !== "production";
  } catch {
    return false;
  }
}

/** Prints `[BrandKit] message` with `console.warn` in development only. */
export function warn(message: string): void {
  if (!isDevelopment()) return;
  try {
    console.warn(`[BrandKit] ${message}`);
  } catch {
    // No console available: nothing to do.
  }
}
