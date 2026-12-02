/**
 * The `fleet-migrate` job (P8-12, PLATFORM.md §6.4): moves every customer database of a product to
 * one release, in batches, through `migrate` child jobs (see `migrate.ts`).
 *
 * Children are created with the parent, all `paused` (waiting). Each time the worker picks the
 * parent up it looks at its children, never at the customers themselves:
 *
 * - `maxFailures` children failed → the parent pauses; waiting children stay waiting. Resuming
 *   (jobs API) puts the failed children back to waiting and the parent back in the queue.
 * - fewer than `batchSize` children queued or running → the next waiting ones are queued, oldest
 *   first, so at most `batchSize` customers migrate at a time (a rolling batch).
 * - nothing waiting, queued or running → the parent finishes: `succeeded`, or `failed` when some
 *   children failed under the threshold, and `migration.finished` is sent.
 * - otherwise the parent checks again after {@link FLEET_POLL_MS}.
 *
 * Every write checks the parent is still `running`, so a cancel (which also cancels the open
 * children) wins over the worker.
 */
import { and, asc, count, eq, inArray } from "drizzle-orm";

import { auditSystem } from "../audit";
import type { JobStatus } from "../db/enums";
import { jobs } from "../db/schema";
import { emitEvents } from "../webhooks";

import type { JobRow, WorkerDependencies } from "./steps";

/** Pause between two looks at the children of a running fleet job. */
export const FLEET_POLL_MS = 5_000;
export const DEFAULT_BATCH_SIZE = 10;
export const DEFAULT_MAX_FAILURES = 1;

export interface FleetParams {
  batchSize: number;
  maxFailures: number;
}

export function fleetParams(job: Pick<JobRow, "params">): FleetParams {
  const number = (key: string, fallback: number) => {
    const value = job.params[key];
    return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : fallback;
  };
  return {
    batchSize: number("batchSize", DEFAULT_BATCH_SIZE),
    maxFailures: number("maxFailures", DEFAULT_MAX_FAILURES),
  };
}

/** Children per status, for one parent, in one query. */
export async function childStatusCounts(db: WorkerDependencies["db"], parentId: string) {
  const rows = await db
    .select({ status: jobs.status, n: count() })
    .from(jobs)
    .where(eq(jobs.parentId, parentId))
    .groupBy(jobs.status);
  const counts: Record<JobStatus, number> = {
    queued: 0,
    running: 0,
    paused: 0,
    succeeded: 0,
    failed: 0,
    cancelled: 0,
  };
  for (const row of rows) counts[row.status as JobStatus] = row.n;
  return counts;
}

export type FleetOutcome = "waiting" | "paused" | "succeeded" | "failed" | "cancelled";

export async function fleetMigrate(job: JobRow, deps: WorkerDependencies): Promise<FleetOutcome> {
  const { db, now } = deps;
  const { batchSize, maxFailures } = fleetParams(job);
  const at = now();
  const counts = await childStatusCounts(db, job.id);
  const inFlight = counts.queued + counts.running;
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const ours = and(eq(jobs.id, job.id), eq(jobs.status, "running"));

  /** The parent was cancelled while we looked: close it (its children were cancelled too). */
  const cancelled = async () => {
    await db.update(jobs).set({ finishedAt: at }).where(eq(jobs.id, job.id));
    return "cancelled" as const;
  };

  if (counts.failed >= maxFailures) {
    const [paused] = await db
      .update(jobs)
      .set({
        status: "paused",
        error: `${counts.failed} of ${total} customers failed (limit ${maxFailures}); ${counts.paused} wait. Resume to retry the failed ones and continue, or cancel.`,
        lockedBy: null,
        lockedAt: null,
      })
      .where(ours)
      .returning({ id: jobs.id });
    return paused === undefined ? cancelled() : "paused";
  }

  if (counts.paused === 0 && inFlight === 0) {
    const status = counts.failed > 0 ? "failed" : "succeeded";
    const error =
      counts.failed > 0
        ? `${counts.failed} of ${total} customers failed. Resume to retry them.`
        : null;
    const finished = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(jobs)
        .set({ status, error, finishedAt: at, lockedBy: null, lockedAt: null })
        .where(ours)
        .returning({ id: jobs.id });
      if (row === undefined) return false;
      const children = {
        total,
        succeeded: counts.succeeded,
        failed: counts.failed,
        cancelled: counts.cancelled,
      };
      await auditSystem(
        tx,
        [
          {
            action: "fleet-migration.finish",
            target: { type: "job", id: job.id },
            changes: { status: { from: "running", to: status }, release: job.release, children },
          },
        ],
        at,
      );
      await emitEvents(
        tx,
        [
          {
            type: "migration.finished",
            productId: job.productId,
            data: {
              job: { id: job.id, productId: job.productId, release: job.release, status },
              children,
            },
          },
        ],
        at,
      );
      return true;
    });
    return finished ? status : cancelled();
  }

  // Still going: start the next waiting children, then look again later.
  const requeued = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(jobs)
      .set({
        status: "queued",
        error: null,
        runAfter: new Date(at.getTime() + FLEET_POLL_MS),
        lockedBy: null,
        lockedAt: null,
      })
      .where(ours)
      .returning({ id: jobs.id });
    if (row === undefined) return false;
    const room = Math.min(batchSize - inFlight, counts.paused);
    if (room > 0) {
      const next = tx
        .select({ id: jobs.id })
        .from(jobs)
        .where(and(eq(jobs.parentId, job.id), eq(jobs.status, "paused")))
        .orderBy(asc(jobs.id))
        .limit(room);
      await tx
        .update(jobs)
        .set({ status: "queued", runAfter: at })
        .where(and(inArray(jobs.id, next), eq(jobs.status, "paused")));
    }
    return true;
  });
  return requeued ? "waiting" : cancelled();
}
