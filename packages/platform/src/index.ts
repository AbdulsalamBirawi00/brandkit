/**
 * @brandkit/platform (P8-14): TypeScript SDK for the BrandKit platform's runtime API
 * (`docs/planning/PLATFORM.md` §5). Use it in your product's backend and server-side frontend:
 *
 * - {@link createPlatformClient}: resolve the customer by hostname or ID (cached, `ETag`,
 *   stale-if-error), get its database connection, send heartbeats;
 * - {@link createPoolCache}: one database pool per customer and connection version;
 * - {@link requireModule} / {@link requireActive}: guards on the resolved customer;
 * - {@link platformBrandSource}: brands for `createBrandResolver` in `@brandkit/next/server`.
 */
export { PLATFORM_API_VERSION, PlatformErrorCode } from "@brandkit/platform-contract";

export { platformBrandSource } from "./brand";
export type { PlatformBrandSource } from "./brand";
export { createPlatformClient, normalizeHost } from "./client";
export type { PlatformClient, PlatformClientOptions } from "./client";
export { CustomerNotActiveError, ModuleNotEnabledError, PlatformError } from "./errors";
export { hasModule, requireActive, requireModule } from "./modules";
export { createPoolCache } from "./pools";
export type { PoolCache, PoolCacheOptions } from "./pools";
export type { CustomerStatus, Heartbeat, Resolution, RuntimeConnection } from "./types";
