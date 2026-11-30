import { fileURLToPath } from "node:url";

import { definePackageTestConfig } from "../../vitest.shared.ts";

export default definePackageTestConfig({
  coverage: 90,
  // `server-only` throws outside the react-server condition; the guard itself is Next's job.
  alias: { "server-only": fileURLToPath(new URL("./src/test-server-only.ts", import.meta.url)) },
});
