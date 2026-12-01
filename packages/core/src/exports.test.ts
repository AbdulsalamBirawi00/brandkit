import { dirname, resolve } from "node:path";

import { expect, it } from "vitest";

import { getExportSurface } from "../../../test-utils/export-surface.ts";

// P5-10: the public API of every entry, values and types. A change here is an API change:
// update the snapshot with `pnpm test -- -u` and call it out in the changeset.
it("keeps the public export surface", () => {
  const tsconfig = resolve(dirname(expect.getState().testPath ?? ""), "../tsconfig.json");
  expect(
    getExportSurface(tsconfig, ["src/index.ts", "src/validate.ts", "src/fixtures/index.ts"]),
  ).toMatchSnapshot();
}, 60_000);
