/**
 * `/v1/admin/instances` and service tokens (P8-08). Owners create and revoke; support reads.
 * Dedicated deployment bundles (P8-13) are owner-only and audited: they hold secrets.
 */
import { and, eq, gt, isNull } from "drizzle-orm";
import type { Context, Hono } from "hono";
import { z } from "zod";

import { audit } from "../audit";
import { RUNTIME_SCOPES } from "../db/enums";
import { customers, instances, products, serviceTokens } from "../db/schema";
import { BundleError, buildBundle } from "../deploy/bundle";
import type { AppEnv } from "../http/context";
import { decodeCursor, page, param, single } from "../http/helpers";
import { conflict, invalid, notFound } from "../http/problem";
import { adminRoute } from "../http/router";
import { body, parseOrThrow } from "../http/validation";
import { newId, PREFIXED_ID_PATTERN } from "../ids";
import { newServiceToken } from "../runtime/tokens";

import { instanceView } from "./read-models";
import { PageQuery } from "./schemas";

const InstanceInput = z.strictObject({
  productId: z.string().regex(PREFIXED_ID_PATTERN, "Must be a prefixed record ID"),
  name: z.string().trim().min(1).max(100),
});
const InstanceQuery = z.object({
  productId: z.string().regex(PREFIXED_ID_PATTERN).optional(),
});
const TokenInput = z.strictObject({
  scopes: z
    .array(z.enum(RUNTIME_SCOPES))
    .min(1)
    .refine((list) => new Set(list).size === list.length, "Scopes must be unique"),
  label: z.string().max(100).optional(),
});

const tokenView = (row: typeof serviceTokens.$inferSelect) => ({
  id: row.id,
  instanceId: row.instanceId,
  ...(row.label === null ? {} : { label: row.label }),
  scopes: row.scopes,
  createdAt: row.createdAt.toISOString(),
  lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  revokedAt: row.revokedAt?.toISOString() ?? null,
});

/** A zip download that no cache or proxy keeps. */
export const bundleResponse = (c: Context, customerId: string, zip: Buffer) =>
  c.body(new Uint8Array(zip), 200, {
    "Content-Type": "application/zip",
    "Content-Disposition": `attachment; filename="brandkit-${customerId}.zip"`,
    "Cache-Control": "no-store",
  });

