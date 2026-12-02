/**
 * The `provision` job (P8-11, PLATFORM.md §6.2): create the customer's database and login, store
 * the connection encrypted, run the product's migration (and seed), then activate the customer.
 * Dedicated customers then get `deployment.requested` (P8-13).
 *
 * Every step is idempotent and checks the stored state first, so a retry or a second job for the
 * same customer picks up where the last one stopped. A customer that brought its own database
 * (P8-05) skips the first two steps.
 */
import { and, eq, sql } from "drizzle-orm";

import { auditSystem } from "../audit";
import type { DatabaseEngine } from "../db/enums";
import { customerDatabases, customers, databaseServers, products } from "../db/schema";
import { customerDatabaseNames, newDatabasePassword } from "../drivers/names";
import { emitEvents } from "../webhooks";

import { requestDeployment } from "./deployment";
import { PermanentError, runMigration } from "./runner";
import { type JobRow, runSteps, type StepDefinition, type WorkerDependencies } from "./steps";

const connectionLocation = (customerId: string) => ({
  table: "customer_databases",
  column: "connection",
  recordId: customerId,
});

interface Context {
  job: JobRow;
  deps: WorkerDependencies;
  customer: typeof customers.$inferSelect;
  product: typeof products.$inferSelect;
  /** Set by `create-database` for `store-connection`; never stored in plain text. */
  created?: {
    serverId: string;
    engine: DatabaseEngine;
    name: string;
    login: string;
    connectionString: string;
  };
}

async function storedConnection({ deps, customer }: Context) {
  const [row] = await deps.db
    .select()
    .from(customerDatabases)
    .where(eq(customerDatabases.customerId, customer.id));
  if (row === undefined || row.status === "dropped") {
    throw new Error("The customer has no stored connection.");
  }
  return deps.secrets.decrypt(row.connection, connectionLocation(customer.id));
}

const release = ({ job, product }: Context) => job.release ?? product.currentRelease ?? "initial";

const STEPS: readonly StepDefinition<Context>[] = [
  {
    name: "create-database",
    async run(context) {
      const { deps, customer, product, job } = context;
      const [existing] = await deps.db
        .select({ status: customerDatabases.status })
        .from(customerDatabases)
        .where(eq(customerDatabases.customerId, customer.id));
      if (
        existing !== undefined &&
        existing.status !== "dropped" &&
        existing.status !== "creating"
      ) {
        return { skipped: "The customer already has a database." };
      }
      const serverId = (job.params["serverId"] as string | undefined) ?? product.defaultServerId;
      if (serverId === null) {
        throw new PermanentError(
          "No database server: set the product's default server or create the customer with serverId.",
        );
      }
      const [server] = await deps.db
        .select()
        .from(databaseServers)
        .where(eq(databaseServers.id, serverId));
      if (server === undefined) throw new PermanentError(`Database server ${serverId} is gone.`);
      if (server.engine !== product.databaseEngine) {
        throw new PermanentError(
          `Server ${server.name} runs ${server.engine}; the product needs ${product.databaseEngine}.`,
        );
      }
      const engine = server.engine as DatabaseEngine;
      const driver = deps.drivers[engine];
      const target = {
        host: server.host,
        port: server.port,
        adminConnection: deps.secrets.decrypt(server.adminConnection, {
          table: "database_servers",
          column: "admin_connection",
          recordId: server.id,
        }),
      };
      const names = customerDatabaseNames(customer.id);
      const spec = { ...names, password: newDatabasePassword() };
      await driver.createDatabase(target, spec);
      context.created = {
        serverId,
        engine,
        ...names,
        connectionString: driver.connectionString(target, spec),
      };
      return { output: `Created ${names.name} with login ${names.login} on ${server.name}.` };
    },
  },
  {
    name: "store-connection",
    async run({ deps, customer, created }) {
      if (created === undefined) return { skipped: "Nothing new to store." };
      const connection = deps.secrets.encrypt(
        created.connectionString,
        connectionLocation(customer.id),
      );
      await deps.db
        .insert(customerDatabases)
        .values({
          customerId: customer.id,
          serverId: created.serverId,
          engine: created.engine,
          name: created.name,
          login: created.login,
          connection,
          status: "ready",
        })
        .onConflictDoUpdate({
          target: customerDatabases.customerId,
          set: {
            serverId: created.serverId,
            engine: created.engine,
            name: created.name,
            login: created.login,
            connection,
            status: "ready",
            connectionVersion: sql`${customerDatabases.connectionVersion} + 1`,
          },
        });
      return { output: "Connection stored encrypted." };
    },
  },
  {
    name: "migrate",
    async run(context) {
      const { deps, customer, product, job } = context;
      const run = deps.runMigration ?? runMigration;
      const output = await run(
        product.migration,
        {
          customerId: customer.id,
          jobId: job.id,
          release: release(context),
          connectionString: await storedConnection(context),
          seed: false,
        },
        deps,
      );
      await deps.db
        .update(customerDatabases)
        .set({ schemaRelease: release(context) })
        .where(eq(customerDatabases.customerId, customer.id));
      return { output };
    },
  },
  {
    name: "seed",
    async run(context) {
      const { deps, customer, product, job } = context;
      if (product.migration.seed !== true) return { skipped: "The product does not seed." };
      const run = deps.runMigration ?? runMigration;
      const output = await run(
        product.migration,
        {
          customerId: customer.id,
          jobId: job.id,
          release: release(context),
          connectionString: await storedConnection(context),
          seed: true,
        },
        deps,
      );
      return { output };
    },
  },
  {
    name: "activate",
    async run({ deps, customer }) {
      const at = deps.now();
      await deps.db.transaction(async (tx) => {
        const [activated] = await tx
          .update(customers)
          .set({ status: "active", version: sql`${customers.version} + 1`, updatedAt: at })
          .where(and(eq(customers.id, customer.id), eq(customers.status, "provisioning")))
          .returning();
        if (activated === undefined) return;
        await auditSystem(
          tx,
          [
            {
              action: "customer.activate",
              target: { type: "customer", id: customer.id },
              changes: { status: { from: "provisioning", to: "active" } },
            },
          ],
          at,
        );
        await emitEvents(
          tx,
          [
            {
              type: "customer.activated",
              productId: activated.productId,
              data: {
                customer: {
                  id: activated.id,
                  status: activated.status,
                  hosting: activated.hosting,
                },
              },
            },
          ],
          at,
        );
      });
      return { output: "Active." };
    },
  },
  {
    name: "request-deployment",
    run: ({ job, deps, customer }) =>
      customer.hosting === "dedicated"
        ? requestDeployment(job, deps)
        : Promise.resolve({
            skipped: "Shared hosting: the product's shared deployment serves it.",
          }),
  },
];

