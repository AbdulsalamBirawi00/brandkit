import type { Context } from "hono";

import type { PasswordCost } from "../auth/password";
import type { RateLimiter } from "../auth/rate-limit";
import type { Database } from "../db/client";
import type { AdminRole } from "../db/enums";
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

export interface AppEnv {
  Variables: {
    deps: Required<Omit<AppDependencies, "trustedProxyHeader">> &
      Pick<AppDependencies, "trustedProxyHeader">;
    admin: SignedInAdmin;
  };
}

export type AppContext = Context<AppEnv>;
