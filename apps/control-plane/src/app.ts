import { PlatformErrorCode } from "@brandkit/platform-contract";
import { sql } from "drizzle-orm";
import { Hono } from "hono";

import { adminRoutes } from "./admin/admins.routes";
import { auditRoutes } from "./admin/audit.routes";
import { customerRoutes } from "./admin/customers.routes";
import { databaseRoutes } from "./admin/databases.routes";
import { instanceRoutes } from "./admin/instances.routes";
import { jobRoutes } from "./admin/jobs.routes";
import { migrationRoutes } from "./admin/migrations.routes";
import { productRoutes } from "./admin/products.routes";
import { serverRoutes } from "./admin/servers.routes";
import { sessionRoutes } from "./admin/session.routes";
import { webhookRoutes } from "./admin/webhooks.routes";
import { PASSWORD_COST } from "./auth/password";
import { createRateLimiter } from "./auth/rate-limit";
import { createDrivers } from "./drivers";
import type { AppDependencies, AppEnv } from "./http/context";
import { ProblemError, problemResponse } from "./http/problem";
import { oneTimeRoutes } from "./one-time.routes";
import { runtimeRoutes } from "./runtime/runtime.routes";

export type { AppDependencies } from "./http/context";

/**
 * The control-plane HTTP app. Every route here must exist in the OpenAPI contract with the same
 * admin role or runtime scopes (`contract.test.ts`).
 */
export function createApp(dependencies: AppDependencies) {
  const deps = {
    loginLimiter: createRateLimiter(),
    // Per service token: generous, since an instance resolves on every cache miss.
    runtimeLimiter: createRateLimiter({ limit: 1200, windowMs: 60_000, maxKeys: 100_000 }),
    allowPrivateWebhooks: false,
    drivers: createDrivers(),
    passwordCost: PASSWORD_COST,
    now: () => new Date(),
    ...dependencies,
  };
  const app = new Hono<AppEnv>();

  app.use(async (c, next) => {
    c.set("deps", deps);
    await next();
  });

  app.onError((error, c) => {
    if (error instanceof ProblemError) {
      return problemResponse(c, error.code, error.detail, {
        ...(error.options.issues === undefined ? {} : { issues: error.options.issues }),
        ...(error.options.headers === undefined ? {} : { headers: error.options.headers }),
      });
    }
    // Details stay in server logs; responses never carry stack traces, SQL or secrets.
    console.error(`control-plane: ${c.req.method} ${c.req.path} failed:`, error);
    return problemResponse(c, PlatformErrorCode.Internal, "Unexpected error.");
  });

  app.notFound((c) => problemResponse(c, PlatformErrorCode.NotFound, "No such endpoint."));

  app.get("/healthz", async (c) => {
    try {
      await deps.db.execute(sql`select 1`);
      return c.json({ status: "ok" as const });
    } catch {
      return problemResponse(
        c,
        PlatformErrorCode.Internal,
        "The control-plane database is unreachable.",
        { status: 503 },
      );
    }
  });

  sessionRoutes(app);
  adminRoutes(app);
  productRoutes(app);
  customerRoutes(app);
  databaseRoutes(app);
  serverRoutes(app);
  jobRoutes(app);
  migrationRoutes(app);
  instanceRoutes(app);
  webhookRoutes(app);
  auditRoutes(app);
  runtimeRoutes(app);
  oneTimeRoutes(app);

  return app;
}
