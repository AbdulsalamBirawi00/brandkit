import { definePackageTestConfig } from "../../vitest.shared.ts";

export default definePackageTestConfig({
  coverage: 90,
  // The CLI, the node-postgres client and the driver connections need real servers: covered by
  // `client.integration.test.ts` and `drivers.integration.test.ts` (CI and the local platform stack).
  coverageExclude: ["src/main.ts", "src/db/client.ts", "src/drivers/connect.ts"],
  // Route suites make many sequential requests to PGlite; under a full parallel `pnpm check`
  // the default 5 s per test is too tight.
  timeout: 30_000,
});
