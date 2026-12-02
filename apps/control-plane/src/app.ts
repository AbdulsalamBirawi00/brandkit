import { PlatformErrorCode } from "@brandkit/platform-contract";
import { sql } from "drizzle-orm";
import { Hono } from "hono";

import { adminRoutes } from "./admin/admins.routes";
import { customerRoutes } from "./admin/customers.routes";
import { databaseRoutes } from "./admin/databases.routes";
import { productRoutes } from "./admin/products.routes";
import { sessionRoutes } from "./admin/session.routes";
import { PASSWORD_COST } from "./auth/password";
import { createRateLimiter } from "./auth/rate-limit";
import type { AppDependencies, AppEnv } from "./http/context";
import { ProblemError, problemResponse } from "./http/problem";

export type { AppDependencies } from "./http/context";

/**
 * The control-plane HTTP app. Every route here must exist in the OpenAPI contract with the same
 * admin role (`contract.test.ts`); runtime routes arrive with P8-08.
 */
export function createApp(dependencies: AppDependencies) {
  const deps = {
    loginLimiter: createRateLimiter(),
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

  return app;
}
