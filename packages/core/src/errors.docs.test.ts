import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { BrandKitErrorCode } from "./errors";

/** P6-14: docs/reference/errors.md explains every code, and only codes that exist. */
describe("error-code reference page", () => {
  const page = readFileSync(
    resolve(dirname(expect.getState().testPath ?? ""), "../../../docs/reference/errors.md"),
    "utf8",
  );
  const headings = [...page.matchAll(/^### `(BK_E_[A-Z_]+)`$/gm)].map((match) => match[1]);

  it("has one section per code, in no particular order", () => {
    expect([...headings].sort()).toEqual(Object.values(BrandKitErrorCode).sort());
  });

  it("mentions no code that does not exist", () => {
    const known = new Set<string>(Object.values(BrandKitErrorCode));
    for (const [code] of page.matchAll(/BK_E_[A-Z_]+/g)) expect(known).toContain(code);
  });
});
