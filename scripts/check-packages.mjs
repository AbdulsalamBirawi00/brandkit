/**
 * Package quality gate (P5-11, P5-12). Run after `pnpm build`:
 *
 *   pnpm check:packages
 *
 * 1. Packs every package with `pnpm pack` (the same tarball npm users get).
 * 2. publint on each tarball; warnings count as errors.
 * 3. attw (Are the Types Wrong?) on each tarball, `esm-only` profile (D-15: ESM only).
 * 4. The `@brandkit/core` root entry must not pull in Zod; `/validate` must (G-11).
 * 5. Size budgets, minified + gzip, peers and other @brandkit packages excluded (plan §3.4).
 * 6. Tree-shaking: importing one helper must cost a small part of the whole entry.
 *
 * Exits with code 1 on any failure.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

import { build } from "esbuild";
import { publint } from "publint";
import { formatMessage } from "publint/utils";

const root = new URL("..", import.meta.url).pathname;
const PACKAGES = ["core", "react", "next", "ui", "themes", "platform-contract", "platform"];

/** Peers and Zod: never counted in a package's size. */
const PEERS = ["react", "react-dom", "react/*", "next", "next/*", "server-only", "zod"];

/** Externals for measuring `pkg` (e.g. "@brandkit/react"): peers and every other BrandKit package. */
const externalsFor = (pkg) => [
  ...PEERS,
  ...PACKAGES.map((name) => `@brandkit/${name}`)
    .filter((name) => name !== pkg)
    .flatMap((name) => [name, `${name}/*`]),
];

/** "@brandkit/core/validate" → "@brandkit/core". */
const packageOf = (specifier) => specifier.split("/").slice(0, 2).join("/");

/**
 * gzip budgets in bytes. `core` and `react` are the §3.4 targets for 0.1.0; the others guard
 * against regressions with about 25% headroom over their size when the budget was set (D-78).
 */
const BUDGETS = [
  { name: "@brandkit/core", code: 'export * from "@brandkit/core";', limit: 6_000 },
  {
    name: "@brandkit/core/validate",
    code: 'export * from "@brandkit/core/validate";',
    limit: 6_250,
  },
  { name: "@brandkit/react", code: 'export * from "@brandkit/react";', limit: 5_000 },
  { name: "@brandkit/next/server", code: 'export * from "@brandkit/next/server";', limit: 3_000 },
  { name: "@brandkit/ui", code: 'export * from "@brandkit/ui";', limit: 1_000 },
  { name: "@brandkit/ui/styles.css", file: "packages/ui/dist/styles.css", limit: 2_000 },
  { name: "@brandkit/themes", code: 'export * from "@brandkit/themes";', limit: 1_500 },
  { name: "@brandkit/platform", code: 'export * from "@brandkit/platform";', limit: 2_500 },
];

/** One small import must stay well below the full entry (tree-shaking works end to end). */
const TREE_SHAKING = [
  {
    name: "{ getContrastRatio } from @brandkit/core",
    code: 'export { getContrastRatio } from "@brandkit/core";',
    of: "@brandkit/core",
  },
  {
    name: "{ useFeature } from @brandkit/react",
    code: 'export { useFeature } from "@brandkit/react";',
    of: "@brandkit/react",
  },
];
const TREE_SHAKING_MAX_SHARE = 0.25;

/**
 * attw checks JavaScript and types only; data exports such as `./styles.css` or
 * `./openapi.yaml` are skipped (JSON stays checked: attw understands it).
 */
function dataEntrypoints(name) {
  const { exports = {} } = JSON.parse(
    readFileSync(join(root, "packages", name, "package.json"), "utf8"),
  );
  const data = Object.keys(exports).filter((entry) => /\.(css|ya?ml)$/.test(entry));
  return data.length === 0 ? [] : ["--exclude-entrypoints", ...data];
}

let failed = false;
const fail = (message) => {
  failed = true;
  console.error(`  ✗ ${message}`);
};
const pass = (message) => console.log(`  ✓ ${message}`);

/** Bundles `code` as an app would (minified ESM, browser), with only BrandKit's own code inside. */
async function bundle(code, pkg) {
  const result = await build({
    // Resolve from the measured package itself: it imports itself by name (package self-reference).
    stdin: { contents: code, resolveDir: join(root, "packages", pkg.split("/")[1]), loader: "js" },
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    write: false,
    metafile: true,
    logLevel: "silent",
    external: externalsFor(pkg),
  });
  const output = result.outputFiles[0]?.contents ?? new Uint8Array();
  return { gzip: gzipSync(output, { level: 9 }).length, metafile: result.metafile };
}

