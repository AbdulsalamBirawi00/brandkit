/**
 * Tarball smoke test (P5-14). Run after `pnpm build`:
 *
 *   pnpm smoke:tarballs
 *
 * Packs every package with `pnpm pack`, copies each example outside the workspace, points its
 * `@brandkit/*` dependencies at the tarballs, installs with npm (not the workspace's pnpm, so no
 * workspace links or hoisting can hide a missing file or dependency), then type-checks and
 * builds it. This is what a user gets from `npm install @brandkit/react`.
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const PACKAGES = ["core", "react", "next", "ui", "themes"];
/** Root devDependencies the examples rely on, added at the root's exact versions. */
const ROOT_TOOLS = ["typescript", "@types/node"];
const rootPkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const SKIP = new Set([
  "node_modules",
  ".next",
  ".turbo",
  "dist",
  "e2e",
  "test-results",
  "playwright-report",
]);

const EXAMPLES = [
  {
    name: "react-vite",
    steps: [
      ["npx", "--no-install", "tsc", "-p", "tsconfig.json"],
      ["npm", "run", "build"],
    ],
  },
  // `next build` type-checks the project itself.
  { name: "next-app-router", steps: [["npm", "run", "build"]] },
  // The flagship also compiles Tailwind CSS v4 with @brandkit/themes/tailwind.css.
  { name: "multi-tenant-saas", steps: [["npm", "run", "build"]] },
];

const run = (command, args, cwd) => {
  console.log(`  $ ${[command, ...args].join(" ")}`);
  execFileSync(command, args, {
    cwd,
    stdio: "inherit",
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
  });
};

const work = mkdtempSync(join(tmpdir(), "brandkit-smoke-"));
const keep = process.argv.includes("--keep");
try {
  const packDir = join(work, "tarballs");
  mkdirSync(packDir);
  const tarballs = {};
  for (const name of PACKAGES) {
    const output = execFileSync("pnpm", ["pack", "--pack-destination", packDir], {
      cwd: join(root, "packages", name),
      encoding: "utf8",
    });
    tarballs[`@brandkit/${name}`] = `file:${output.trim().split("\n").at(-1).trim()}`;
  }
  console.log(`Packed ${Object.keys(tarballs).join(", ")}`);

  // Examples extend ../../tsconfig.base.json; a standalone app has its own full tsconfig, and
  // Turbopack refuses an `extends` outside the project root, so the copy inlines the base.
  const baseTsconfig = JSON.parse(readFileSync(join(root, "tsconfig.base.json"), "utf8"));

  for (const { name, steps } of EXAMPLES) {
    console.log(`\n${name}`);
    const dir = join(work, "examples", name);
    cpSync(join(root, "examples", name), dir, {
      recursive: true,
      filter: (source) =>
        !SKIP.has(basename(source)) && basename(source) !== "playwright.config.ts",
    });

    const pkgPath = join(dir, "package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
    for (const field of ["dependencies", "devDependencies"]) {
      for (const dep of Object.keys(pkg[field] ?? {})) {
        if (dep in tarballs) pkg[field][dep] = tarballs[dep];
      }
    }
    // The workspace root provides these; a standalone project lists them itself.
    pkg.devDependencies = { ...pkg.devDependencies };
    for (const tool of ROOT_TOOLS) pkg.devDependencies[tool] ??= rootPkg.devDependencies[tool];
    // @brandkit/next depends on @brandkit/react and @brandkit/core: use the tarballs there too.
    pkg.overrides = { ...tarballs };
    writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);

    // Standalone tsconfig; Playwright tests are not part of the build.
    const tsconfigPath = join(dir, "tsconfig.json");
    const tsconfig = JSON.parse(readFileSync(tsconfigPath, "utf8"));
    delete tsconfig.extends;
    tsconfig.compilerOptions = { ...baseTsconfig.compilerOptions, ...tsconfig.compilerOptions };
    tsconfig.include = tsconfig.include.filter(
      (entry) => entry !== "e2e" && entry !== "playwright.config.ts",
    );
    writeFileSync(tsconfigPath, `${JSON.stringify(tsconfig, null, 2)}\n`);

    run("npm", ["install", "--no-audit", "--no-fund", "--loglevel=error"], dir);
    for (const [command, ...args] of steps) run(command, args, dir);
  }
  console.log("\nAll examples install and build from the packed tarballs.");
} finally {
  if (keep) console.log(`\nKept ${work}`);
  else rmSync(work, { recursive: true, force: true });
}
