/**
 * Service tokens for product instances (P8-08, PLATFORM.md §3, §7.1).
 *
 * Format `bkst_<tokenId>_<secret>`: the ID finds the row, the 256-bit secret proves it. Only the
 * SHA-256 of the secret is stored; random 32-byte secrets make a slow hash unnecessary.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";

import { PlatformErrorCode } from "@brandkit/platform-contract";
import { and, eq, isNull } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";

import { sha256 } from "../auth/sessions";
import type { RuntimeScope } from "../db/enums";
import { instances, serviceTokens } from "../db/schema";
import type { AppEnv } from "../http/context";
import { ProblemError } from "../http/problem";

const TOKEN_PATTERN = /^bkst_(tok_[0-9A-HJKMNP-TV-Z]{26})_([A-Za-z0-9_-]{43})$/;
/** `lastUsedAt` is written at most this often per token. */
const TOUCH_INTERVAL_MS = 60_000;

/** A new token for `tokenId`: the value to show once, and the hash to store. */
export function newServiceToken(tokenId: string) {
  const secret = randomBytes(32).toString("base64url");
  return { token: `bkst_${tokenId}_${secret}`, secretHash: sha256(secret) };
}

export function parseServiceToken(value: string) {
  const match = TOKEN_PATTERN.exec(value);
  return match === null ? undefined : { tokenId: match[1] ?? "", secret: match[2] ?? "" };
}

const unauthenticated = () =>
  new ProblemError(PlatformErrorCode.Unauthenticated, "Send a valid service token as Bearer.");

/**
 * Requires a live service token and, when given, `scope`. Requests are counted per token
 * (`429` with `Retry-After` past the limit).
 */
export function requireToken(scope?: RuntimeScope): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const { db, now, runtimeLimiter } = c.get("deps");
    const header = c.req.header("Authorization") ?? "";
    const parsed = parseServiceToken(header.replace(/^Bearer\s+/i, ""));
    if (parsed === undefined || !/^Bearer\s/i.test(header)) throw unauthenticated();

    const [row] = await db
      .select({ token: serviceTokens, instance: instances })
      .from(serviceTokens)
      .innerJoin(instances, eq(instances.id, serviceTokens.instanceId))
      .where(and(eq(serviceTokens.id, parsed.tokenId), isNull(serviceTokens.revokedAt)));
    const expected = Buffer.from(row?.token.secretHash ?? "0".repeat(64), "hex");
    const given = Buffer.from(sha256(parsed.secret), "hex");
    if (row === undefined || !timingSafeEqual(expected, given)) throw unauthenticated();

    const wait = runtimeLimiter.retryAfter(row.token.id);
    if (wait > 0) {
      throw new ProblemError(PlatformErrorCode.RateLimited, "Too many requests for this token.", {
        headers: { "Retry-After": String(wait) },
      });
    }
    runtimeLimiter.fail(row.token.id);

    if (scope !== undefined && !row.token.scopes.includes(scope)) {
      throw new ProblemError(PlatformErrorCode.Forbidden, `This token lacks the ${scope} scope.`);
    }

    const at = now();
    const lastUsed = row.token.lastUsedAt?.getTime() ?? 0;
    if (at.getTime() - lastUsed >= TOUCH_INTERVAL_MS) {
      await db
        .update(serviceTokens)
        .set({ lastUsedAt: at })
        .where(eq(serviceTokens.id, row.token.id));
    }
    c.set("caller", {
      tokenId: row.token.id,
      instanceId: row.instance.id,
      productId: row.instance.productId,
      kind: row.instance.kind as "shared" | "dedicated",
      customerId: row.instance.customerId,
      scopes: row.token.scopes,
    });
    await next();
  };
}
