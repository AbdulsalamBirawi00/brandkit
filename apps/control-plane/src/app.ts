import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { PlatformErrorCode } from "@brandkit/platform-contract";

import type { Database } from "./db/client";

export interface AppDependencies {
  db: Database;
}

/**
 * The control-plane HTTP app. Every route here must exist in the OpenAPI contract
 * (`contract.test.ts`); admin and runtime routes arrive with P8-06 and P8-08.
 */
export function createApp({ db }: AppDependencies) {
  const app = new Hono();

  app.get("/healthz", async (c) => {
    try {
      await db.execute(sql`select 1`);
      return c.json({ status: "ok" as const });
    } catch {
      return c.json(
        {
          type: "about:blank",
          title: "Service Unavailable",
          status: 503,
          code: PlatformErrorCode.Internal,
          detail: "The control-plane database is unreachable.",
        },
        503,
        { "content-type": "application/problem+json" },
      );
    }
  });

  return app;
}
