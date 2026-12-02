#!/usr/bin/env node
/**
 * control-plane CLI:
 *   control-plane migrate                       apply pending database migrations
 *   control-plane serve                         run the HTTP API
 *   control-plane worker                        run queued jobs (provisioning, purges, webhooks)
 *   control-plane create-admin <email> [role]   add a panel user; password on stdin (first owner)
 *   control-plane rotate-secrets                re-encrypt every secret with the first key
 *   control-plane generate-secret-key [keyId]   print a new BRANDKIT_SECRET_KEYS entry
 */
import { serve } from "@hono/node-server";

import { createAdmin } from "./admin/admins.routes";
import { createApp } from "./app";
import { PASSWORD_MIN_LENGTH } from "./auth/password";
import { loadConfig } from "./config";
import { connect, migrate } from "./db/client";
import { ADMIN_ROLES, type AdminRole } from "./db/enums";
import { rotateSecrets } from "./db/rotate-secrets";
import { createDrivers } from "./drivers";
import { createSecretBox, generateSecretKey } from "./secrets";
import { createWorker } from "./worker/worker";

const [command, ...args] = process.argv.slice(2);

if (command === "generate-secret-key") {
  console.log(
    generateSecretKey(args[0] ?? `k${new Date().toISOString().slice(0, 10).replaceAll("-", "")}`),
  );
  process.exit(0);
}

let config: ReturnType<typeof loadConfig>;
try {
  config = loadConfig();
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
const secrets = createSecretBox(config.BRANDKIT_SECRET_KEYS);

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks)
    .toString("utf8")
    .replace(/\r?\n$/, "");
}

if (command === "migrate") {
  await migrate(config.DATABASE_URL);
  console.log("control-plane: migrations applied");
} else if (command === "serve") {
  const { db, close } = connect(config.DATABASE_URL);
  const app = createApp({
    db,
    secrets,
    allowPrivateWebhooks: config.ALLOW_PRIVATE_WEBHOOKS,
    ...(config.PUBLIC_URL === undefined ? {} : { publicUrl: config.PUBLIC_URL }),
    ...(config.TRUSTED_PROXY_HEADER === undefined
      ? {}
      : { trustedProxyHeader: config.TRUSTED_PROXY_HEADER }),
  });
  const server = serve({ fetch: app.fetch, hostname: config.HOST, port: config.PORT }, (info) =>
    console.log(`control-plane: listening on http://${info.address}:${info.port}`),
  );
  const shutdown = () => {
    server.close();
    void close();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
} else if (command === "worker") {
  const { db, close } = connect(config.DATABASE_URL);
  const worker = createWorker({
    db,
    secrets,
    drivers: createDrivers(),
    now: () => new Date(),
    allowPrivateWebhooks: config.ALLOW_PRIVATE_WEBHOOKS,
    ...(config.PUBLIC_URL === undefined ? {} : { publicUrl: config.PUBLIC_URL }),
    ...(config.MIGRATIONS_CWD === undefined ? {} : { cwd: config.MIGRATIONS_CWD }),
  });
  console.log(`control-plane: worker ${worker.id} started`);
  worker.start();
  const shutdown = () => {
    console.log("control-plane: worker stopping after the current job");
    void worker.stop().then(close);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
} else if (command === "create-admin") {
  const [email, role = "owner"] = args;
  if (email === undefined || !ADMIN_ROLES.includes(role as AdminRole)) {
    console.error("Usage: control-plane create-admin <email> [owner|support]  (password on stdin)");
    process.exit(1);
  }
  if (process.stdin.isTTY) console.error("Password (input is visible; prefer piping it):");
  const password = await readStdin();
  if (password.length < PASSWORD_MIN_LENGTH) {
    console.error(`control-plane: the password needs at least ${PASSWORD_MIN_LENGTH} characters`);
    process.exit(1);
  }
  const { db, close } = connect(config.DATABASE_URL);
  try {
    const admin = await createAdmin(db, { email, role: role as AdminRole, password });
    console.log(`control-plane: created ${admin.role} ${admin.email} (${admin.id})`);
  } catch (error) {
    console.error(`control-plane: ${(error as Error).message}`);
    process.exitCode = 1;
  } finally {
    await close();
  }
} else if (command === "rotate-secrets") {
  const { db, close } = connect(config.DATABASE_URL);
  try {
    for (const result of await rotateSecrets(db, secrets)) {
      console.log(
        `control-plane: ${result.table}.${result.column}: ${result.reencrypted} of ${result.total} re-encrypted with key "${secrets.currentKeyId}"`,
      );
    }
  } finally {
    await close();
  }
} else {
  console.error(
    "Usage: control-plane <migrate|serve|worker|create-admin|rotate-secrets|generate-secret-key>",
  );
  process.exitCode = 1;
}
