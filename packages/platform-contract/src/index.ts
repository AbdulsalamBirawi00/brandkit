/**
 * @brandkit/platform-contract (P8-02): the BrandKit platform's HTTP contract.
 *
 * - `@brandkit/platform-contract/openapi.json` / `openapi.yaml`: the OpenAPI 3.1 document, with
 *   the brand config schema from `@brandkit/core/brand.schema.json` inlined. Generate a client
 *   for any language from it.
 * - This entry: the error codes every response may carry, for TypeScript clients.
 *
 * Design and security model: `docs/planning/PLATFORM.md`.
 */

/** Major version of the HTTP API; every path starts with `/v${PLATFORM_API_VERSION}/`. */
export const PLATFORM_API_VERSION = 1;

/** Stable `code` values of the platform's RFC 9457 problem documents (PLATFORM.md §8). */
export const PlatformErrorCode = {
  Unauthenticated: "BK_P_UNAUTHENTICATED",
  Forbidden: "BK_P_FORBIDDEN",
  NotFound: "BK_P_NOT_FOUND",
  CustomerNotFound: "BK_P_CUSTOMER_NOT_FOUND",
  CustomerNotActive: "BK_P_CUSTOMER_NOT_ACTIVE",
  Conflict: "BK_P_CONFLICT",
  Validation: "BK_P_VALIDATION",
  PreconditionFailed: "BK_P_PRECONDITION_FAILED",
  RateLimited: "BK_P_RATE_LIMITED",
  Internal: "BK_P_INTERNAL",
} as const;

export type PlatformErrorCode = (typeof PlatformErrorCode)[keyof typeof PlatformErrorCode];

/** Narrows an unknown value (e.g. a parsed problem document's `code`) to a platform error code. */
export function isPlatformErrorCode(value: unknown): value is PlatformErrorCode {
  return (
    typeof value === "string" && (Object.values(PlatformErrorCode) as string[]).includes(value)
  );
}
