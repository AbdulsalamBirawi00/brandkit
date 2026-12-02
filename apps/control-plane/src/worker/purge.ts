/**
 * The `delete` job (P8-11): after the product's grace period, drop the customer's database (the
 * backup hook runs first) and mark the customer `deleted`. Resuming the customer during the grace
 * period cancels this job (P8-06); a customer that is no longer `deleting` is left alone.
 */
import { and, eq, sql } from "drizzle-orm";

import { auditSystem } from "../audit";
import type { DatabaseEngine } from "../db/enums";
import { customerDatabases, customers, databaseServers, domains } from "../db/schema";
import { emitEvents } from "../webhooks";

import { PermanentError } from "./runner";
import { type JobRow, runSteps, type StepDefinition, type WorkerDependencies } from "./steps";

interface Context {
  deps: WorkerDependencies;
  customerId: string;
}

const STEPS: readonly StepDefinition<Context>[] = [
  {
    name: "drop-database",
    async run({ deps, customerId }) {
      const [database] = await deps.db
        .select()
        .from(customerDatabases)
        .where(eq(customerDatabases.customerId, customerId));
      if (database === undefined || database.status === "dropped") {
        return { skipped: "No database to drop." };
      }
      if (database.serverId === null) {
        // Brought by the owner (P8-05): BrandKit holds no admin rights on it, so it stays.
        await deps.db
          .update(customerDatabases)
          .set({ status: "dropped" })
          .where(eq(customerDatabases.customerId, customerId));
        return {
          skipped: "The owner's own database is left in place; its connection is forgotten.",
        };
      }
      const [server] = await deps.db
        .select()
        .from(databaseServers)
        .where(eq(databaseServers.id, database.serverId));
      if (server === undefined)
        throw new PermanentError(`Database server ${database.serverId} is gone.`);
      const target = {
        host: server.host,
        port: server.port,
        adminConnection: deps.secrets.decrypt(server.adminConnection, {
          table: "database_servers",
          column: "admin_connection",
          recordId: server.id,
        }),
      };
      await deps.drivers[server.engine as DatabaseEngine].dropDatabase(target, {
        name: database.name,
        login: database.login ?? `${database.name}_app`,
      });
      await deps.db
        .update(customerDatabases)
        .set({ status: "dropped" })
        .where(eq(customerDatabases.customerId, customerId));
      return { output: `Dropped ${database.name} on ${server.name}.` };
    },
  },
  {
    name: "mark-deleted",
    async run({ deps, customerId }) {
      const at = deps.now();
      await deps.db.transaction(async (tx) => {
        const [deleted] = await tx
          .update(customers)
          .set({
            status: "deleted",
            deleteAfter: null,
            version: sql`${customers.version} + 1`,
            updatedAt: at,
          })
          .where(and(eq(customers.id, customerId), eq(customers.status, "deleting")))
          .returning();
        if (deleted === undefined) return;
        // Hostnames become free for other customers.
        await tx.delete(domains).where(eq(domains.customerId, customerId));
        await auditSystem(
          tx,
          [
            {
              action: "customer.purge",
              target: { type: "customer", id: customerId },
              changes: { status: { from: "deleting", to: "deleted" } },
            },
          ],
          at,
        );
        await emitEvents(
          tx,
          [
            {
              type: "customer.deleted",
              productId: deleted.productId,
              data: { customer: { id: customerId, status: "deleted" } },
            },
          ],
          at,
        );
      });
      return { output: "Deleted." };
    },
  },
];

export async function purge(job: JobRow, deps: WorkerDependencies) {
  const customerId = job.customerId ?? "";
  const [customer] = await deps.db.select().from(customers).where(eq(customers.id, customerId));
  const nothing = { onFailed: () => Promise.resolve(), onCancelled: () => Promise.resolve() };
  if (customer?.status !== "deleting") {
    return runSteps(
      job,
      deps,
      [
        {
          name: "check-customer",
          run: () => Promise.resolve({ skipped: "The customer is no longer deleting." }),
        },
      ],
      undefined,
      nothing,
    );
  }
  return runSteps(job, deps, STEPS, { deps, customerId }, nothing);
}
