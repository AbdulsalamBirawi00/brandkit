/** `GET /v1/admin/audit-events` (P8-09): newest first, cursor-paginated. */
import { and, desc, eq, lt } from "drizzle-orm";
import type { Hono } from "hono";
import { z } from "zod";

import { auditEvents } from "../db/schema";
import type { AppEnv } from "../http/context";
import { decodeCursor, page } from "../http/helpers";
import { adminRoute } from "../http/router";
import { parseOrThrow } from "../http/validation";
import { PREFIXED_ID_PATTERN } from "../ids";

import { CUSTOMER_ID, PageQuery } from "./schemas";

const AuditQuery = z.object({
  customerId: z.string().regex(CUSTOMER_ID).optional(),
  actorId: z.string().regex(PREFIXED_ID_PATTERN).optional(),
});

export function auditRoutes(app: Hono<AppEnv>) {
  adminRoute(app, "get", "/v1/admin/audit-events", "support", async (c) => {
    const { db } = c.get("deps");
    const query = c.req.query();
    const { limit, cursor } = parseOrThrow(PageQuery, query);
    const filters = parseOrThrow(AuditQuery, query);
    const before = decodeCursor(cursor);
    // Event IDs are ULIDs, so ordering by ID is ordering by time.
    const rows = await db
      .select()
      .from(auditEvents)
      .where(
        and(
          before === undefined ? undefined : lt(auditEvents.id, before),
          filters.customerId === undefined
            ? undefined
            : and(
                eq(auditEvents.targetType, "customer"),
                eq(auditEvents.targetId, filters.customerId),
              ),
          filters.actorId === undefined ? undefined : eq(auditEvents.actorId, filters.actorId),
        ),
      )
      .orderBy(desc(auditEvents.id))
      .limit(limit + 1);
    const result = page(rows, limit, (row) => row.id);
    return c.json({
      items: result.items.map((row) => ({
        id: row.id,
        at: row.at.toISOString(),
        actor: {
          type: row.actorType,
          id: row.actorId,
          ...(row.actorEmail === null ? {} : { email: row.actorEmail }),
        },
        action: row.action,
        target: { type: row.targetType, id: row.targetId },
        changes: row.changes,
        ip: row.ip,
      })),
      nextCursor: result.nextCursor,
    });
  });
}
