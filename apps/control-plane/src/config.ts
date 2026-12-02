import { z } from "zod";

import { parseSecretKeys } from "./secrets";

/** Environment of the control plane. */
const ConfigSchema = z.object({
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, "must be a postgres:// or postgresql:// URL"),
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(4100),
  /** `keyId=base64key,…`; the first key encrypts (PLATFORM.md §7.3). */
  BRANDKIT_SECRET_KEYS: z.string().transform((value, context) => {
    try {
      return parseSecretKeys(value);
    } catch (error) {
      context.addIssue({ code: "custom", message: (error as Error).message });
      return z.NEVER;
    }
  }),
  /** Header a trusted reverse proxy sets to the client IP (e.g. `x-forwarded-for`). */
  TRUSTED_PROXY_HEADER: z
    .string()
    .regex(/^[A-Za-z0-9-]+$/, "must be a header name")
    .optional(),
  /** Public base URL of this control plane, for links handed to webhook migration runners. */
  PUBLIC_URL: z.url().optional(),
  /** Working directory of command migration runners (default: the worker's). */
  MIGRATIONS_CWD: z.string().min(1).optional(),
  /** `true` lets webhooks target private addresses: local development only (SSRF guard). */
  ALLOW_PRIVATE_WEBHOOKS: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
});

export type Config = z.infer<typeof ConfigSchema>;

/** Reads and checks the environment; throws one error that lists every problem. */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const result = ConfigSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `  ${issue.path.join(".")}: ${issue.message}`,
    );
    throw new Error(`Invalid control-plane configuration:\n${problems.join("\n")}`);
  }
  return result.data;
}
