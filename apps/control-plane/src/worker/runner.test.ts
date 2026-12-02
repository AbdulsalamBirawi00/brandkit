import { describe, expect, it } from "vitest";

import {
  MAX_OUTPUT,
  PermanentError,
  redactOutput,
  runCommand,
  runMigration,
  secretsOf,
  substitute,
} from "./runner";

const node = process.execPath;
const CONNECTION = "postgres://bk_acme_app:S3cret-pw_xyz@db.internal:5432/bk_acme";
const input = {
  customerId: "acme",
  jobId: "job_01M8V9000000000000000000AA",
  release: "2026.12.1",
  connectionString: CONNECTION,
  seed: false,
};

describe("helpers", () => {
  it("substitutes only the runner variables", () => {
    expect(
      substitute("--url=${DATABASE_URL} ${HOME} $DATABASE_URL", { DATABASE_URL: "pg://x" }),
    ).toBe("--url=pg://x ${HOME} $DATABASE_URL");
  });

  it("finds the secrets in URL and ADO connection strings", () => {
    expect(secretsOf("postgres://u:p%40ss@h/d")).toEqual([
      "postgres://u:p%40ss@h/d",
      "p%40ss",
      "p@ss",
    ]);
    expect(secretsOf("Server=h;Password={a;b}}};User Id=u")).toEqual([
      "Server=h;Password={a;b}}};User Id=u",
      "{a;b}}}",
      "a;b}",
    ]);
    expect(secretsOf("Server=h;User Id=u")).toEqual(["Server=h;User Id=u"]);
  });

  it("redacts secrets and keeps the last 64 kB", () => {
    expect(redactOutput("pw=hunter22 and abc", ["hunter22", "abc"])).toBe("pw=[redacted] and abc");
    const long = redactOutput(`${"a".repeat(MAX_OUTPUT)}tail`, []);
    expect(long).toHaveLength(MAX_OUTPUT);
    expect(long.endsWith("tail")).toBe(true);
  });
});

describe("command runner", () => {
  const run = (script: string, extra: Partial<typeof input> = {}, timeoutSeconds?: number) =>
    runMigration(
      {
        type: "command",
        argv: [node, "-e", script, "${BRANDKIT_CUSTOMER_ID}"],
        ...(timeoutSeconds === undefined ? {} : { timeoutSeconds }),
      },
      { ...input, ...extra },
      { db: undefined as never, now: () => new Date() },
    );

  it("runs without a shell, with the runner variables and nothing secret from the worker", async () => {
    process.env["BRANDKIT_SECRET_KEYS"] = "worker-only-secret";
    try {
      const output = await run(
        "console.log(JSON.stringify({ arg: process.argv[1], env: Object.keys(process.env).filter((k) => k.startsWith('BRANDKIT') || k === 'DATABASE_URL').sort(), url: process.env.DATABASE_URL, release: process.env.BRANDKIT_RELEASE, seed: process.env.BRANDKIT_SEED ?? null }))",
      );
      const parsed = JSON.parse(output) as Record<string, unknown>;
      expect(parsed).toEqual({
        arg: "acme",
        env: ["BRANDKIT_CUSTOMER_ID", "BRANDKIT_RELEASE", "DATABASE_URL"],
        url: "[redacted]",
        release: "2026.12.1",
        seed: null,
      });
    } finally {
      delete process.env["BRANDKIT_SECRET_KEYS"];
    }
  });

  it("sets BRANDKIT_SEED=1 for the seed run", async () => {
    expect((await run("console.log(process.env.BRANDKIT_SEED)", { seed: true })).trim()).toBe("1");
  });

  it("rejects on a non-zero exit with the redacted output", async () => {
    const failing = run(
      "console.error('cannot reach ' + process.env.DATABASE_URL); process.exit(3)",
    );
    await expect(failing).rejects.toThrow(/Exited with code 3\.\ncannot reach \[redacted\]/);
    await expect(failing).rejects.not.toThrow(/S3cret/);
  });

  it("kills a command that runs too long", async () => {
    await expect(
      runCommand([node, "-e", "setTimeout(() => {}, 60000)"], {
        env: {},
        timeoutMs: 200,
        secrets: [],
      }),
    ).rejects.toThrow(/Timed out after 0.2 s/);
  });

  it("rejects when the command cannot start", async () => {
    await expect(
      runCommand(["/nonexistent/migrate"], { env: {}, timeoutMs: 1000, secrets: [] }),
    ).rejects.toThrow(/Could not start \/nonexistent\/migrate/);
  });
});

describe("webhook runner", () => {
  const at = new Date("2026-12-02T08:00:00Z");
  const runner = { type: "webhook" as const, url: "https://pos.example.com/migrate", seed: true };
  const deps = (overrides: Record<string, unknown> = {}) => ({
    db: undefined as never,
    now: () => at,
    publicUrl: "https://cp.example.com/",
    lookup: () => Promise.resolve(["93.184.216.34"]),
    ...overrides,
  });

  it("needs PUBLIC_URL and a public address", async () => {
    await expect(
      runMigration(runner, input, deps({ publicUrl: undefined })),
    ).rejects.toBeInstanceOf(PermanentError);
    await expect(
      runMigration(runner, input, deps({ lookup: () => Promise.resolve(["10.0.0.1"]) })),
    ).rejects.toBeInstanceOf(PermanentError);
    const lookupFailed = runMigration(
      runner,
      input,
      deps({ lookup: () => Promise.reject(new Error("x")) }),
    );
    await expect(lookupFailed).rejects.toThrow(/DNS lookup failed/);
    await expect(lookupFailed).rejects.not.toBeInstanceOf(PermanentError);
  });
});
