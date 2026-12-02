/**
 * `/v1/admin/jobs` (P8-11): job progress for the panel, and owner actions to resume a failed or
 * paused job or to cancel one. A running job stops after its current step (the worker checks).
 *
 * Fleet migrations (P8-12): resuming a fleet job puts its failed children back to waiting;
 * cancelling it cancels its open children too. Waiting children count as `queued`.
 */
import { and, count, desc, eq, inArray, lt, sql } from "drizzle-orm";
import type { Hono } from "hono";
import { z } from "zod";

import { audit } from "../audit";
import type { Database } from "../db/client";
import { JOB_STATUSES } from "../db/enums";
import { customers, jobs } from "../db/schema";
import type { AppContext, AppEnv } from "../http/context";
import { decodeCursor, page, param, pgCode, single, UNIQUE_VIOLATION } from "../http/helpers";
import { conflict, notFound } from "../http/problem";
import { adminRoute } from "../http/router";
import { parseOrThrow } from "../http/validation";
import { PREFIXED_ID_PATTERN } from "../ids";

import { jobView } from "./read-models";
import { CUSTOMER_ID, PageQuery } from "./schemas";

type JobRow = typeof jobs.$inferSelect;

const JobQuery = z.object({
  customerId: z.string().regex(CUSTOMER_ID).optional(),
  parentId: z.string().regex(PREFIXED_ID_PATTERN).optional(),
  status: z.enum(JOB_STATUSES).optional(),
});

/** Child counts of fleet jobs, for all given jobs in one query. */
async function childCounts(db: Database, rows: JobRow[]) {
  const parents = rows.filter((row) => row.kind === "fleet-migrate").map((row) => row.id);
  if (parents.length === 0) return new Map<string, Record<string, number>>();
  const counted = await db
    .select({ parentId: jobs.parentId, status: jobs.status, n: count() })
    .from(jobs)
    .where(inArray(jobs.parentId, parents))
    .groupBy(jobs.parentId, jobs.status);
  const result = new Map<string, Record<string, number>>(
    parents.map((id) => [id, { total: 0, succeeded: 0, failed: 0, running: 0, queued: 0 }]),
  );
  for (const row of counted) {
    const entry = result.get(row.parentId ?? "");
    if (entry === undefined) continue;
    entry["total"] = (entry["total"] ?? 0) + row.n;
    // A paused child waits for its batch.
    const status = row.status === "paused" ? "queued" : row.status;
    if (status in entry) entry[status] = (entry[status] ?? 0) + row.n;
  }
  return result;
}

export async function jobViews(db: Database, rows: JobRow[]) {
  const children = await childCounts(db, rows);
  return rows.map((row) => {
    const counts = children.get(row.id);
    return { ...jobView(row), ...(counts === undefined ? {} : { children: counts }) };
  });
}

async function loadJob(c: AppContext) {
  const [row] = await c
    .get("deps")
    .db.select()
    .from(jobs)
    .where(eq(jobs.id, param(c, "jobId")));
  if (row === undefined) throw notFound("Job");
  return row;
}

