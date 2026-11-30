/**
 * P4-13: no module-level mutable state in @brandkit/next. Request data must only live in the
 * call that handles the request, never in a module variable shared by every tenant.
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const dir = fileURLToPath(new URL(".", import.meta.url));
const sources = readdirSync(dir).filter(
  (file) => /\.tsx?$/.test(file) && !file.includes(".test.") && !file.startsWith("test-"),
);

/** Top-level `let`/`var`, or a top-level const holding a mutable container. */
const MUTABLE = [
  /^(?:export\s+)?(?:let|var)\s/m,
  /^(?:export\s+)?const\s+\w+(?::[^=]+)?=\s*(?:new\s+(?:Map|Set|WeakMap|WeakSet|Array)\b|\[|\{)/m,
];

describe("module state", () => {
  it("has source files to check", () => {
    expect(sources).toContain("resolver.ts");
  });

  it.each(sources)("%s declares no module-level mutable state", (file) => {
    const text = readFileSync(`${dir}/${file}`, "utf8");
    for (const pattern of MUTABLE) expect(text).not.toMatch(pattern);
  });
});
