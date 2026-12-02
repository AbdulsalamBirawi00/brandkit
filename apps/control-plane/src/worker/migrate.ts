/**
 * The `migrate` job (P8-12, PLATFORM.md §6.4): run the product's migration on one customer's
 * database and record the release it reached. Fleet migrations create one per customer as children
 * of a `fleet-migrate` job (see `fleet.ts`); a child waits as `paused` until its batch starts.
 *
 * A customer that left the fleet meanwhile (deleting, deleted, failed) is skipped, and a database
 * already on the release is not migrated again.
 */
import { eq } from "drizzle-orm";

import { customerDatabases, customers, products } from "../db/schema";

import { PermanentError, runMigration } from "./runner";
import { type JobRow, runSteps, type StepDefinition, type WorkerDependencies } from "./steps";

/** Customers whose database the fleet keeps migrating (PLATFORM.md §6.4). */
export const MIGRATABLE_STATUSES = ["active", "suspended"] as const;

interface Context {
  job: JobRow;
  deps: WorkerDependencies;
  release: string;
}

const STEPS: readonly StepDefinition<Context>[] = [
  {
    name: "migrate",
    async run({ job, deps, release }) {
      const customerId = job.customerId ?? "";
      const [row] = await deps.db
        .select({ customer: customers, product: products, database: customerDatabases })
        .from(customers)
        .innerJoin(products, eq(products.id, customers.productId))
        .leftJoin(customerDatabases, eq(customerDatabases.customerId, customers.id))
        .where(eq(customers.id, customerId));
      if (row === undefined) throw new PermanentError("The customer no longer exists.");
      const { customer, product, database } = row;
      if (!(MIGRATABLE_STATUSES as readonly string[]).includes(customer.status)) {
        return { skipped: `The customer is ${customer.status}; nothing to migrate.` };
      }
      if (database === null || database.status === "dropped") {
        throw new PermanentError("The customer has no stored connection.");
      }
      if (database.schemaRelease === release) {
        return { skipped: `The database is already on ${release}.` };
      }
      const run = deps.runMigration ?? runMigration;
      const output = await run(
        product.migration,
        {
          customerId,
          jobId: job.id,
          release,
          connectionString: deps.secrets.decrypt(database.connection, {
            table: "customer_databases",
            column: "connection",
            recordId: customerId,
          }),
          seed: false,
        },
        deps,
      );
      await deps.db
        .update(customerDatabases)
        .set({ schemaRelease: release })
        .where(eq(customerDatabases.customerId, customerId));
      return { output };
    },
  },
];

export async function migrate(job: JobRow, deps: WorkerDependencies) {
  const done = () => Promise.resolve();
  const release = job.release;
  if (release === null) {
    return runSteps(
      job,
      deps,
      [
        {
          name: "migrate",
          run: () => Promise.reject(new PermanentError("The job names no release.")),
        },
      ],
      undefined,
      { onFailed: done, onCancelled: done },
    );
  }
  // The parent notices failed and cancelled children on its next look.
  return runSteps(job, deps, STEPS, { job, deps, release }, { onFailed: done, onCancelled: done });
}
