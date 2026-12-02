/** `/v1/admin/products` and plans (P8-06). Owners change them; support reads. */
import { and, eq, gt, sql } from "drizzle-orm";
import type { Hono } from "hono";

import { audit, changesOf } from "../audit";
import type { Database } from "../db/client";
import { customers, databaseServers, plans, products } from "../db/schema";
import { newId } from "../ids";
import type { AppEnv } from "../http/context";
import {
  decodeCursor,
  etagOf,
  ifMatchVersion,
  page,
  param,
  pgCode,
  single,
  stale,
  UNIQUE_VIOLATION,
} from "../http/helpers";
import { conflict, invalid, notFound, validationError } from "../http/problem";
import { adminRoute } from "../http/router";
import { body, parseOrThrow } from "../http/validation";

import { planViews, productViews } from "./read-models";
import { PageQuery, PlanInput, PlanPatch, ProductInput, ProductPatch } from "./schemas";

const nameTaken = (error: unknown, what: string) => {
  if (pgCode(error) === UNIQUE_VIOLATION) return conflict(`A ${what} with this name exists.`);
  return error;
};

async function checkServer(db: Database, serverId: string | undefined, engine: string) {
  if (serverId === undefined) return;
  const [server] = await db
    .select({ engine: databaseServers.engine })
    .from(databaseServers)
    .where(eq(databaseServers.id, serverId));
  if (server === undefined) throw invalid("defaultServerId", "No database server with this ID");
  if (server.engine !== engine) {
    throw invalid(
      "defaultServerId",
      `The server runs ${server.engine}, the product needs ${engine}`,
    );
  }
}

export async function getProduct(db: Database, productId: string) {
  const [product] = await db.select().from(products).where(eq(products.id, productId));
  if (product === undefined) throw notFound("Product");
  return product;
}

/** Plan modules must exist in the product's catalog. */
function checkPlanModules(catalog: readonly { key: string }[], modules: readonly string[] = []) {
  const keys = new Set(catalog.map((module) => module.key));
  const unknown = modules.map((key, index) => ({ key, index })).filter(({ key }) => !keys.has(key));
  if (unknown.length > 0) {
    throw validationError(
      unknown.map(({ key, index }) => ({
        path: `modules.${index}`,
        code: "BK_P_VALIDATION",
        message: `"${key}" is not in the product's module catalog`,
      })),
    );
  }
}

