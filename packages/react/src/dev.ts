/**
 * Development checks. `process.env.NODE_ENV` is written out in full so bundlers replace it;
 * without a bundler (no `process`), the package behaves as in production.
 */
declare const process: { env: Record<string, string | undefined> };

/** True outside production builds. */
export function isDevelopment(): boolean {
  try {
    return process.env.NODE_ENV !== "production";
  } catch {
    return false;
  }
}

/** Throws in development; logs with `console.error` and returns in production (G-12). */
export function failSoft(error: Error): void {
  if (isDevelopment()) throw error;
  console.error(`[BrandKit] ${error.message}`);
}
