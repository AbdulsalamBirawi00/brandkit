import { z } from "zod";

/** Environment of the control plane. Secrets-related settings arrive with P8-05. */
const ConfigSchema = z.object({
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, "must be a postgres:// or postgresql:// URL"),
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(4100),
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
