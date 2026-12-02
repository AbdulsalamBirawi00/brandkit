/** Step bookkeeping shared by the job handlers: progress on the job row, retries, cancellation. */
import { and, eq } from "drizzle-orm";

import type { Database } from "../db/client";
import type { JobStep } from "../db/enums";
import { jobs } from "../db/schema";
import type { SecretBox } from "../secrets";
import type { DatabaseDrivers } from "../drivers/types";

import { PermanentError, type runMigration } from "./runner";

export type JobRow = typeof jobs.$inferSelect;

export interface WorkerDependencies {
  db: Database;
  secrets: SecretBox;
  drivers: DatabaseDrivers;
  now: () => Date;
  /** Public base URL of the control plane (webhook migration runners). */
  publicUrl?: string;
  /** Working directory for command migration runners. */
  cwd?: string;
  fetch?: typeof fetch;
  lookup?: (hostname: string) => Promise<string[]>;
  allowPrivateWebhooks?: boolean;
  /** Replaces the migration runner, for tests. */
  runMigration?: typeof runMigration;
}

/** Attempts per job before it fails (PLATFORM.md §6.2). */
export const MAX_ATTEMPTS = 5;
/** Backoff after `attempts` failures: 30 s, 1 min, 2 min, … capped at 15 min. */
export const stepRetryDelayMs = (attempts: number) =>
  Math.min(30_000 * 2 ** (attempts - 1), 15 * 60_000);

/**
 * What a step did. `wait` puts the job back in the queue without counting an attempt: the step
 * runs again after `retryAfterMs` (it waits for something outside the control plane).
 */
export type StepResult =
  { output: string } | { skipped: string } | { wait: string; retryAfterMs: number };

export interface StepDefinition<Context> {
  name: string;
  run: (context: Context) => Promise<StepResult>;
}

export type Outcome = "succeeded" | "retry" | "waiting" | "failed" | "cancelled";

/**
 * Runs `definitions` from the first unfinished step, saving progress after each one. A job that
 * was cancelled meanwhile stops before its next step. `restartFrom` maps the first unfinished
 * step to the one to run instead (a step whose input only lives in memory).
 */
export async function runSteps<Context>(
  job: JobRow,
  deps: WorkerDependencies,
  definitions: readonly StepDefinition<Context>[],
  context: Context,
  hooks: {
    restartFrom?: (name: string) => string;
    onFailed: (error: string) => Promise<void>;
    onCancelled: () => Promise<void>;
  },
): Promise<Outcome> {
  const { db, now } = deps;
  const steps: JobStep[] = definitions.map(
    (definition) =>
      job.steps.find((step) => step.name === definition.name) ?? {
        name: definition.name,
        status: "pending",
        startedAt: null,
        finishedAt: null,
        output: null,
      },
  );
  const firstOpen = steps.findIndex(
    (step) => step.status !== "succeeded" && step.status !== "skipped",
  );
  const restartName = firstOpen < 0 ? undefined : hooks.restartFrom?.(steps[firstOpen]?.name ?? "");
  const start =
    restartName === undefined ? firstOpen : steps.findIndex((s) => s.name === restartName);

  /** Saves progress while the job is still ours; false when it was cancelled. */
  const save = async (patch: Partial<typeof jobs.$inferInsert> = {}) => {
    const rows = await db
      .update(jobs)
      .set({ steps, ...patch })
      .where(and(eq(jobs.id, job.id), eq(jobs.status, "running")))
      .returning({ id: jobs.id });
    return rows.length > 0;
  };
  const cancelled = async () => {
    // The step that was about to start never ran.
    for (const step of steps) {
      if (step.status === "running") Object.assign(step, { status: "pending", startedAt: null });
    }
    await db.update(jobs).set({ steps, finishedAt: now() }).where(eq(jobs.id, job.id));
    await hooks.onCancelled();
    return "cancelled" as const;
  };

  for (let index = Math.max(start, 0); start >= 0 && index < steps.length; index++) {
    const step = steps[index];
    const definition = definitions[index];
    if (step === undefined || definition === undefined) break;
    step.status = "running";
    step.startedAt = now().toISOString();
    step.finishedAt = null;
    step.output = null;
    if (!(await save())) return cancelled();
    try {
      const result = await definition.run(context);
      if ("wait" in result) {
        Object.assign(step, { status: "pending", output: result.wait, finishedAt: null });
        const at = now();
        const requeued = await save({
          status: "queued",
          runAfter: new Date(at.getTime() + result.retryAfterMs),
          lockedBy: null,
          lockedAt: null,
        });
        return requeued ? "waiting" : cancelled();
      }
      step.status = "skipped" in result ? "skipped" : "succeeded";
      step.output = "skipped" in result ? result.skipped : result.output;
      step.finishedAt = now().toISOString();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      step.status = "failed";
      step.output = message;
      step.finishedAt = now().toISOString();
      const attempts = job.attempts + 1;
      const at = now();
      if (error instanceof PermanentError || attempts >= MAX_ATTEMPTS) {
        if (!(await save({ status: "failed", attempts, error: message, finishedAt: at }))) {
          return cancelled();
        }
        await hooks.onFailed(message);
        return "failed";
      }
      const requeued = await save({
        status: "queued",
        attempts,
        error: message,
        runAfter: new Date(at.getTime() + stepRetryDelayMs(attempts)),
        lockedBy: null,
        lockedAt: null,
      });
      return requeued ? "retry" : cancelled();
    }
  }
  if (!(await save({ status: "succeeded", error: null, finishedAt: now() }))) return cancelled();
  return "succeeded";
}
