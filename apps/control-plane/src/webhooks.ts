/**
 * Signed webhooks (P8-09, PLATFORM.md §10).
 *
 * Events are queued as `deliver-webhook` jobs in the same transaction as the change that caused
 * them (one row per subscribed webhook, one insert). The worker (P8-11) calls
 * {@link deliverWebhook}, which signs the body, refuses private addresses (SSRF), and retries with
 * backoff for 24 hours before marking the delivery failed.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";

import { eq } from "drizzle-orm";

import type { Tx } from "./audit";
import type { Database } from "./db/client";
import { jobs, webhooks } from "./db/schema";
import { newId } from "./ids";
import type { SecretBox } from "./secrets";

export const WEBHOOK_EVENTS = [
  "customer.created",
  "customer.activated",
  "customer.updated",
  "customer.suspended",
  "customer.resumed",
  "customer.deleting",
  "customer.deleted",
  "provisioning.failed",
  "migration.finished",
  "deployment.requested",
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export const SIGNATURE_HEADER = "BrandKit-Signature";
/** Receivers reject signatures older than this (PLATFORM.md §10). */
export const SIGNATURE_TOLERANCE_SECONDS = 300;
const RETRY_WINDOW_MS = 24 * 60 * 60_000;
const DELIVERY_TIMEOUT_MS = 10_000;

export const webhookSecretLocation = (webhookId: string) => ({
  table: "webhooks",
  column: "secret",
  recordId: webhookId,
});

export const newWebhookSecret = () => `whsec_${randomBytes(32).toString("base64url")}`;

/** `t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body">`. */
export function signWebhook(secret: string, body: string, at: Date): string {
  const t = Math.floor(at.getTime() / 1000);
  const v1 = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return `t=${t},v1=${v1}`;
}

/** What a receiver does: checks the signature and its age. */
export function verifyWebhookSignature(
  secret: string,
  body: string,
  header: string,
  now: Date = new Date(),
): boolean {
  const parts = Object.fromEntries(header.split(",").map((part) => part.trim().split("=", 2)));
  const t = Number(parts["t"]);
  const given = parts["v1"];
  if (!Number.isInteger(t) || typeof given !== "string") return false;
  if (Math.abs(now.getTime() / 1000 - t) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return (
    given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected))
  );
}

/** Private, loopback, link-local, unique-local and unspecified addresses (IPv4 and IPv6). */
export function isPrivateAddress(address: string): boolean {
  const ip = address.toLowerCase().replace(/^\[|\]$/g, "");
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (mapped?.[1] !== undefined) return isPrivateAddress(mapped[1]);
  if (isIP(ip) === 4) {
    const [a = 0, b = 0] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  if (isIP(ip) === 6) {
    return (
      ip === "::" || ip === "::1" || /^f[cd]/.test(ip) || /^fe[89ab]/.test(ip) || /^ff/.test(ip)
    );
  }
  return false;
}

/** The URL problem, or undefined when it may be stored (literal hosts only; DNS is checked on delivery). */
export function webhookUrlProblem(url: string, allowPrivate: boolean): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "Not a valid URL";
  }
  if (parsed.protocol !== "https:") return "Must be an https:// URL";
  if (parsed.username !== "" || parsed.password !== "")
    return "Credentials in the URL are not allowed";
  if (allowPrivate) return undefined;
  const host = parsed.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || isPrivateAddress(host)) {
    return "Private, loopback and link-local addresses are refused";
  }
  return undefined;
}

export interface PlatformEvent {
  type: WebhookEvent;
  productId: string;
  data: Record<string, unknown>;
}

/** Queues one delivery job per active webhook subscribed to each event, in one insert. */
export async function emitEvents(db: Database | Tx, events: PlatformEvent[], at: Date) {
  if (events.length === 0) return;
  const subscribers = await db
    .select({ id: webhooks.id, events: webhooks.events })
    .from(webhooks)
    .where(eq(webhooks.active, true));
  const rows = events.flatMap((event) => {
    const envelope = {
      id: newId("evt", at.getTime()),
      type: event.type,
      at: at.toISOString(),
      data: event.data,
    };
    return subscribers
      .filter((webhook) => webhook.events.includes(event.type))
      .map((webhook) => ({
        id: newId("job", at.getTime()),
        kind: "deliver-webhook",
        productId: event.productId,
        params: { webhookId: webhook.id, event: envelope },
        runAfter: at,
        createdAt: at,
      }));
  });
  if (rows.length > 0) await db.insert(jobs).values(rows);
}