/** Marks the customer failed after its provisioning failed or was cancelled. */
async function markFailed(deps: WorkerDependencies, customerId: string, reason: string) {
  const at = deps.now();
  await deps.db.transaction(async (tx) => {
    const [failed] = await tx
      .update(customers)
      .set({ status: "failed", version: sql`${customers.version} + 1`, updatedAt: at })
      .where(and(eq(customers.id, customerId), eq(customers.status, "provisioning")))
      .returning();
    if (failed === undefined) return;
    await auditSystem(
      tx,
      [
        {
          action: "customer.provisioning-failed",
          target: { type: "customer", id: customerId },
          changes: { status: { from: "provisioning", to: "failed" }, reason },
        },
      ],
      at,
    );
    await emitEvents(
      tx,
      [
        {
          type: "provisioning.failed",
          productId: failed.productId,
          data: { customer: { id: customerId, status: "failed" }, error: reason },
        },
      ],
      at,
    );
  });
}

export async function provision(job: JobRow, deps: WorkerDependencies) {
  const customerId = job.customerId ?? "";
  const [row] = await deps.db
    .select({ customer: customers, product: products })
    .from(customers)
    .innerJoin(products, eq(products.id, customers.productId))
    .where(eq(customers.id, customerId));
  const context: Context | undefined = row === undefined ? undefined : { job, deps, ...row };
  if (context === undefined || context.customer.status !== "provisioning") {
    // Nothing to do: record why and finish.
    return runSteps(
      job,
      deps,
      [
        {
          name: "check-customer",
          run: () =>
            Promise.reject(
              new PermanentError(
                context === undefined
                  ? "The customer no longer exists."
                  : `The customer is ${context.customer.status}, not provisioning.`,
              ),
            ),
        },
      ],
      undefined,
      { onFailed: () => Promise.resolve(), onCancelled: () => Promise.resolve() },
    );
  }
  return runSteps(job, deps, STEPS, context, {
    // The new password lives only in memory, so storing it needs a fresh create-database run.
    restartFrom: (name) => (name === "store-connection" ? "create-database" : name),
    onFailed: (error) => markFailed(deps, customerId, error),
    onCancelled: () => markFailed(deps, customerId, "Provisioning was cancelled."),
  });
}
