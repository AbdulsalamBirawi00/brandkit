/**
 * The `switch-hosting` job (P8-13, PLATFORM.md §4): moves an active customer between the shared
 * deployment and a dedicated one. The database never moves.
 *
 * To dedicated: `request-deployment` (bundle link + `deployment.requested`), `wait-for-heartbeat`
 * (the customer's dedicated instance reports `ok` after the job started; checked every 30 s, given
 * up after 24 h), then `switch`. To shared: `switch` only; the dedicated instance and its tokens
 * stay until the owner deletes them, so its traffic can move over first.
 *
 * `switch` changes `hosting`: from then on shared instances reach the customer (or stop reaching
 * it). Pointing the customer's domains at the new deployment is DNS, outside the control plane.
 */
import { and, eq, gte, inArray, sql } from "drizzle-orm";

import { eventData } from "../admin/customers.routes";
import { auditSystem } from "../audit";
import type { HostingMode } from "../db/enums";
import { customers, instances } from "../db/schema";
import { emitEvents } from "../webhooks";

import { requestDeployment } from "./deployment";
import { PermanentError } from "./runner";
import { type JobRow, runSteps, type StepDefinition, type WorkerDependencies } from "./steps";

export const HEARTBEAT_POLL_MS = 30_000;
export const HEARTBEAT_TIMEOUT_MS = 24 * 60 * 60_000;

interface Context {
  job: JobRow;
  deps: WorkerDependencies;
  to: HostingMode;
}

const waitForHeartbeat: StepDefinition<Context> = {
  name: "wait-for-heartbeat",
  async run({ job, deps }) {
    const customerId = job.customerId ?? "";
    const [instance] = await deps.db
      .select()
      .from(instances)
      .where(
        and(
          eq(instances.customerId, customerId),
          eq(instances.kind, "dedicated"),
          eq(instances.lastHeartbeatHealth, "ok"),
          gte(instances.lastHeartbeatAt, job.createdAt),
        ),
      );
    if (instance !== undefined) {
      return {
        output: `Instance ${instance.id} reported release ${instance.lastHeartbeatRelease ?? "?"} (ok) at ${instance.lastHeartbeatAt?.toISOString() ?? "?"}.`,
      };
    }
    if (deps.now().getTime() - job.createdAt.getTime() > HEARTBEAT_TIMEOUT_MS) {
      throw new PermanentError(
        "No healthy heartbeat from the dedicated deployment within 24 hours. Deploy the bundle, then resume the job.",
      );
    }
    return {
      wait: "Waiting for the dedicated deployment's first healthy heartbeat.",
      retryAfterMs: HEARTBEAT_POLL_MS,
    };
  },
};

const switchHosting: StepDefinition<Context> = {
  name: "switch",
  async run({ job, deps, to }) {
    const customerId = job.customerId ?? "";
    const at = deps.now();
    return deps.db.transaction(async (tx) => {
      const [current] = await tx
        .select({ hosting: customers.hosting, status: customers.status })
        .from(customers)
        .where(eq(customers.id, customerId));
      if (current === undefined) throw new PermanentError("The customer no longer exists.");
      if (current.hosting === to) return { skipped: `The customer is already ${to}.` };
      const [switched] = await tx
        .update(customers)
        .set({ hosting: to, version: sql`${customers.version} + 1`, updatedAt: at })
        .where(
          and(eq(customers.id, customerId), inArray(customers.status, ["active", "suspended"])),
        )
        .returning();
      if (switched === undefined) {
        throw new PermanentError(`The customer is ${current.status}; its hosting cannot change.`);
      }
      await auditSystem(
        tx,
        [
          {
            action: "customer.hosting-switch",
            target: { type: "customer", id: customerId },
            changes: { hosting: { from: current.hosting, to } },
          },
        ],
        at,
      );
      await emitEvents(
        tx,
        [
          {
            type: "customer.updated",
            productId: switched.productId,
            data: eventData(switched),
          },
        ],
        at,
      );
      return {
        output:
          to === "dedicated"
            ? "Now dedicated. Point the customer's domains at its deployment."
            : "Now shared. Point the customer's domains at the shared deployment, then delete the dedicated instance.",
      };
    });
  },
};

const TO_DEDICATED: readonly StepDefinition<Context>[] = [
  { name: "request-deployment", run: ({ job, deps }) => requestDeployment(job, deps) },
  waitForHeartbeat,
  switchHosting,
];
const TO_SHARED: readonly StepDefinition<Context>[] = [switchHosting];

export async function switchHostingJob(job: JobRow, deps: WorkerDependencies) {
  const to = job.params["to"];
  const done = () => Promise.resolve();
  if (to !== "dedicated" && to !== "shared") {
    return runSteps(
      job,
      deps,
      [
        {
          name: "switch",
          run: () => Promise.reject(new PermanentError("The job names no hosting mode.")),
        },
      ],
      undefined,
      { onFailed: done, onCancelled: done },
    );
  }
  // A failed or cancelled switch leaves the customer in its current mode.
  return runSteps(
    job,
    deps,
    to === "dedicated" ? TO_DEDICATED : TO_SHARED,
    { job, deps, to },
    {
      onFailed: done,
      onCancelled: done,
    },
  );
}
