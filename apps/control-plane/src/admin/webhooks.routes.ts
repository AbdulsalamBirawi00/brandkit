/** `/v1/admin/webhooks` (P8-09): owners only. The signing secret is shown once, then encrypted. */
import { eq } from "drizzle-orm";
import type { Hono } from "hono";
import { z } from "zod";

import { audit, changesOf } from "../audit";
import { webhooks } from "../db/schema";
import type { AppContext, AppEnv } from "../http/context";
import { param, single } from "../http/helpers";
import { invalid, notFound } from "../http/problem";
import { adminRoute } from "../http/router";
import { body } from "../http/validation";
import { newId } from "../ids";
import {
  newWebhookSecret,
  WEBHOOK_EVENTS,
  webhookSecretLocation,
  webhookUrlProblem,
} from "../webhooks";

const url = z.string().max(2048);
const events = z
  .array(z.enum(WEBHOOK_EVENTS))
  .min(1)
  .refine((list) => new Set(list).size === list.length, "Events must be unique");

const WebhookInput = z.strictObject({ url, events });
const WebhookPatch = z
  .strictObject({ url, events, active: z.boolean() })
  .partial()
  .refine((value) => Object.keys(value).length > 0, "Change at least one field");

function checkUrl(c: AppContext, value: string | undefined) {
  if (value === undefined) return;
  const problem = webhookUrlProblem(value, c.get("deps").allowPrivateWebhooks);
  if (problem !== undefined) throw invalid("url", problem);
}

const webhookView = (row: typeof webhooks.$inferSelect) => ({
  id: row.id,
  url: row.url,
  events: row.events,
  active: row.active,
  lastDelivery:
    row.lastDeliveryAt === null || row.lastDeliveryStatus === null
      ? null
      : { at: row.lastDeliveryAt.toISOString(), status: row.lastDeliveryStatus },
});

export function webhookRoutes(app: Hono<AppEnv>) {
  adminRoute(app, "get", "/v1/admin/webhooks", "owner", async (c) => {
    const rows = await c.get("deps").db.select().from(webhooks).orderBy(webhooks.id);
    return c.json({ items: rows.map(webhookView) });
  });

  adminRoute(app, "post", "/v1/admin/webhooks", "owner", async (c) => {
    const { db, secrets } = c.get("deps");
    const input = await body(c, WebhookInput);
    checkUrl(c, input.url);
    const id = newId("whk");
    const secret = newWebhookSecret();
    const row = await db.transaction(async (tx) => {
      const created = single(
        await tx
          .insert(webhooks)
          .values({ id, ...input, secret: secrets.encrypt(secret, webhookSecretLocation(id)) })
          .returning(),
      );
      await audit(tx, c, {
        action: "webhook.create",
        target: { type: "webhook", id },
        changes: { url: input.url, events: input.events },
      });
      return created;
    });
    return c.json({ ...webhookView(row), secret }, 201, { "Cache-Control": "no-store" });
  });

  adminRoute(app, "patch", "/v1/admin/webhooks/:webhookId", "owner", async (c) => {
    const { db } = c.get("deps");
    const webhookId = param(c, "webhookId");
    const input = await body(c, WebhookPatch);
    checkUrl(c, input.url);
    const row = await db.transaction(async (tx) => {
      const [before] = await tx.select().from(webhooks).where(eq(webhooks.id, webhookId));
      if (before === undefined) throw notFound("Webhook");
      const after = single(
        await tx.update(webhooks).set(input).where(eq(webhooks.id, webhookId)).returning(),
      );
      await audit(tx, c, {
        action: "webhook.update",
        target: { type: "webhook", id: webhookId },
        changes: changesOf(before, input),
      });
      return after;
    });
    return c.json(webhookView(row));
  });

  adminRoute(app, "delete", "/v1/admin/webhooks/:webhookId", "owner", async (c) => {
    const { db } = c.get("deps");
    const webhookId = param(c, "webhookId");
    await db.transaction(async (tx) => {
      const removed = await tx.delete(webhooks).where(eq(webhooks.id, webhookId)).returning();
      const row = removed[0];
      if (row === undefined) throw notFound("Webhook");
      await audit(tx, c, {
        action: "webhook.delete",
        target: { type: "webhook", id: webhookId },
        changes: { url: row.url },
      });
    });
    return c.body(null, 204);
  });
}