export interface DeliveryDependencies {
  db: Database;
  secrets: SecretBox;
  now: () => Date;
  fetch?: typeof fetch;
  /** DNS lookup (all addresses), for tests. */
  lookup?: (hostname: string) => Promise<string[]>;
  allowPrivateWebhooks?: boolean;
}

const defaultLookup = async (hostname: string) =>
  (await dnsLookup(hostname, { all: true, verbatim: true })).map((entry) => entry.address);

/**
 * Why an outbound HTTPS call to `url` is refused (SSRF), `"lookup-failed"` when DNS failed (worth
 * a retry), or undefined when it may go out. Checks the addresses the host resolves to now.
 */
export async function outboundTargetProblem(
  url: string,
  deps: { lookup?: (hostname: string) => Promise<string[]>; allowPrivateWebhooks?: boolean },
): Promise<string | undefined> {
  if (deps.allowPrivateWebhooks === true) return undefined;
  const { hostname } = new URL(url);
  let addresses: string[];
  try {
    addresses =
      isIP(hostname.replace(/^\[|\]$/g, "")) === 0
        ? await (deps.lookup ?? defaultLookup)(hostname)
        : [hostname];
  } catch {
    return "lookup-failed";
  }
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
    return `${hostname} resolves to a private address; the call is refused.`;
  }
  return undefined;
}

/** Backoff after `attempts` failures: 1 min, 2, 4, … capped at 1 h. */
export const retryDelayMs = (attempts: number) => Math.min(60_000 * 2 ** (attempts - 1), 3_600_000);

/**
 * Delivers one `deliver-webhook` job and records the outcome on the job and the webhook:
 * `succeeded` on a 2xx; otherwise `queued` again with backoff, or `failed` once 24 hours have
 * passed since the event (or the webhook is gone or inactive).
 */
export async function deliverWebhook(
  job: typeof jobs.$inferSelect,
  deps: DeliveryDependencies,
): Promise<"delivered" | "retry" | "failed"> {
  const { db, secrets, now } = deps;
  const params = job.params as { webhookId?: string; event?: { at?: string } };
  const at = now();
  const attempts = job.attempts + 1;
  const [webhook] = await db
    .select()
    .from(webhooks)
    .where(eq(webhooks.id, params.webhookId ?? ""));

  const finish = async (
    outcome: "delivered" | "retry" | "failed",
    error: string | null,
  ): Promise<"delivered" | "retry" | "failed"> => {
    await db
      .update(jobs)
      .set(
        outcome === "retry"
          ? {
              status: "queued",
              attempts,
              error,
              runAfter: new Date(at.getTime() + retryDelayMs(attempts)),
            }
          : {
              status: outcome === "delivered" ? "succeeded" : "failed",
              attempts,
              error,
              finishedAt: at,
            },
      )
      .where(eq(jobs.id, job.id));
    if (webhook !== undefined && outcome !== "retry") {
      await db
        .update(webhooks)
        .set({
          lastDeliveryAt: at,
          lastDeliveryStatus: outcome === "delivered" ? "delivered" : "failed",
        })
        .where(eq(webhooks.id, webhook.id));
    }
    return outcome;
  };

  if (webhook === undefined || !webhook.active)
    return finish("failed", "The webhook was removed or turned off.");

  const giveUp = (error: string) => {
    const started = Date.parse(params.event?.at ?? "") || job.createdAt.getTime();
    return at.getTime() - started >= RETRY_WINDOW_MS
      ? finish("failed", error)
      : finish("retry", error);
  };

  const target = await outboundTargetProblem(webhook.url, deps);
  if (target === "lookup-failed")
    return giveUp(`DNS lookup failed for ${new URL(webhook.url).hostname}`);
  if (target !== undefined) return finish("failed", target);

  const body = JSON.stringify(params.event);
  const secret = secrets.decrypt(webhook.secret, webhookSecretLocation(webhook.id));
  try {
    const response = await (deps.fetch ?? fetch)(webhook.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "BrandKit-Webhooks/1",
        [SIGNATURE_HEADER]: signWebhook(secret, body, at),
      },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
    });
    if (response.status >= 200 && response.status < 300) return finish("delivered", null);
    return giveUp(`The receiver answered ${response.status}.`);
  } catch (error) {
    return giveUp(`Delivery failed: ${(error as Error).name}`);
  }
}