export function productRoutes(app: Hono<AppEnv>) {
  adminRoute(app, "get", "/v1/admin/products", "support", async (c) => {
    const { db } = c.get("deps");
    const { limit, cursor } = parseOrThrow(PageQuery, c.req.query());
    const after = decodeCursor(cursor);
    const rows = await db
      .select()
      .from(products)
      .where(after === undefined ? undefined : gt(products.id, after))
      .orderBy(products.id)
      .limit(limit + 1);
    const result = page(rows, limit, (row) => row.id);
    return c.json({ items: await productViews(db, result.items), nextCursor: result.nextCursor });
  });

  adminRoute(app, "post", "/v1/admin/products", "owner", async (c) => {
    const { db } = c.get("deps");
    const input = await body(c, ProductInput);
    await checkServer(db, input.defaultServerId, input.databaseEngine);
    try {
      const row = await db.transaction(async (tx) => {
        const created = single(
          await tx
            .insert(products)
            .values({ id: newId("prd"), ...input })
            .returning(),
        );
        await audit(tx, c, {
          action: "product.create",
          target: { type: "product", id: created.id },
          changes: input,
        });
        return created;
      });
      const [view] = await productViews(db, [row]);
      return c.json(view, 201, { ETag: etagOf(row.version) });
    } catch (error) {
      throw nameTaken(error, "product");
    }
  });

  adminRoute(app, "get", "/v1/admin/products/:productId", "support", async (c) => {
    const { db } = c.get("deps");
    const product = await getProduct(db, param(c, "productId"));
    const [view] = await productViews(db, [product]);
    return c.json(view, 200, { ETag: etagOf(product.version) });
  });

  adminRoute(app, "patch", "/v1/admin/products/:productId", "owner", async (c) => {
    const { db, now } = c.get("deps");
    const productId = param(c, "productId");
    const version = ifMatchVersion(c);
    const input = await body(c, ProductPatch);
    const current = await getProduct(db, productId);
    await checkServer(db, input.defaultServerId, current.databaseEngine);
    try {
      const row = await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(products)
          .set({ ...input, version: sql`${products.version} + 1`, updatedAt: now() })
          .where(and(eq(products.id, productId), eq(products.version, version)))
          .returning();
        if (updated === undefined) throw stale();
        await audit(tx, c, {
          action: "product.update",
          target: { type: "product", id: productId },
          changes: changesOf(current, input),
        });
        return updated;
      });
      const [view] = await productViews(db, [row]);
      return c.json(view, 200, { ETag: etagOf(row.version) });
    } catch (error) {
      if (pgCode(error) === UNIQUE_VIOLATION)
        throw invalid("name", "Another product has this name");
      throw error;
    }
  });

  adminRoute(app, "get", "/v1/admin/products/:productId/plans", "support", async (c) => {
    const { db } = c.get("deps");
    const productId = param(c, "productId");
    const { limit, cursor } = parseOrThrow(PageQuery, c.req.query());
    await getProduct(db, productId);
    const after = decodeCursor(cursor);
    const rows = await db
      .select()
      .from(plans)
      .where(
        and(eq(plans.productId, productId), after === undefined ? undefined : gt(plans.id, after)),
      )
      .orderBy(plans.id)
      .limit(limit + 1);
    const result = page(rows, limit, (row) => row.id);
    return c.json({ items: await planViews(db, result.items), nextCursor: result.nextCursor });
  });

  adminRoute(app, "post", "/v1/admin/products/:productId/plans", "owner", async (c) => {
    const { db } = c.get("deps");
    const product = await getProduct(db, param(c, "productId"));
    const input = await body(c, PlanInput);
    checkPlanModules(product.modules, input.modules);
    try {
      const row = await db.transaction(async (tx) => {
        const created = single(
          await tx
            .insert(plans)
            .values({ id: newId("pln"), productId: product.id, ...input })
            .returning(),
        );
        await audit(tx, c, {
          action: "plan.create",
          target: { type: "plan", id: created.id },
          changes: { productId: product.id, ...input },
        });
        return created;
      });
      const [view] = await planViews(db, [row]);
      return c.json(view, 201);
    } catch (error) {
      if (pgCode(error) === UNIQUE_VIOLATION) {
        throw invalid("name", "The product already has a plan with this name");
      }
      throw error;
    }
  });

  adminRoute(app, "patch", "/v1/admin/plans/:planId", "owner", async (c) => {
    const { db } = c.get("deps");
    const planId = param(c, "planId");
    const input = await body(c, PlanPatch);
    const [plan] = await db.select().from(plans).where(eq(plans.id, planId));
    if (plan === undefined) throw notFound("Plan");
    const product = await getProduct(db, plan.productId);
    checkPlanModules(product.modules, input.modules);
    try {
      const row = await db.transaction(async (tx) => {
        const updated = single(
          await tx.update(plans).set(input).where(eq(plans.id, planId)).returning(),
        );
        await audit(tx, c, {
          action: "plan.update",
          target: { type: "plan", id: planId },
          changes: changesOf(plan, input),
        });
        return updated;
      });
      const [view] = await planViews(db, [row]);
      return c.json(view);
    } catch (error) {
      if (pgCode(error) === UNIQUE_VIOLATION) {
        throw invalid("name", "The product already has a plan with this name");
      }
      throw error;
    }
  });

  adminRoute(app, "delete", "/v1/admin/plans/:planId", "owner", async (c) => {
    const { db } = c.get("deps");
    const planId = param(c, "planId");
    const [plan] = await db.select().from(plans).where(eq(plans.id, planId));
    if (plan === undefined) throw notFound("Plan");
    // Deleted customers keep their tombstone row and its plan reference, so they count too.
    const [user] = await db
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.planId, planId))
      .limit(1);
    if (user !== undefined)
      throw conflict("Customers use this plan. Move them to another plan first.");
    await db.transaction(async (tx) => {
      await tx.delete(plans).where(eq(plans.id, planId));
      await audit(tx, c, {
        action: "plan.delete",
        target: { type: "plan", id: planId },
        changes: { productId: plan.productId, name: plan.name },
      });
    });
    return c.body(null, 204);
  });
}