export function instanceRoutes(app: Hono<AppEnv>) {
  adminRoute(app, "get", "/v1/admin/instances", "support", async (c) => {
    const { db } = c.get("deps");
    const query = c.req.query();
    const { limit, cursor } = parseOrThrow(PageQuery, query);
    const { productId } = parseOrThrow(InstanceQuery, query);
    const after = decodeCursor(cursor);
    const rows = await db
      .select()
      .from(instances)
      .where(
        and(
          after === undefined ? undefined : gt(instances.id, after),
          productId === undefined ? undefined : eq(instances.productId, productId),
        ),
      )
      .orderBy(instances.id)
      .limit(limit + 1);
    const result = page(rows, limit, (row) => row.id);
    return c.json({ items: result.items.map(instanceView), nextCursor: result.nextCursor });
  });

  adminRoute(app, "post", "/v1/admin/instances", "owner", async (c) => {
    const { db } = c.get("deps");
    const input = await body(c, InstanceInput);
    const [product] = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, input.productId));
    if (product === undefined) throw invalid("productId", "No product with this ID");
    // Shared instances only: a dedicated instance comes with its customer's deployment (P8-13).
    const row = await db.transaction(async (tx) => {
      const created = single(
        await tx
          .insert(instances)
          .values({
            id: newId("ins"),
            productId: input.productId,
            kind: "shared",
            name: input.name,
          })
          .returning(),
      );
      await audit(tx, c, {
        action: "instance.create",
        target: { type: "instance", id: created.id },
        changes: { productId: created.productId, kind: created.kind, name: created.name },
      });
      return created;
    });
    return c.json(instanceView(row), 201);
  });

  adminRoute(app, "delete", "/v1/admin/instances/:instanceId", "owner", async (c) => {
    const { db } = c.get("deps");
    const instanceId = param(c, "instanceId");
    await db.transaction(async (tx) => {
      // Its tokens go with it (foreign key cascade), so they stop working at once.
      const removed = await tx.delete(instances).where(eq(instances.id, instanceId)).returning();
      const row = removed[0];
      if (row === undefined) throw notFound("Instance");
      await audit(tx, c, {
        action: "instance.delete",
        target: { type: "instance", id: instanceId },
        changes: { productId: row.productId, kind: row.kind, name: row.name },
      });
    });
    return c.body(null, 204);
  });

  adminRoute(app, "get", "/v1/admin/instances/:instanceId/tokens", "support", async (c) => {
    const { db } = c.get("deps");
    const instanceId = param(c, "instanceId");
    const [instance] = await db
      .select({ id: instances.id })
      .from(instances)
      .where(eq(instances.id, instanceId));
    if (instance === undefined) throw notFound("Instance");
    const rows = await db
      .select()
      .from(serviceTokens)
      .where(eq(serviceTokens.instanceId, instanceId))
      .orderBy(serviceTokens.id);
    return c.json({ items: rows.map(tokenView) });
  });

  adminRoute(app, "post", "/v1/admin/instances/:instanceId/tokens", "owner", async (c) => {
    const { db } = c.get("deps");
    const instanceId = param(c, "instanceId");
    const input = await body(c, TokenInput);
    const [instance] = await db
      .select({ id: instances.id })
      .from(instances)
      .where(eq(instances.id, instanceId));
    if (instance === undefined) throw notFound("Instance");
    const id = newId("tok");
    const { token, secretHash } = newServiceToken(id);
    const row = await db.transaction(async (tx) => {
      const created = single(
        await tx
          .insert(serviceTokens)
          .values({ id, instanceId, scopes: input.scopes, label: input.label ?? null, secretHash })
          .returning(),
      );
      await audit(tx, c, {
        action: "token.create",
        target: { type: "token", id },
        changes: { instanceId, scopes: input.scopes, label: input.label },
      });
      return created;
    });
    // The token is shown once; only its hash is stored.
    return c.json({ ...tokenView(row), token }, 201, { "Cache-Control": "no-store" });
  });

  adminRoute(
    app,
    "get",
    "/v1/admin/customers/:customerId/deployment-bundle",
    "owner",
    async (c) => {
      const deps = c.get("deps");
      const customerId = param(c, "customerId");
      const [customer] = await deps.db
        .select({ id: customers.id })
        .from(customers)
        .where(eq(customers.id, customerId));
      if (customer === undefined) throw notFound("Customer");
      const at = deps.now();
      try {
        const bundle = await deps.db.transaction(async (tx) => {
          const built = await buildBundle(tx, deps, customerId, at);
          await audit(tx, c, {
            action: "bundle.download",
            target: { type: "customer", id: customerId },
            changes: {
              instanceId: built.instanceId,
              tokenId: built.tokenId,
              release: built.release,
            },
          });
          return built;
        });
        return bundleResponse(c, customerId, bundle.zip);
      } catch (error) {
        if (error instanceof BundleError) throw conflict(error.message);
        throw error;
      }
    },
  );

  adminRoute(app, "delete", "/v1/admin/tokens/:tokenId", "owner", async (c) => {
    const { db, now } = c.get("deps");
    const tokenId = param(c, "tokenId");
    await db.transaction(async (tx) => {
      const [token] = await tx.select().from(serviceTokens).where(eq(serviceTokens.id, tokenId));
      if (token === undefined) throw notFound("Token");
      if (token.revokedAt !== null) return;
      await tx
        .update(serviceTokens)
        .set({ revokedAt: now() })
        .where(and(eq(serviceTokens.id, tokenId), isNull(serviceTokens.revokedAt)));
      await audit(tx, c, {
        action: "token.revoke",
        target: { type: "token", id: tokenId },
        changes: { instanceId: token.instanceId },
      });
    });
    return c.body(null, 204);
  });
}
