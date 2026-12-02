/**
 * The product's migration runner (P8-11, PLATFORM.md §6.3). BrandKit never knows the product's
 * schema (D-88): it runs the product's own command, or calls the product's own webhook, for one
 * customer database at a time.
 */
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";

import type { Tx } from "../audit";
import type { Database } from "../db/client";
import type { MigrationRunner } from "../db/enums";
import { oneTimeLinks } from "../db/schema";
import { outboundTargetProblem } from "../webhooks";

/** Output kept on the job step (PLATFORM.md §6.3). */
export const MAX_OUTPUT = 64 * 1024;
const DEFAULT_TIMEOUT_SECONDS = 600;
const ONE_TIME_LINK_MS = 5 * 60_000;
/** Variables a command inherits from the worker; nothing else, so no control-plane secret leaks. */
const INHERITED_ENV = ["PATH", "HOME", "LANG", "TZ", "SYSTEMROOT", "TEMP", "TMP"];

export interface RunInput {
  customerId: string;
  jobId: string;
  release: string;
  connectionString: string;
  /** `true` for the seed run (`BRANDKIT_SEED=1`). */
  seed: boolean;
}

export interface RunnerDependencies {
  db: Database | Tx;
  now: () => Date;
  /** Public base URL of the control plane, for the webhook runner's one-time link. */
  publicUrl?: string;
  /** Working directory for command runners. */
  cwd?: string;
  fetch?: typeof fetch;
  lookup?: (hostname: string) => Promise<string[]>;
  allowPrivateWebhooks?: boolean;
}

/** A failure that a retry cannot fix (bad configuration); the job fails at once. */
export class PermanentError extends Error {}

/** Replaces each secret in `text`, then keeps the last {@link MAX_OUTPUT} characters. */
export function redactOutput(text: string, secrets: string[]): string {
  let result = text;
  for (const secret of secrets.filter((value) => value.length >= 4)) {
    result = result.split(secret).join("[redacted]");
  }
  return result.length > MAX_OUTPUT ? result.slice(result.length - MAX_OUTPUT) : result;
}

/** Secrets that may appear in output: the whole connection string and its password. */
export function secretsOf(connectionString: string): string[] {
  const secrets = [connectionString];
  try {
    const url = new URL(connectionString);
    if (url.password !== "") secrets.push(url.password, decodeURIComponent(url.password));
  } catch {
    const password = /(?:^|;)\s*password\s*=\s*(\{(?:[^}]|\}\})*\}|[^;]*)/i.exec(
      connectionString,
    )?.[1];
    if (password !== undefined) {
      secrets.push(password, password.replace(/^\{|\}$/g, "").replace(/\}\}/g, "}"));
    }
  }
  return secrets;
}

const variables = (input: RunInput): Record<string, string> => ({
  DATABASE_URL: input.connectionString,
  BRANDKIT_CUSTOMER_ID: input.customerId,
  BRANDKIT_RELEASE: input.release,
  ...(input.seed ? { BRANDKIT_SEED: "1" } : {}),
});

/** `${NAME}` → value for the runner variables only; other text stays as written. */
export const substitute = (argument: string, values: Record<string, string>) =>
  argument.replace(/\$\{([A-Z_]+)\}/g, (match, name: string) => values[name] ?? match);

/** Runs a command without a shell. Resolves with its output; rejects on a non-zero exit. */
export function runCommand(
  argv: readonly string[],
  options: { env: Record<string, string>; cwd?: string; timeoutMs: number; secrets: string[] },
): Promise<string> {
  return new Promise((resolve, reject) => {
    const [command = "", ...args] = argv.map((argument) => substitute(argument, options.env));
    const env: Record<string, string> = {};
    for (const name of INHERITED_ENV) {
      const value = process.env[name];
      if (value !== undefined) env[name] = value;
    }
    const child = spawn(command, args, {
      env: { ...env, ...options.env },
      ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    const collect = (chunk: Buffer) => {
      output += chunk.toString("utf8");
      // Keep memory bounded; only the tail is stored.
      if (output.length > MAX_OUTPUT * 2) output = output.slice(output.length - MAX_OUTPUT * 2);
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, options.timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(
        new Error(redactOutput(`Could not start ${command}: ${error.message}`, options.secrets)),
      );
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const text = redactOutput(output, options.secrets);
      if (timedOut) reject(new Error(`Timed out after ${options.timeoutMs / 1000} s.\n${text}`));
      else if (code === 0) resolve(text);
      else reject(new Error(`Exited with code ${code ?? "null"}.\n${text}`));
    });
  });
}

/** Creates a 5-minute one-time link to this customer's connection; returns the URL token. */
export async function createConnectionLink(
  db: Database | Tx,
  input: { customerId: string; jobId: string },
  at: Date,
) {
  const token = randomBytes(32).toString("base64url");
  await db.insert(oneTimeLinks).values({
    tokenHash: createHash("sha256").update(token).digest("hex"),
    kind: "connection",
    customerId: input.customerId,
    jobId: input.jobId,
    expiresAt: new Date(at.getTime() + ONE_TIME_LINK_MS),
    createdAt: at,
  });
  return token;
}

/** Runs the product's migration (or seed) for one customer. Resolves with the output to keep. */
export async function runMigration(
  runner: MigrationRunner,
  input: RunInput,
  deps: RunnerDependencies,
): Promise<string> {
  const timeoutMs = (runner.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS) * 1000;
  const secrets = secretsOf(input.connectionString);
  if (runner.type === "command") {
    return runCommand(runner.argv, {
      env: variables(input),
      ...(deps.cwd === undefined ? {} : { cwd: deps.cwd }),
      timeoutMs,
      secrets,
    });
  }

  if (deps.publicUrl === undefined) {
    throw new PermanentError("Webhook migration runners need PUBLIC_URL on the control plane.");
  }
  const target = await outboundTargetProblem(runner.url, deps);
  if (target === "lookup-failed") throw new Error(`DNS lookup failed for ${runner.url}`);
  if (target !== undefined) throw new PermanentError(target);
  // The connection itself never travels in the call: the runner fetches it once, within 5 min.
  const token = await createConnectionLink(deps.db, input, deps.now());
  const response = await (deps.fetch ?? fetch)(runner.url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "BrandKit-Migrations/1" },
    body: JSON.stringify({
      customerId: input.customerId,
      release: input.release,
      seed: input.seed,
      connectionUrl: `${deps.publicUrl.replace(/\/$/, "")}/v1/one-time/connections/${token}`,
    }),
    redirect: "manual",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = redactOutput((await response.text()).slice(0, MAX_OUTPUT), secrets);
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`The migration webhook answered ${response.status}.\n${text}`);
  }
  return text;
}