const importsOf = (metafile) =>
  Object.values(metafile.outputs).flatMap((output) => output.imports.map((entry) => entry.path));

const kB = (bytes) => `${(bytes / 1000).toFixed(2)} kB`;

const packDir = mkdtempSync(join(tmpdir(), "brandkit-pack-"));
try {
  console.log("Pack");
  const tarballs = {};
  for (const name of PACKAGES) {
    const output = execFileSync("pnpm", ["pack", "--pack-destination", packDir], {
      cwd: join(root, "packages", name),
      encoding: "utf8",
    });
    tarballs[name] = output.trim().split("\n").at(-1).trim();
    pass(`@brandkit/${name} → ${tarballs[name].replace(`${packDir}/`, "")}`);
  }

  console.log("\npublint");
  for (const name of PACKAGES) {
    const tarball = readFileSync(tarballs[name]);
    const { messages, pkg } = await publint({
      pack: {
        tarball: tarball.buffer.slice(tarball.byteOffset, tarball.byteOffset + tarball.byteLength),
      },
      level: "suggestion",
      strict: true,
    });
    const problems = messages.filter((message) => message.type !== "suggestion");
    for (const message of messages) {
      const text = `@brandkit/${name}: ${formatMessage(message, pkg, { color: false })}`;
      if (message.type === "suggestion") console.log(`  · ${text}`);
      else fail(text);
    }
    if (problems.length === 0) pass(`@brandkit/${name}`);
  }

  console.log("\nattw (esm-only)");
  for (const name of PACKAGES) {
    try {
      execFileSync(
        join(root, "node_modules/.bin/attw"),
        [
          tarballs[name],
          ...["--profile", "esm-only", "--format", "ascii", "--no-color"],
          ...dataEntrypoints(name),
        ],
        { encoding: "utf8", stdio: "pipe" },
      );
      pass(`@brandkit/${name}`);
    } catch (error) {
      fail(`@brandkit/${name}\n${error.stdout ?? error.message}`);
    }
  }

  console.log("\nZod only behind /validate (G-11)");
  const coreImports = importsOf(
    (await bundle('export * from "@brandkit/core";', "@brandkit/core")).metafile,
  );
  if (coreImports.some((path) => path === "zod" || path.startsWith("zod/"))) {
    fail("@brandkit/core imports zod; keep schemas behind @brandkit/core/validate");
  } else pass("@brandkit/core does not import zod");
  const validateImports = importsOf(
    (await bundle('export * from "@brandkit/core/validate";', "@brandkit/core")).metafile,
  );
  if (validateImports.some((path) => path === "zod" || path.startsWith("zod/"))) {
    pass("@brandkit/core/validate imports zod (sanity check)");
  } else
    fail(
      "@brandkit/core/validate no longer imports zod: is this check still measuring the right thing?",
    );

  console.log("\nSize (minified + gzip, peers excluded)");
  const sizes = {};
  for (const { name, code, file, limit } of BUDGETS) {
    const gzip =
      file === undefined
        ? (await bundle(code, packageOf(name))).gzip
        : gzipSync(readFileSync(join(root, file)), { level: 9 }).length;
    sizes[name] = gzip;
    const line = `${name.padEnd(26)} ${kB(gzip).padStart(9)}`;
    if (gzip > limit) fail(`${line}  over budget ${kB(limit)}`);
    else pass(`${line}  budget ${kB(limit)}`);
  }

  console.log("\nTree-shaking");
  for (const { name, code, of } of TREE_SHAKING) {
    const { gzip } = await bundle(code, of);
    const share = gzip / sizes[of];
    const line = `${name.padEnd(42)} ${kB(gzip).padStart(9)} (${Math.round(share * 100)}% of ${of})`;
    if (share > TREE_SHAKING_MAX_SHARE) fail(`${line}, max ${TREE_SHAKING_MAX_SHARE * 100}%`);
    else pass(line);
  }
} finally {
  rmSync(packDir, { recursive: true, force: true });
}

if (failed) {
  console.error("\nPackage checks failed.");
  process.exit(1);
}
console.log("\nAll package checks passed.");
