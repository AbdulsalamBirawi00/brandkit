import { defineConfig, devices } from "@playwright/test";

/** Port for the test server; the dev server uses 3140, so both can run at once. */
export const PORT = 3141;

/**
 * P4-15: server-rendered HTML per tenant, hydration warnings and the dark-mode cookie.
 * Uses `next dev`, because React reports hydration mismatches in detail only in development.
 * Chromium resolves every `*.localhost` name to this machine, so no hosts file is needed.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `node node_modules/next/dist/bin/next dev --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { NEXT_TELEMETRY_DISABLED: "1" },
  },
});
