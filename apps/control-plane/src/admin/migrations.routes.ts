/**
 * `POST /v1/admin/products/{id}/migrations` (P8-12, PLATFORM.md §6.4): one `fleet-migrate` parent
 * job plus one waiting `migrate` child per active or suspended customer, created in one
 * transaction. The worker runs them in batches (`worker/fleet.ts`); progress, resume and cancel
 * live in the jobs API.
 */
import { PlatformErrorCode } from "@brandkit/platform-contract";
import { and, eq, inArray } from "drizzle-orm";
import type { Hono } from "hono";

import { audit } from "../audit";
import { customers, jobs, products } from "../db/schema";
import type { AppEnv } from "../http/context";
import { param, pgCode, single, UNIQUE_VIOLATION } from "../http/helpers";
import { conflict, notFound, validationError } from "../http/problem";
import { adminRoute } from "../http/router";
import { body } from "../http/validation";
import { newId } from "../ids";
import { MIGRATABLE_STATUSES } from "../worker/migrate";

import { jobViews } from "./jobs.routes";
import { FleetMigrationInput } from "./schemas";

const OPEN_JOB_STATUSES = ["queued", "running", "paused"] as const;
/** Rows per insert: 9 columns × 5 000 stays under PostgreSQL's 65 535 parameters. */
const INSERT_CHUNK = 5_000;

export function migrationRoutes(app: Hono<AppEnv>) {
  adminRoute(app, "post", "/v1/admin/products/:productId/migrations", "owner", async (c) => {
    const { db, now } = c.get("deps");
    const productId = param(c, "productId");
    const input = await body(c, FleetMigrationInput);
    const at = now();
    try {
      const parent = await db.transaction(async (tx) => {
        // Locks the product, so two fleet runs for it cannot start at once.
        const [product] = await tx
          .select({ id: products.id })
          .from(products)
          .where(eq(products.id, productId))
          .for("update");
        if (product === undefined) throw notFound("Product");
        const [running] = await tx
          .select({ id: jobs.id })
          .from(jobs)
          .where(
            and(
              eq(jobs.productId, productId),
              eq(jobs.kind, "fleet-migrate"),
              inArray(jobs.status, OPEN_JOB_STATUSES),
            ),
          )
          .limit(1);
        if (running !== undefined) {
          throw conflict(`Fleet migration ${running.id} is still open. Wait for it or cancel it.`);
        }

        const eligible = await tx
          .select({ id: customers.id, status: customers.status })
          .from(customers)
          .where(
            and(
              eq(customers.productId, productId),
              input.customerIds === undefined
                ? inArray(customers.status, MIGRATABLE_STATUSES)
                : inArray(customers.id, input.customerIds),
            ),
          )
          .orderBy(customers.id);
        if (input.customerIds !== undefined) {
          const found = new Map(eligible.map((row) => [row.id, row.status]));
          const issues = input.customerIds.flatMap((id, index) => {
            const status = found.get(id);
            if (
              status !== undefined &&
              (MIGRATABLE_STATUSES as readonly string[]).includes(status)
            ) {
              return [];
            }
            return [
              {
                path: `customerIds.${index}`,
                code: PlatformErrorCode.Validation,
                message:
                  status === undefined
                    ? "No customer of this product has this ID"
                    : `The customer is ${status}; only active or suspended customers are migrated`,
              },
            ];
          });
          if (issues.length > 0) throw validationError(issues);
        }
        if (eligible.length === 0) {
          throw conflict("The product has no active or suspended customers to migrate.");
        }

        const ids = eligible.map((row) => row.id);
        const busy = await tx
          .select({ customerId: jobs.customerId })
          .from(jobs)
          .where(and(inArray(jobs.customerId, ids), inArray(jobs.status, OPEN_JOB_STATUSES)))
          .orderBy(jobs.customerId)
          .limit(20);
        if (busy.length > 0) {
          throw conflict(
            `These customers have an open job: ${busy.map((row) => row.customerId).join(", ")}. Wait for those jobs or cancel them.`,
          );
        }

        const parentRow = single(
          await tx
            .insert(jobs)
            .values({
              id: newId("job", at.getTime()),
              kind: "fleet-migrate",
              productId,
              release: input.release,
              params: { batchSize: input.batchSize, maxFailures: input.maxFailures },
              runAfter: at,
              createdAt: at,
            })
            .returning(),
        );
        const children = ids.map((customerId) => ({
          id: newId("job", at.getTime()),
          kind: "migrate",
          // Waiting for its batch: the parent queues it.
          status: "paused",
          productId,
          customerId,
          parentId: parentRow.id,
          release: input.release,
          runAfter: at,
          createdAt: at,
        }));
        for (let start = 0; start < children.length; start += INSERT_CHUNK) {
          // One statement per 5 000 rows of the same insert, not a request per customer.
          await tx.insert(jobs).values(children.slice(start, start + INSERT_CHUNK));
        }
        await audit(tx, c, {
          action: "fleet-migration.start",
          target: { type: "job", id: parentRow.id },
          changes: {
            productId,
            release: input.release,
            batchSize: input.batchSize,
            maxFailures: input.maxFailures,
            customers: ids.length,
          },
        });
        return parentRow;
      });
      const [view] = await jobViews(db, [parent]);
      return c.json(view, 202);
    } catch (error) {
      if (pgCode(error) === UNIQUE_VIOLATION) {
        throw conflict("A customer got an open job meanwhile. Try again.");
      }
      throw error;
    }
  });
}
