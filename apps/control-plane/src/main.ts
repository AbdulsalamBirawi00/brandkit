#!/usr/bin/env node
/**
 * control-plane CLI:
 *   control-plane migrate   apply pending database migrations
 *   control-plane serve     run the HTTP API (DATABASE_URL, HOST, PORT)
 */
import { serve } from "@hono/node-server";

import { createApp } from "./app";
import { loadConfig } from "./config";
import { connect, migrate } from "./db/client";

const command = process.argv[2];
let config: ReturnType<typeof loadConfig>;
try {
  config = loadConfig();
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}

if (command === "migrate") {
  await migrate(config.DATABASE_URL);
  console.log("control-plane: migrations applied");
} else if (command === "serve") {
  const { db, close } = connect(config.DATABASE_URL);
  const server = serve(
    { fetch: createApp({ db }).fetch, hostname: config.HOST, port: config.PORT },
    (info) => console.log(`control-plane: listening on http://${info.address}:${info.port}`),
  );
  const shutdown = () => {
    server.close();
    void close();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
} else {
  console.error("Usage: control-plane <migrate|serve>");
  process.exitCode = 1;
}
