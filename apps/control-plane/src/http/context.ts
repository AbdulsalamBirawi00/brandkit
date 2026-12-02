import type { Context } from "hono";

import type { PasswordCost } from "../auth/password";
import type { RateLimiter } from "../auth/rate-limit";
import type { Database } from "../db/client";
import type { AdminRole } from "../db/enums";
import type { DatabaseDrivers } from "../drivers/types";
import type { SecretBox } from "../secrets";

export interface AppDependencies {
  db: Database;
  secrets: SecretBox;
  /** Login limiter (default: 5 failures per 15 minutes per email + IP). */
  loginLimiter?: RateLimiter;
  /** argon2id cost for new password hashes (tests pass a cheaper one). */
  passwordCost?: PasswordCost;
  /** Header set by a trusted reverse proxy with the client IP (e.g. `x-forwarded-for`). */
  trustedProxyHeader?: string;
  /** Runtime API limiter, counted per service token (default: 1,200 requests per minute). */
  runtimeLimiter?: RateLimiter;
  /** Allow webhooks to private, loopback and link-local addresses (local development only). */
  allowPrivateWebhooks?: boolean;
  /** Customer-database drivers (default: PostgreSQL and SQL Server over the network). */
  drivers?: DatabaseDrivers;
  /** Public base URL of the control plane, written into deployment bundles (P8-13). */
  publicUrl?: string;
  /** Clock, for tests. */
  now?: () => Date;
}

export interface SignedInAdmin {
  id: string;
  email: string;
  role: AdminRole;
  sessionIdHash: string;
  csrfToken: string;
  expiresAt: Date;
}

/** The service token of a runtime request and what it may reach (PLATFORM.md §4, §7.1). */
export interface RuntimeCaller {
  tokenId: string;
  instanceId: string;
  productId: string;
  kind: "shared" | "dedicated";
  /** Dedicated instances only: the one customer they serve. */
  customerId: string | null;
  scopes: string[];
}

export interface AppEnv {
  Variables: {
    deps: Required<Omit<AppDependencies, "trustedProxyHeader" | "publicUrl">> &
      Pick<AppDependencies, "trustedProxyHeader" | "publicUrl">;
    admin: SignedInAdmin;
    caller: RuntimeCaller;
  };
}

export type AppContext = Context<AppEnv>;
