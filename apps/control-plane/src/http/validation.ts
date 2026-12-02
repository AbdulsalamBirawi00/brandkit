import { PlatformErrorCode } from "@brandkit/platform-contract";
import type { Context } from "hono";
import type { z } from "zod";

import { ProblemError, validationError } from "./problem";

const dotted = (path: readonly PropertyKey[]) => path.map(String).join(".");

/** Parses with a zod schema; every issue becomes a `BK_P_VALIDATION` issue at its dotted path. */
export function parseOrThrow<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw validationError(
    result.error.issues.map((issue) => ({
      path: dotted(issue.path),
      code: PlatformErrorCode.Validation,
      message: issue.message,
    })),
  );
}

/** Reads a JSON body; an empty body counts as `{}` when `optional` is set. */
export async function readJson(c: Context, { optional = false } = {}): Promise<unknown> {
  const text = await c.req.text();
  if (text.trim() === "") {
    if (optional) return {};
    throw new ProblemError(PlatformErrorCode.Validation, "A JSON request body is required.", {
      issues: [{ path: "", code: PlatformErrorCode.Validation, message: "Required" }],
    });
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ProblemError(PlatformErrorCode.Validation, "The request body is not valid JSON.", {
      issues: [{ path: "", code: PlatformErrorCode.Validation, message: "Invalid JSON" }],
    });
  }
}

/** Reads and validates a JSON body in one step. */
export async function body<T extends z.ZodType>(
  c: Context,
  schema: T,
  options?: { optional?: boolean },
): Promise<z.output<T>> {
  return parseOrThrow(schema, await readJson(c, options));
}
