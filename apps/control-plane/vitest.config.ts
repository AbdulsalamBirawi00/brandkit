import { definePackageTestConfig } from "../../vitest.shared.ts";

export default definePackageTestConfig({
  coverage: 90,
  // The CLI and the node-postgres client need a real server: covered by `client.integration.test.ts`
  // when CONTROL_PLANE_TEST_DATABASE_URL is set (CI and the local platform stack).
  coverageExclude: ["src/main.ts", "src/db/client.ts"],
  // Route suites make many sequential requests to PGlite; under a full parallel `pnpm check`
  // the default 5 s per test is too tight.
  timeout: 30_000,
});
