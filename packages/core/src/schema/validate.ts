/**
 * Runtime validation for untrusted brand configs (plan §9.1, §11). Results are fresh objects:
 * the caller's input is never returned or modified.
 */
import type { z } from "zod";

import { BrandKitErrorCode, BrandKitValidationError } from "../errors";
import type { BrandKitIssue } from "../errors";
import { RESERVED_KEYS } from "../policy";
import type { BrandConfigInput, BrandRegistry } from "../types";

import { createBrandSchemas, defaultBrandSchemas } from "./brand";
import type { BrandSchemaOptions, BrandSchemas } from "./brand";

export type ValidateOptions = BrandSchemaOptions;

export type SafeValidateResult<T> =
  { success: true; data: T } | { success: false; issues: BrandKitIssue[] };

type Path = (string | number)[];

function schemasFor(options?: ValidateOptions): BrandSchemas {
  return options?.assets === undefined ? defaultBrandSchemas : createBrandSchemas(options);
}

/** Finds `__proto__`, `constructor` and `prototype` keys anywhere in the input (G-21). */
function findReservedKeys(value: unknown, path: Path, issues: BrandKitIssue[]): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => findReservedKeys(item, [...path, index], issues));
    return;
  }
  if (value === null || typeof value !== "object") return;
  for (const key of Object.keys(value)) {
    if (RESERVED_KEYS.has(key)) {
      issues.push({
        code: BrandKitErrorCode.ReservedKey,
        path: [...path, key],
        message: `The key "${key}" is not allowed.`,
      });
    } else {
      findReservedKeys((value as Record<string, unknown>)[key], [...path, key], issues);
    }
  }
}

function toPath(path: readonly PropertyKey[]): Path {
  return path.map((segment) => (typeof segment === "number" ? segment : String(segment)));
}

function bkCodeOf(issue: z.core.$ZodIssue): BrandKitErrorCode | undefined {
  if (issue.code !== "custom") return undefined;
  const code: unknown = issue.params?.bkCode;
  return typeof code === "string" ? (code as BrandKitErrorCode) : undefined;
}

/** Converts Zod issues to BrandKit issues with stable codes. */
export function toBrandKitIssues(issues: readonly z.core.$ZodIssue[]): BrandKitIssue[] {
  const out: BrandKitIssue[] = [];
  for (const issue of issues) {
    const path = toPath(issue.path);
    const bkCode = bkCodeOf(issue);
    if (bkCode !== undefined) {
      out.push({ code: bkCode, path, message: issue.message, received: issue.input });
      continue;
    }
    switch (issue.code) {
      case "unrecognized_keys":
        for (const key of issue.keys) {
          if (RESERVED_KEYS.has(key)) continue; // reported as BK_E_RESERVED_KEY
          out.push({
            code: BrandKitErrorCode.UnknownKey,
            path: [...path, key],
            message: `Unknown key "${key}". Check the spelling against the BrandKit config reference.`,
          });
        }
        break;
      case "invalid_type":
        out.push(
          issue.input === undefined
            ? {
                code: BrandKitErrorCode.InvalidType,
                path,
                message: `Required: expected ${issue.expected}.`,
              }
            : {
                code: BrandKitErrorCode.InvalidType,
                path,
                message: `Expected ${issue.expected}.`,
                received: issue.input,
              },
        );
        break;
      case "invalid_value":
        out.push({
          code: BrandKitErrorCode.InvalidValue,
          path,
          message: `Expected one of: ${issue.values.map((v) => JSON.stringify(v)).join(", ")}.`,
          received: issue.input,
        });
        break;
      case "invalid_union":
        out.push({
          code: BrandKitErrorCode.InvalidType,
          path,
          message: "Expected a string, number, boolean or null.",
          received: issue.input,
        });
        break;
      default:
        out.push({
          code: BrandKitErrorCode.Validation,
          path,
          message: issue.message,
          received: issue.input,
        });
    }
  }
  return out;
}

function run<T>(schema: z.ZodType, input: unknown): SafeValidateResult<T> {
  const reserved: BrandKitIssue[] = [];
  findReservedKeys(input, [], reserved);
  const result = schema.safeParse(input, { reportInput: true });
  if (reserved.length === 0 && result.success) return { success: true, data: result.data as T };
  const issues = [...reserved, ...(result.success ? [] : toBrandKitIssues(result.error.issues))];
  return { success: false, issues };
}

/**
 * Validates one brand from an untrusted source (JSON file, database, API).
 * A child brand may omit fields its parent provides.
 *
 * @throws {BrandKitValidationError} listing every problem found.
 */
export function validateBrand(input: unknown, options?: ValidateOptions): BrandConfigInput {
  const result = safeValidateBrand(input, options);
  if (!result.success) throw new BrandKitValidationError(result.issues);
  return result.data;
}

/** Like {@link validateBrand}, but returns the issues instead of throwing. */
export function safeValidateBrand(
  input: unknown,
  options?: ValidateOptions,
): SafeValidateResult<BrandConfigInput> {
  return run<BrandConfigInput>(schemasFor(options).brandConfigInputSchema, input);
}

/**
 * Validates a whole registry from an untrusted source. Issue paths start at the registry root,
 * e.g. `brands.acme.theme.modes.light.colors.primary`.
 *
 * @throws {BrandKitValidationError} listing every problem found.
 */
export function validateRegistry(input: unknown, options?: ValidateOptions): BrandRegistry {
  const result = safeValidateRegistry(input, options);
  if (!result.success) throw new BrandKitValidationError(result.issues);
  return result.data;
}

/** Like {@link validateRegistry}, but returns the issues instead of throwing. */
export function safeValidateRegistry(
  input: unknown,
  options?: ValidateOptions,
): SafeValidateResult<BrandRegistry> {
  return run<BrandRegistry>(schemasFor(options).brandRegistrySchema, input);
}
