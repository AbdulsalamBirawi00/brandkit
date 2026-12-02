import { PlatformErrorCode } from "@brandkit/platform-contract";
import type { Context } from "hono";

import { ProblemError } from "./problem";

/** Opaque cursor: the last row's sort key. */
export const encodeCursor = (key: string) => Buffer.from(key, "utf8").toString("base64url");

export function decodeCursor(cursor: string | undefined): string | undefined {
  if (cursor === undefined) return undefined;
  const key = Buffer.from(cursor, "base64url").toString("utf8");
  if (key === "" || encodeCursor(key) !== cursor) {
    throw new ProblemError(PlatformErrorCode.Validation, "Invalid cursor.", {
      issues: [{ path: "cursor", code: PlatformErrorCode.Validation, message: "Invalid cursor" }],
    });
  }
  return key;
}

/** Fetch `limit + 1` rows, then call this: the extra row only signals a next page. */
export function page<T>(rows: T[], limit: number, keyOf: (row: T) => string) {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    nextCursor: rows.length > limit && last !== undefined ? encodeCursor(keyOf(last)) : null,
  };
}

export const etagOf = (version: number) => `"v${version}"`;

/**
 * The record version named by `If-Match` (PLATFORM.md §7.2). Missing or malformed → 412, so a
 * client that never read the record cannot overwrite it blindly.
 */
export function ifMatchVersion(c: Context): number {
  const match = /^(?:W\/)?"v(\d{1,9})"$/.exec(c.req.header("If-Match")?.trim() ?? "");
  if (match === null) {
    throw new ProblemError(
      PlatformErrorCode.PreconditionFailed,
      'Send If-Match with the ETag from your last read (for example "v3").',
    );
  }
  return Number(match[1]);
}

export const stale = () =>
  new ProblemError(
    PlatformErrorCode.PreconditionFailed,
    "The record changed since you read it. Read it again and retry.",
  );

/** Postgres SQLSTATE of a failed query (node-postgres and PGlite; Drizzle wraps it in `cause`). */
export function pgCode(error: unknown): string | undefined {
  for (let current: unknown = error, depth = 0; current && depth < 4; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) return code;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

/** Postgres constraint name of a failed query, when it reports one. */
export function pgConstraint(error: unknown): string | undefined {
  for (let current: unknown = error, depth = 0; current && depth < 4; depth += 1) {
    const constraint = (current as { constraint?: unknown }).constraint;
    if (typeof constraint === "string") return constraint;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

export const UNIQUE_VIOLATION = "23505";

/** The only row of a query that must return one (an insert/update `returning()`, a join on a FK). */
export function single<T>(rows: readonly T[]): T {
  const [row] = rows;
  if (row === undefined) throw new Error("Expected a row, got none");
  return row;
}

/** A path parameter of the matched route (always present once the route matched). */
export function param(c: Context, name: string): string {
  return c.req.param(name) ?? "";
}
