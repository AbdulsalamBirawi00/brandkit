/**
 * The job worker (P8-11, PLATFORM.md §6). Claims due jobs with `FOR UPDATE SKIP LOCKED`, so any
 * number of workers can share one queue, and runs them one after another.
 *
 * Handled here: `provision`, `delete` (purge after the grace period), `deliver-webhook`, the
 * fleet migrations `fleet-migrate` + `migrate` (P8-12) and `switch-hosting` (P8-13).
 * `suspend` and `rotate-connection` stay queued until their tasks land.
 */
import { hostname } from "node:os";

import { and, asc, eq, inArray, lt, lte } from "drizzle-orm";

import type { JobKind } from "../db/enums";
import { jobs } from "../db/schema";
import { deliverWebhook } from "../webhooks";

import { fleetMigrate } from "./fleet";
import { migrate } from "./migrate";
import { provision } from "./provision";
import { switchHostingJob } from "./switch-hosting";
import { purge } from "./purge";
import type { JobRow, Outcome, WorkerDependencies } from "./steps";

/** A running job whose worker has been silent this long is given to another worker. */
const STALE_LOCK_MS = 15 * 60_000;

const HANDLERS: Partial<
  Record<JobKind, (job: JobRow, deps: WorkerDependencies) => Promise<unknown>>
> = {
  provision,
  delete: purge,
  "deliver-webhook": deliverWebhook,
  migrate,
  "fleet-migrate": fleetMigrate,
  "switch-hosting": switchHostingJob,
};
export const HANDLED_KINDS = Object.keys(HANDLERS) as JobKind[];

export interface WorkerOptions {
  /** Shown in `locked_by`. Default `<hostname>:<pid>`. */
  id?: string;
  /** Jobs claimed per tick. Default 5. */
  batchSize?: number;
  /** Pause between empty ticks. Default 2 s. */
  pollMs?: number;
}

export function createWorker(deps: WorkerDependencies, options: WorkerOptions = {}) {
  const id = options.id ?? `${hostname()}:${process.pid}`;
  const batchSize = options.batchSize ?? 5;
  const pollMs = options.pollMs ?? 2000;
  const { db, now } = deps;

  /** Puts jobs of a vanished worker back in the queue (their steps resume where they stopped). */
  async function recoverStale() {
    const at = now();
    await db
      .update(jobs)
      .set({ status: "queued", lockedBy: null, lockedAt: null })
      .where(
        and(eq(jobs.status, "running"), lt(jobs.lockedAt, new Date(at.getTime() - STALE_LOCK_MS))),
      );
  }

  async function claim(): Promise<JobRow[]> {
    const at = now();
    const due = db
      .select({ id: jobs.id })
      .from(jobs)
      .where(
        and(eq(jobs.status, "queued"), lte(jobs.runAfter, at), inArray(jobs.kind, HANDLED_KINDS)),
      )
      .orderBy(asc(jobs.runAfter), asc(jobs.id))
      .limit(batchSize)
      .for("update", { skipLocked: true });
    return db
      .update(jobs)
      .set({ status: "running", lockedBy: id, lockedAt: at })
      .where(and(inArray(jobs.id, due), eq(jobs.status, "queued")))
      .returning();
  }

  async function run(job: JobRow): Promise<Outcome | string> {
    const handler = HANDLERS[job.kind as JobKind];
    try {
      return String(await handler?.(job, deps));
    } catch (error) {
      // A bug or an outage outside the step bookkeeping: put the job back for a later try.
      console.error(`control-plane worker: job ${job.id} (${job.kind}) crashed:`, error);
      await db
        .update(jobs)
        .set({
          status: "queued",
          lockedBy: null,
          lockedAt: null,
          error: error instanceof Error ? error.message : String(error),
          runAfter: new Date(now().getTime() + 60_000),
        })
        .where(and(eq(jobs.id, job.id), eq(jobs.status, "running")));
      return "crashed";
    }
  }

  /** One pass: recover, claim, run. Resolves with each claimed job's outcome. */
  async function tick() {
    await recoverStale();
    const claimed = await claim();
    const outcomes: { id: string; kind: string; outcome: string }[] = [];
    // One job at a time: each one already talks to a database server or a product.
    for (const job of claimed) {
      outcomes.push({ id: job.id, kind: job.kind, outcome: await run(job) });
    }
    return outcomes;
  }

  let stopping = false;
  let loop: Promise<void> | undefined;

  return {
    id,
    tick,
    /** Runs ticks until {@link stop}; empty ticks wait `pollMs`. */
    start() {
      stopping = false;
      loop ??= (async () => {
        while (!stopping) {
          try {
            const outcomes = await tick();
            for (const { id: jobId, kind, outcome } of outcomes) {
              console.log(`control-plane worker: ${kind} ${jobId} → ${outcome}`);
            }
            if (outcomes.length === 0) await new Promise((resolve) => setTimeout(resolve, pollMs));
          } catch (error) {
            console.error("control-plane worker: tick failed:", error);
            await new Promise((resolve) => setTimeout(resolve, pollMs));
          }
        }
      })();
    },
    /** Finishes the current job, then stops. */
    async stop() {
      stopping = true;
      await loop;
      loop = undefined;
    },
  };
}
