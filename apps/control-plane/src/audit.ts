/**
 * Audit log (P8-09, PLATFORM.md §3, §7.5): one append-only row per admin write, written in the
 * same transaction as the write itself, so a change is never stored without its audit event.
 * Secret fields are redacted before they are stored.
 */
import { isIP } from "node:net";

import type { Database } from "./db/client";
import { auditEvents } from "./db/schema";
import { clientIp } from "./http/client-ip";
import type { AppContext } from "./http/context";
import { newId } from "./ids";

export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Field names whose values never reach the audit log. */
const SECRET_FIELDS =
  /^(password|passwordHash|secret|secretHash|token|csrfToken|connection|connectionString|adminConnection)$/i;
export const REDACTED = "[redacted]";

/** Deep copy with every secret-named field replaced by `[redacted]`. */
export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value === null || typeof value !== "object" || value instanceof Date) {
    return value instanceof Date ? value.toISOString() : value;
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, field]) => [
      key,
      SECRET_FIELDS.test(key) && field !== null && field !== undefined ? REDACTED : redact(field),
    ]),
  );
}

/** `{ field: { from, to } }` for the fields of `after` whose value differs from `before`. */
export function changesOf(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): Record<string, { from: unknown; to: unknown }> {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const [key, value] of Object.entries(after)) {
    if (value === undefined) continue;
    const from = redact(before[key]);
    const to = redact(value);
    if (JSON.stringify(from) !== JSON.stringify(to)) changes[key] = { from, to };
  }
  return changes;
}

export interface AuditEntry {
  action: string;
  target: { type: string; id: string };
  changes?: Record<string, unknown>;
}

/** Records changes made by the job worker: actor `system`, no IP. */
export async function auditSystem(db: Database | Tx, entries: AuditEntry[], at: Date) {
  if (entries.length === 0) return;
  await db.insert(auditEvents).values(
    entries.map((entry) => ({
      id: newId("evt", at.getTime()),
      at,
      actorType: "system",
      actorId: null,
      actorEmail: null,
      action: entry.action,
      targetType: entry.target.type,
      targetId: entry.target.id,
      changes: redact(entry.changes ?? {}) as Record<string, unknown>,
      ip: null,
    })),
  );
}

/**
 * Records admin writes, attributed to the signed-in admin and the client IP. `actor` names the
 * admin when there is no session yet (sign-in).
 */
export async function audit(
  db: Database | Tx,
  c: AppContext,
  entries: AuditEntry | AuditEntry[],
  actor?: { id: string; email: string },
) {
  const list = Array.isArray(entries) ? entries : [entries];
  if (list.length === 0) return;
  const admin = actor ?? c.get("admin");
  const ip = clientIp(c);
  const at = c.get("deps").now();
  await db.insert(auditEvents).values(
    list.map((entry) => ({
      id: newId("evt", at.getTime()),
      at,
      actorType: "admin",
      actorId: admin.id,
      actorEmail: admin.email,
      action: entry.action,
      targetType: entry.target.type,
      targetId: entry.target.id,
      changes: redact(entry.changes ?? {}) as Record<string, unknown>,
      ip: isIP(ip) === 0 ? null : ip,
    })),
  );
}