export function jobRoutes(app: Hono<AppEnv>) {
  adminRoute(app, "get", "/v1/admin/jobs", "support", async (c) => {
    const { db } = c.get("deps");
    const query = c.req.query();
    const { limit, cursor } = parseOrThrow(PageQuery, query);
    const filters = parseOrThrow(JobQuery, query);
    const before = decodeCursor(cursor);
    // Job IDs are ULIDs: newest first.
    const rows = await db
      .select()
      .from(jobs)
      .where(
        and(
          before === undefined ? undefined : lt(jobs.id, before),
          filters.customerId === undefined ? undefined : eq(jobs.customerId, filters.customerId),
          filters.parentId === undefined ? undefined : eq(jobs.parentId, filters.parentId),
          filters.status === undefined ? undefined : eq(jobs.status, filters.status),
        ),
      )
      .orderBy(desc(jobs.id))
      .limit(limit + 1);
    const result = page(rows, limit, (row) => row.id);
    return c.json({ items: await jobViews(db, result.items), nextCursor: result.nextCursor });
  });

  adminRoute(app, "get", "/v1/admin/jobs/:jobId", "support", async (c) => {
    const [view] = await jobViews(c.get("deps").db, [await loadJob(c)]);
    return c.json(view);
  });

  adminRoute(app, "post", "/v1/admin/jobs/:jobId/resume", "owner", async (c) => {
    const { db, now } = c.get("deps");
    const job = await loadJob(c);
    if (job.status !== "failed" && job.status !== "paused") {
      throw conflict(`Only failed or paused jobs can be resumed (this one is ${job.status}).`);
    }
    const at = now();
    try {
      const resumed = await db.transaction(async (tx) => {
        if (job.kind === "provision" && job.customerId !== null) {
          const [customer] = await tx
            .update(customers)
            .set({ status: "provisioning", version: sql`${customers.version} + 1`, updatedAt: at })
            .where(and(eq(customers.id, job.customerId), eq(customers.status, "failed")))
            .returning({ id: customers.id });
          if (customer === undefined && job.status === "failed") {
            throw conflict("The customer is no longer failed; nothing to resume.");
          }
        }
        if (job.kind === "fleet-migrate") {
          await tx
            .update(jobs)
            .set({
              status: "paused",
              attempts: 0,
              error: null,
              runAfter: at,
              finishedAt: null,
              lockedBy: null,
              lockedAt: null,
            })
            .where(and(eq(jobs.parentId, job.id), eq(jobs.status, "failed")));
        }
        const row = single(
          await tx
            .update(jobs)
            .set({
              status: "queued",
              attempts: 0,
              error: null,
              runAfter: at,
              finishedAt: null,
              lockedBy: null,
              lockedAt: null,
            })
            .where(eq(jobs.id, job.id))
            .returning(),
        );
        await audit(tx, c, {
          action: "job.resume",
          target: { type: "job", id: job.id },
          changes: { kind: job.kind, status: { from: job.status, to: "queued" } },
        });
        return row;
      });
      const [view] = await jobViews(db, [resumed]);
      return c.json(view, 202);
    } catch (error) {
      if (pgCode(error) === UNIQUE_VIOLATION) {
        throw conflict("Another job is open for this customer. Wait for it or cancel it.");
      }
      throw error;
    }
  });

  adminRoute(app, "post", "/v1/admin/jobs/:jobId/cancel", "owner", async (c) => {
    const { db, now } = c.get("deps");
    const job = await loadJob(c);
    if (job.status !== "queued" && job.status !== "running" && job.status !== "paused") {
      throw conflict(`Only open jobs can be cancelled (this one is ${job.status}).`);
    }
    const at = now();
    const cancelled = await db.transaction(async (tx) => {
      const row = single(
        await tx
          .update(jobs)
          .set({
            status: "cancelled",
            // A running job is finished by its worker after the current step.
            ...(job.status === "running" ? {} : { finishedAt: at }),
          })
          .where(eq(jobs.id, job.id))
          .returning(),
      );
      if (job.kind === "fleet-migrate") {
        // Waiting and queued children never start; a running one stops after its step.
        await tx
          .update(jobs)
          .set({ status: "cancelled", finishedAt: at })
          .where(and(eq(jobs.parentId, job.id), inArray(jobs.status, ["queued", "paused"])));
        await tx
          .update(jobs)
          .set({ status: "cancelled" })
          .where(and(eq(jobs.parentId, job.id), eq(jobs.status, "running")));
      }
      if (job.status !== "running" && job.kind === "provision" && job.customerId !== null) {
        await tx
          .update(customers)
          .set({ status: "failed", version: sql`${customers.version} + 1`, updatedAt: at })
          .where(and(eq(customers.id, job.customerId), eq(customers.status, "provisioning")));
      }
      await audit(tx, c, {
        action: "job.cancel",
        target: { type: "job", id: job.id },
        changes: { kind: job.kind, status: { from: job.status, to: "cancelled" } },
      });
      return row;
    });
    const [view] = await jobViews(db, [cancelled]);
    return c.json(view, 202);
  });
}
