# BrandKit — Project Plan, Analysis & Tracker

> **One codebase. Unlimited brands.**
> This file is the **single source of truth** for BrandKit: the analysis of the project, every design decision, the resolved specification gaps, the timeline, and live progress.
> Anyone (human or AI assistant, in any account) should be able to open **this file alone** and know what we are building, why, where we are, and what to do next.

| Field | Value |
|---|---|
| Project | BrandKit — white-label engine for React & Next.js **plus a multi-tenant platform** (control plane, database per customer, control panel; any backend) (open-source monorepo) · https://github.com/AbdulsalamBirawi00/brandkit |
| Owner | Abdalsalam |
| Source spec | `BrandKit_Full_Project_Specification.md` (v1, kept in `docs/planning/`). **Where this plan and the spec disagree, this plan wins** (see §6, §8). |
| Plan version | **2.1** — platform scope added as Phase 8 (2026-12-01, D-86…D-90); 2.0: gaps resolved, additions accepted (2026-11-26) |
| Target release | **`0.1.0` on 2027-02-28 (tentative)**: was 2027-01-17; moved for the platform (D-90). Re-checked at M8a |
| Working mode | Part-time, single developer, $0 tooling |
| **Current phase** | **Phase 8 — Platform** (P8-01…P8-11 and P8-21 merged, plus the SQL Server driver fix (PR #33); P8-12…P8-15 merged (PRs #35…#38); P8-16 "any stack" guide done locally, not committed; next: P8-17 control panel; Q-12 license waits on the owner). Phase 6 paused after P6-01, P6-02, P6-14 (docs live on GitHub Pages); stretch P5-08, P4-10, P4-12 and P0-04 still open |
| **Current week** | **Week 0 (Nov 26 – Nov 29, 2026)** |
| **Overall progress** | **110 / 145 tasks done (76%)** — P8-16 waiting for a PR; 2 in progress (P0-04, P8-16) |
| Last updated | 2026-12-02 |

---

## Table of contents

**Part A — Understand the project**
1. [How to use this file](#1-how-to-use-this-file)
2. [Project summary](#2-project-summary)
3. [Project analysis](#3-project-analysis)
4. [Scope](#4-scope)
5. [Architecture](#5-architecture)

**Part B — Design (the resolved specification)**

6. [Resolved specification gaps (G-01 … G-22)](#6-resolved-specification-gaps)
7. [Additions beyond the spec (A-01 … A-14)](#7-additions-beyond-the-spec)
8. [Final configuration model (TypeScript)](#8-final-configuration-model-typescript)
9. [Final public API per package](#9-final-public-api-per-package)
10. [Token & CSS contract](#10-token--css-contract)
11. [Validation & security policy](#11-validation--security-policy)

**Part C — Execute and track**

12. [Timeline](#12-timeline)
13. [Phase plan & task tracker](#13-phase-plan--task-tracker)
14. [Milestones & release gates](#14-milestones--release-gates)
15. [Definition of Done](#15-definition-of-done)
16. [Testing matrix](#16-testing-matrix)
17. [Risks](#17-risks)
18. [Open questions](#18-open-questions)
19. [Decision log](#19-decision-log)
20. [Progress log](#20-progress-log)
21. [Engineering rules](#21-engineering-rules)
22. [Handoff: resuming in a new account / AI session](#22-handoff)
23. [Glossary](#23-glossary)

---

# PART A — Understand the project

## 1. How to use this file

**Status legend**

| Symbol | Meaning |
|---|---|
| ⬜ | Not started |
| 🟦 | In progress |
| ✅ | Done (meets Definition of Done, §15) |
| ⛔ | Blocked — write the reason in *Notes* |
| ⏭️ | Deferred / moved — write where in *Notes* |

**Every work session:**

1. Update task status in §13.
2. Update the header: *Current phase*, *Current week*, *Overall progress*, *Last updated*.
3. Add one line to the **Progress log** (§20).
4. Any API or behavior change → new row in the **Decision log** (§19). Never delete rows; supersede them.
5. Any new unknown → **Open questions** (§18).
6. Commit this file with the code: `docs(plan): update tracker`.

**ID scheme** (stable, never renumber): `G-xx` spec gap · `A-xx` addition · `Px-yy` task · `Mx` milestone · `D-xx` decision · `Q-xx` question · `RK-xx` risk · `B-xx` backlog.

---

## 2. Project summary

BrandKit lets **one** React/Next.js application serve **many tenants**, each with its own name, logos, favicon, colors, typography, light/dark themes, text direction, layout, navigation, login-page presentation, and UI feature flags — **without** duplicating code or deployments.

- It is **configuration infrastructure** (NPM packages), not a hosted SaaS.
- Brand configs come from TypeScript, JSON, a database, or an API — supplied by the host app.
- Parent/child **inheritance**, **request-scoped** tenant resolution, SSR without theme flash.
- **No AI** in the product. **$0** to develop and maintain.

| Package | Purpose |
|---|---|
| `@brandkit/core` | Types, Zod schemas, registry, inheritance, resolution, tokens, CSS — framework-free |
| `@brandkit/react` | `BrandProvider`, hooks, headless brand-aware components |
| `@brandkit/next` | Request-scoped resolution, App Router (required) + Pages Router (stretch) |
| `@brandkit/ui` | 3 small optional styled components |
| `@brandkit/themes` | 3 presets + Tailwind v4 bridge |

Examples: `react-vite`, `next-app-router`, `next-pages-router` (stretch), **`multi-tenant-saas`** (flagship fintech demo, 3 fictional tenants incl. one Arabic/RTL tenant).

**Platform (Phase 8, added 2026-12-01, D-86).** Branding alone is not the goal: the owner wants to sell **one product** (e.g. a POS) **many times**. The platform adds a **control plane** (service + its own database), a **database per customer**, **shared or dedicated hosting chosen per customer**, provisioning and fleet migrations, a **control panel**, and SDKs for TypeScript and .NET. Any other backend uses the OpenAPI runtime API directly, or runs in dedicated mode reading only env variables (D-87, D-88). See §4.5, §5.5 and Phase 8.

---

## 3. Project analysis

### 3.1 Strengths of the original spec

- **Clear product boundary** — BrandKit owns presentation; the host app owns auth, permissions, billing, data. This prevents the most common scope-creep trap.
- **Security-aware from day one** — "UI flags are never authorization", no secrets in client config, no module-level tenant state, untrusted hostnames.
- **Correct layering** — framework-free core, thin adapters, optional UI. This is what makes the library adoptable alongside MUI/shadcn/Tailwind.
- **Deterministic inheritance rules** written down before code.
- **Realistic first milestone** — core only, then React.

### 3.2 Weaknesses found

| Area | Finding | Resolved by |
|---|---|---|
| Schema completeness | Footer, text direction/locale, schema versioning, "on" colors missing | G-01, A-01, A-05, A-02 |
| Undefined behaviors | Dark fallback, missing feature keys, unknown brand, "valid color", asset policy | G-02, G-08, G-12, G-04, G-05 |
| Undefined APIs | `defineBrandConfig()`, `withBrand()` in Next package have no definition | G-10 |
| Security holes | CSS/HTML injection via token values; prototype pollution in merge; proxy headers | G-06, G-21, G-04 |
| SSR | `"system"` mode + SSR = theme flash; no CSP story | G-03, A-03, A-04 |
| Planning | Flagship demo never scheduled; Pages Router in roadmap but not in release scope; 6 weeks tight | G-13, G-14, G-20 |
| DX | No typed brand IDs / feature keys; no JSON Schema for JSON configs; no test helpers | A-07, A-06, A-10 |

### 3.3 Market positioning (why this is worth building)

Existing options are either **theme libraries** tied to one design system (MUI themes, shadcn CSS vars, Tailwind config) or **paid multi-tenant SaaS platforms**. BrandKit's niche is the **layer between them**: a framework-agnostic, typed, validated **tenant → presentation config** engine with SSR-safe Next.js resolution. Differentiators to emphasize in the README:

1. Request-scoped, leak-proof tenant resolution (tested).
2. Inheritance (parent/child brands) with deterministic merge.
3. Works with any styling system via CSS variables (plus a Tailwind v4 bridge).
4. First-class **RTL** brands (A-01) — rare in this space and directly useful for Arabic-market SaaS.
5. Validation with readable path errors + JSON Schema for non-TypeScript backends.

### 3.4 Success metrics for 0.1.0

| Metric | Target |
|---|---|
| Time from `npm install` to first branded page (Getting Started) | ≤ 10 minutes |
| `@brandkit/core` size (gzip, excluding Zod) | ≤ 6 kB |
| `@brandkit/react` size (gzip) | ≤ 5 kB |
| Core test coverage | ≥ 90% lines |
| Hydration warnings in Next examples | 0 |
| Cross-tenant leak test (≥ 200 interleaved requests) | 0 mismatches |
| Axe violations (serious/critical) in examples | 0 |

### 3.5 Verdict

The spec is sound and buildable. With the gaps closed (§6), scope trimmed (Pages Router + extra UI as stretch), and one buffer week, **0.1.0 by 2027-01-17 is realistic at ~12–15 h/week**.

---

## 4. Scope

### 4.1 Required for `0.1.0`

| # | Capability | Package | Phase |
|---|---|---|---|
| R1 | Configuration types + `schemaVersion` | core | P1 |
| R2 | Registry + resolution | core | P1 |
| R3 | Inheritance (deterministic, cycle-safe, pollution-safe) | core | P1 |
| R4 | Runtime validation (Zod) with path errors + error codes | core | P1 |
| R5 | Tokens + CSS variables (incl. derived `on-*` colors) | core | P1 |
| R6 | JSON Schema export | core | P1 |
| R7 | Provider + hooks, brand & mode switching, root/container scope | react | P2 |
| R8 | No-flash mode script + persisted mode | react/next | P2/P4 |
| R9 | Logo / Image / Text primitives | react | P3 |
| R10 | Headless layout, navigation, login primitives + feature helpers | react | P3 |
| R11 | Direction/locale per brand (RTL) | core/react | P1/P3 |
| R12 | Next.js App Router integration, SSR/hydration correctness | next | P4 |
| R13 | Flagship multi-tenant example | examples | P5 |
| R14 | Docs + tests + release pipeline | all | P5–P7 |

### 4.2 Stretch for `0.1.0` (otherwise `0.2.0`)

Pages Router adapter + example · MUI / shadcn recipes.

### 4.3 Deferred (post-release backlog, see end of §13)

~~Visual brand editor · hosted config service · DB adapters · remote theme dashboard~~ (moved into Phase 8, D-86) · CLI generator · large UI library · plugin marketplace · AI-assisted config · localized navigation labels · derived state colors (hover/active).

### 4.4 Never BrandKit's job (host app owns it)

Auth & sessions of the product's own users · authorization/permissions inside the product · the product's backend APIs and schema · billing/payments · actual login/register/reset logic.

Since D-86, **tenant provisioning, database-per-customer routing and module enforcement hooks are BrandKit's job** (platform, §4.5). Inside one customer's database, the product still owns its data and permissions.

### 4.5 Platform scope (Phase 8, required for `0.1.0`, D-86…D-90)

| # | Capability | Where | Tasks |
|---|---|---|---|
| R15 | Control-plane service + database: customers, domains, brand, modules, plan, hosting mode, status | `apps/control-plane` | P8-04…P8-09 |
| R16 | One database per customer: create, migrate (product's own command), fleet migrations, encrypted connection strings | control plane | P8-05, P8-10…P8-12 |
| R17 | Shared **and** dedicated hosting, chosen per customer | control plane + SDKs | P8-08, P8-13 |
| R18 | Backend-agnostic runtime API (OpenAPI 3.1) + TypeScript and .NET SDKs | `packages/platform`, `sdks/dotnet` | P8-02, P8-14…P8-16 |
| R19 | Control panel: customers, brand editor with preview, modules, plans, migrations, audit log | `apps/control-panel` | P8-17…P8-20 |
| R20 | Reference POS + isolation, e2e and security proof | `examples/platform-pos` | P8-21…P8-25 |

---

## 5. Architecture

### 5.1 Repository layout

```text
brandkit/
├── packages/
│   ├── core/
│   │   └── src/
│   │       ├── index.ts          # types, defineBrand, registry, merge, resolve, tokens, css, features
│   │       ├── validate.ts       # entry: @brandkit/core/validate (Zod schemas, validate*)
│   │       ├── schema/           # zod schemas + JSON Schema generation script
│   │       ├── merge.ts · resolve.ts · tokens.ts · css.ts · color.ts · errors.ts · features.ts
│   │       └── fixtures/         # acme, acme-premium, nova, orbit (RTL)
│   ├── react/                    # entries: "." (client), "./testing"
│   ├── next/                     # entries: "./server", "./client", "./pages"
│   ├── ui/
│   └── themes/                   # presets + tailwind.css bridge
├── examples/
│   ├── react-vite/
│   ├── next-app-router/
│   ├── next-pages-router/        # stretch
│   └── multi-tenant-saas/        # flagship
├── docs/                         # VitePress site; docs/planning/ holds spec + this plan
├── .changeset/  ·  .github/workflows/
├── package.json · pnpm-workspace.yaml · turbo.json · tsconfig.base.json
└── README.md
```

### 5.2 Dependency direction (one-way, enforced by lint rule)

```text
host app ──► @brandkit/react ─┐
host app ──► @brandkit/next  ─┼──► @brandkit/core ──► zod (only runtime dep, /validate entry only)
@brandkit/ui ──► @brandkit/react
@brandkit/themes ──► @brandkit/core (types only)
```

`core` never imports React, Next.js, or DOM APIs (enforced by an ESLint `no-restricted-imports` rule and a CI check that type-checks core without the DOM lib).

### 5.3 Toolchain & versions (checked on npm, 2026-11-26)

| Area | Choice | Version policy |
|---|---|---|
| Runtime | Node.js | `engines: ">=20.9"` (Next.js floor); CI on current + previous LTS |
| Package manager | pnpm (workspaces, `packageManager` pinned) | latest stable at setup |
| Orchestration | Turborepo | 2.x (2.11 current) |
| Build | tsup | 9.x (ESM + `.d.ts`) |
| Validation | Zod | **4.x** (4.6 current); `z.toJSONSchema()` for A-06 |
| React peer | `^18.2.0 \|\| ^19.0.0` | test on 18 and 19 (19.3 current) |
| Next peer | `^15.0.0 \|\| ^16.0.0` | test on 15 and 16 (16.4 current) |
| Tests | Vitest 5 · React Testing Library · Playwright · axe-core | |
| Docs | VitePress 1.x → GitHub Pages | |
| Release | Changesets 3.x + npm provenance | |
| Quality | ESLint · Prettier · publint · `@arethetypeswrong/cli` · size-limit | |
| Repo hygiene | Renovate (or Dependabot) · CodeQL · OpenSSF Scorecard | free for public repos |

### 5.4 Data flow

```text
Brand configs (TS / JSON / DB / API)
        │  validateBrand / validateRegistry   (untrusted input → typed config or BrandKitValidationError)
        ▼
defineBrandRegistry ── checks ids, parents, cycles, defaultBrand
        │
resolveBrand(registry, id) ── walks extends chain, deep-merges, memoized per registry, frozen
        │
        ├── createThemeTokens / createThemeCss ──► <style> on server or client
        ├── toClientBrand ──► JSON-safe payload ──► BrandProvider (client)
        └── filterNavigation / isFeatureEnabled ──► presentation only
```

### 5.5 Platform architecture (Phase 8)

```text
Control panel (apps/control-panel, Next.js) ──admin API──►  Control plane (apps/control-plane)
                                                            own DB: customers, domains, brand, modules,
                                                            plan, hosting mode, status, audit,
                                                            connection strings (encrypted, write-only)
                                                                 │ runtime API (OpenAPI, service tokens)
          ┌──────────────────────────────────────────────────────┼─────────────────────────────┐
          ▼                                                      ▼                             ▼
  SHARED deployment of the product                     DEDICATED deployment            Provisioner
  per request: host → customer → its DB                env file + compose bundle       create DB + login,
  (TS SDK, .NET SDK, or raw HTTP)                      from the control plane;         run product's own
  frontend: @brandkit/next loadBrand from it           app reads env only, no SDK      migrations, fleet runs
          │            │                                         │
     ┌────────┐   ┌────────┐                                ┌────────┐
     │ DB  A  │   │ DB  B  │   … one database per customer   │ DB  C  │
     └────────┘   └────────┘                                └────────┘
```

Proposed stack (confirmed in P8-01, D-89): control plane in TypeScript on Node (Hono + Drizzle ORM, PostgreSQL); panel in Next.js App Router branded with BrandKit; drivers for SQL Server and PostgreSQL customer databases; .NET SDK targets .NET 10.

---

# PART B — Design (the resolved specification)

## 6. Resolved specification gaps

Each gap: **problem → resolution → tasks that implement it**. All resolutions are **Accepted** (see §19).

### G-01 — Footer missing from layout type
- **Problem:** Spec §8 lists footer visibility/text, but `BrandLayoutConfig` has no `footer`.
- **Resolution:** add `footer?: { enabled?: boolean; text?: string; links?: BrandLink[] }`. New shared type `BrandLink = { label; href; external? }`, reused by login and footer.
- **Tasks:** P1-09, P3-04.

### G-02 — Partial dark theme fallback undefined
- **Resolution:** effective dark tokens = `merge(light, dark)`. If `dark` is absent, dark mode uses the light values, and `supportsDarkMode(brand) === false` lets apps hide the toggle.
- **Tasks:** P1-19, P2-08.

### G-03 — `"system"` mode and SSR flash
- **Problem:** the server can't know `prefers-color-scheme`; rendering the wrong mode and then switching causes a flash and a hydration mismatch.
- **Resolution:**
  1. Mode **preference** = `"light" | "dark" | "system"`; **resolved** mode = `"light" | "dark"`.
  2. CSS for **both** modes is emitted once (`createThemeCss(brand, { modes: "all" })`) using `[data-bk-mode="dark"]` selectors, so switching mode never re-injects CSS.
  3. A tiny inline **no-flash script** (A-03) runs in `<head>` before paint: reads the `bk-mode` cookie → falls back to `matchMedia` for `system` → sets `data-bk-mode` on `<html>`.
  4. React reads the resolved mode from the DOM attribute on mount, so server HTML and first client render agree (`suppressHydrationWarning` only on `<html>`).
- **Tasks:** P1-21, P2-04, P2-14, P4-06.

### G-04 — "Valid color value" undefined
- **Accepted forms:** hex `#rgb #rgba #rrggbb #rrggbbaa`; functions `rgb() rgba() hsl() hsla() hwb() lab() lch() oklab() oklch() color() color-mix()`; CSS named colors; `transparent`, `currentColor`; `var(--name)` and `var(--name, fallback)`.
- **Always rejected:** any of `; { } < > \ "` or a newline, `url(`, `expression(`, `/*`. Max length 128.
- Contrast checks and `on-*` derivation (A-02) only run on parseable hex/rgb/hsl/oklch values; other values pass through without derivation.
- **Tasks:** P1-11, P1-26.

### G-05 — Asset URL policy undefined
- **Allowed:** root-relative `/…`, relative `./…` / `../…`, `https://…`, `data:image/(png|jpeg|webp|gif|avif)` up to 64 kB.
- **Opt-in** via `validateBrand(input, { assets: { allowHttp: true, allowSvgData: true } })`: `http://`, `data:image/svg+xml`.
- **Rejected:** `javascript:`, `vbscript:`, `file:`, `blob:`, protocol-relative `//host`, whitespace/control characters.
- Optional `allowedHosts: string[]` restricts https asset hosts.
- **Tasks:** P1-11.

### G-06 — CSS/HTML injection through token values
- **Resolution (defense in depth):** (1) validators reject dangerous characters in **every** token group, not only colors; (2) `createThemeCss` re-checks each value and **throws** `BK_E_UNSAFE_TOKEN` rather than silently escaping; (3) CSS is inserted as text content, never by concatenating untrusted strings into `dangerouslySetInnerHTML`; (4) token **keys** must match `^[a-zA-Z][a-zA-Z0-9]*$`.
- **Tasks:** P1-11, P1-20, P1-26.

### G-07 — Token naming convention not fixed
- **Resolution:** frozen contract in §10: `--bk-{group}-{kebab-key}`, groups `color | font | radius | space | shadow`, keys sorted alphabetically.
- The spec's examples `--bk-type-font-family` and `--bk-spacing-md` become `--bk-font-family` and `--bk-space-md` (shorter, aligned with Tailwind v4 naming). Recorded in D-06.
- **Tasks:** P1-18.

### G-08 — Navigation `feature` key missing from `features`
- **Resolution:** an item is shown only if `visible !== false` **and** (`feature` is undefined **or** `features[feature] === true`). Missing key ⇒ hidden. Hidden parent ⇒ whole subtree hidden. A parent with no `href` whose children are all hidden is also hidden.
- **Tasks:** P1-22, P3-05.

### G-09 — `defineBrand()` cannot validate `extends`
- **Resolution:** `defineBrand` is a typed identity function (compile-time help only). `defineBrandRegistry` does the structural checks: record key === `brand.id`; `defaultBrand` exists; every `extends` target exists; no cycles; max inheritance depth 8.
- **Tasks:** P1-13, P1-14.

### G-10 — Undefined Next.js APIs (`defineBrandConfig`, `withBrand`)
- **Resolution:** dropped. Final API in §9.3: `createBrandResolver`, `hostnameMap`, `normalizeHostname`, `BrandStyles`, `BrandModeScript`, `getBrandMetadata`, `withBrandProps` (Pages Router, stretch).
- **Tasks:** P4-02 … P4-10.

### G-11 — Core "no runtime dependency" vs Zod
- **Resolution:** Zod 4 is the **only** runtime dependency of core and lives behind the `@brandkit/core/validate` entry. The `@brandkit/core` root entry (resolve/tokens/css) never imports Zod, so clients that receive pre-validated server data never ship Zod.
- **Tasks:** P1-08, P5-11.

### G-12 — Unknown brand ID behavior
- **Resolution:** `resolveBrand` throws `BrandNotFoundError` (`BK_E_BRAND_NOT_FOUND`). Fallback is explicit in the Next resolver: `onUnknownTenant: "notFound" | "default" | "throw"`, default `"notFound"` (safest: an unknown domain never silently shows another tenant's brand). In the provider, `setBrand(unknownId)` throws in development and logs + does nothing in production.
- **Tasks:** P1-16, P2-03, P4-02.

### G-13 — Flagship demo not scheduled
- **Resolution:** scheduled in Phase 5 (P5-03 … P5-07). One of its three tenants is Arabic/RTL to demonstrate A-01.

### G-14 — Pages Router in roadmap but not in release scope
- **Resolution:** stretch for 0.1.0 (P4-10, P4-12). The release is not blocked by it.

### G-15 — Portals / overlays outside the branded tree
- **Resolution:** root scope (default) covers portals automatically. For container scope, `useBrandScopeProps()` returns `{ "data-bk-scope", "data-bk-brand", "data-bk-mode", dir, lang }` to spread on portal containers. Docs include recipes for Radix/shadcn and MUI `container` props.
- **Tasks:** P2-07, P6-08.

### G-16 — "No wrapper element" vs container scope
- **Resolution:** `scope="root"` (default) renders **no** wrapper and writes attributes on `document.documentElement`. Container scope is opt-in: `<BrandScope as="div">` renders exactly one element carrying the attributes and scoped CSS.
- **Tasks:** P2-05, P2-06.

### G-17 — Server cache safety has no API
- **Resolution:** resolved brands are memoized in a `WeakMap<Registry, Map<BrandId, ResolvedBrand>>` — pure data keyed by registry identity + brand ID, never by request or hostname. Async loaders (DB/API) are the host's responsibility; docs show a safe pattern keyed by **tenant ID** using React `cache()` per request.
- **Tasks:** P1-17, P4-14, P6-07.

### G-18 — Serializability of metadata and client payload
- **Resolution:** the schema allows only JSON values. `toClientBrand(brand)` returns a structured-clone-safe copy and **drops `metadata` keys starting with `_`** (server-only convention). Development warning when the client payload exceeds 32 kB.
- **Tasks:** P1-23.

### G-19 — Package name availability
- **Finding (2026-11-26):** `@brandkit/core`, `@brandkit/react`, and unscoped `brandkit` return **404 on the npm registry** (nothing published under those names). Ownership of the `@brandkit` scope is only guaranteed once the npm org is created.
- **Resolution:** P0-02 = create npm org `brandkit` and reserve the GitHub repo now; trademark search before release (P7-04). Fallback scopes in Q-01.

### G-20 — Schedule risk (6 weeks, part-time)
- **Resolution:** buffer week W7; stretch items marked; `ui` capped at 3 components; CI set up in week 1 so quality work isn't left to the end.

### G-21 — (found in analysis) Prototype pollution in deep merge
- **Problem:** merging untrusted JSON containing `__proto__` / `constructor` / `prototype` keys can poison objects.
- **Resolution:** merge skips those keys and only merges plain objects (`Object.getPrototypeOf(x)` is `Object.prototype` or `null`); validation rejects those keys too.
- **Tasks:** P1-15, P1-25.

### G-22 — (found in analysis) Registry key vs brand `id` mismatch
- **Resolution:** `defineBrandRegistry` throws `BK_E_ID_MISMATCH` if `brands.acme.id !== "acme"`. Brand IDs must match `^[a-z0-9][a-z0-9-]{0,62}$` (safe in HTML attributes, URLs and CSS selectors).
- **Tasks:** P1-14.

---

## 7. Additions beyond the spec

| ID | Addition | Why it's useful | In 0.1.0? | Tasks |
|---|---|---|---|---|
| A-01 | **Direction & locale per brand:** `locale: { lang?; dir?: "ltr" \| "rtl" }` sets `lang`/`dir` on root or scope; sidebar uses `start/end`; shipped CSS uses logical properties | Real white-label products serve Arabic/Hebrew markets; strong differentiator | Yes | P1-09, P2-05, P3-13, P5-04, P6-09 |
| A-02 | **Derived `on-*` colors + contrast warnings:** if `onPrimary` etc. are not set, derive black/white by WCAG contrast; dev warning when contrast < 4.5:1 | Every tenant palette stays readable without manual work | Yes | P1-29, P1-30 |
| A-03 | **No-flash mode script** (`getModeScript()`) + `bk-mode` cookie persistence | Proper fix for G-03 | Yes | P1-21, P2-14, P4-06 |
| A-04 | **CSP nonce support** on generated `<style>`/`<script>` | Strict-CSP apps would otherwise block the no-flash script | Yes | P4-05 |
| A-05 | **`schemaVersion: 1`** field (optional, defaults to 1) | Allows migrating stored JSON configs later without guessing | Yes | P1-09 |
| A-06 | **JSON Schema export** `@brandkit/core/brand.schema.json`, generated from Zod | Autocomplete/validation for JSON brand files in editors; non-TS backends can validate too | Yes | P1-31 |
| A-07 | **Typed brand IDs & feature keys** via registry inference + optional module augmentation (`interface Register { registry: typeof registry }`) | `setBrand("typo")` and `features.paymnts` become compile errors | Yes | P1-13, P2-15 |
| A-08 | **Stable error codes** (`BK_E_*`) with a docs page per code | Searchable errors that stay stable across versions | Yes | P1-12, P6-14 |
| A-09 | **Frozen resolved brands** (deep-freeze in development) | Catches accidental mutation shared across requests (a tenant-leak class of bug) | Yes | P1-17 |
| A-10 | **Testing helper** `@brandkit/react/testing` → `renderWithBrand(ui, { brand, mode })` | Consumers can test their own branded components easily | Yes (small) | P2-16 |
| A-11 | **Tailwind v4 bridge** `@brandkit/themes/tailwind.css` (`@theme inline` mapping `--bk-*` → Tailwind tokens) | Most likely consumer stack; one import instead of manual mapping | Yes | P5-07 |
| A-12 | **Dev brand switcher** `<BrandKitDevtools />` (example-only first) | Fast manual QA; makes the README GIF easy | Example only | P5-05 |
| A-13 | **Head helpers:** favicon, `theme-color`, title template per brand (`getBrandMetadata`, `useBrandHead`) | Tab icon/title is the most visible white-label detail | Yes | P3-09, P4-08 |
| A-14 | **Repo security hygiene:** CodeQL, Renovate, Scorecard, npm provenance, SECURITY.md | Free; builds trust for a library that touches tenant isolation | Yes | P6-10, P6-11 |

Further ideas go to the backlog (end of §13).

---

## 8. Final configuration model (TypeScript)

This **replaces spec §4** as the target public model. Changes vs the spec are marked `// NEW` or `// CHANGED`.

```ts
export type BrandId = string;                                    // ^[a-z0-9][a-z0-9-]{0,62}$  (G-22)
export type ColorModePreference = "light" | "dark" | "system";   // CHANGED (G-03), was ColorMode
export type ResolvedColorMode = "light" | "dark";                // NEW

export interface BrandLink {                                     // NEW (G-01), shared
  label: string;
  href: string;                                                  // relative, https, http, mailto, tel only
  external?: boolean;
}

export interface BrandCompany {
  name: string;
  legalName?: string;
  description?: string;
  website?: string;
  supportEmail?: string;
}

export interface BrandLocale {                                   // NEW (A-01)
  lang?: string;                                                 // BCP-47, e.g. "ar-SA"
  dir?: "ltr" | "rtl";                                           // default "ltr"
}

export interface BrandAssets {
  logo?: string;
  logoDark?: string;
  logoCompact?: string;
  favicon?: string;
  [assetName: string]: string | undefined;                       // asset policy (G-05)
}

export interface BrandColors {
  primary?: string;    onPrimary?: string;                       // on* NEW (A-02) — derived if omitted
  secondary?: string;  onSecondary?: string;
  background?: string;
  foreground?: string;
  surface?: string;
  surfaceForeground?: string;
  border?: string;
  muted?: string;
  mutedForeground?: string;
  danger?: string;     onDanger?: string;
  success?: string;    onSuccess?: string;
  warning?: string;    onWarning?: string;
  [token: string]: string | undefined;                           // key ^[a-zA-Z][a-zA-Z0-9]*$
}

export interface BrandThemeMode {
  colors?: BrandColors;
  font?: {                                                       // CHANGED: "typography" → "font"
    family?: string;
    headingFamily?: string;
    monoFamily?: string;
    [token: string]: string | undefined;
  };
  radius?: Record<string, string>;
  space?: Record<string, string>;                                // CHANGED: "spacing" → "space"
  shadow?: Record<string, string>;                               // CHANGED: "shadows" → "shadow"
}

export interface BrandTheme {
  defaultMode?: ResolvedColorMode;                               // default "light"
  modes: {
    light: BrandThemeMode;
    dark?: BrandThemeMode;                                       // merged over light (G-02)
  };
}

export interface BrandNavigationItem {
  id: string;
  label: string;
  href?: string;
  icon?: string;                                                 // key into host-registered icon map
  children?: BrandNavigationItem[];
  /** Presentation visibility only. Never an authorization rule. */
  feature?: string;                                              // missing in features ⇒ hidden (G-08)
  visible?: boolean;
  external?: boolean;                                            // NEW
}

export interface BrandLayoutConfig {
  variant?: string;                                              // host maps variants to its components
  header?: { enabled?: boolean; showLogo?: boolean; sticky?: boolean };
  sidebar?: {
    enabled?: boolean;
    position?: "start" | "end";                                  // CHANGED from left/right (A-01, RTL-safe)
    collapsible?: boolean;
    defaultCollapsed?: boolean;                                  // NEW
  };
  footer?: { enabled?: boolean; text?: string; links?: BrandLink[] };   // NEW (G-01)
  navigation?: BrandNavigationItem[];
}

export interface BrandLoginConfig {
  logo?: string;
  title?: string;
  subtitle?: string;
  backgroundImage?: string;
  layout?: "centered" | "split" | "minimal";
  links?: BrandLink[];
}

export interface BrandHead {                                     // NEW (A-13)
  titleTemplate?: string;                                        // e.g. "%s · Acme"
  themeColor?: string;                                           // defaults to light primary
}

export interface BrandConfig {
  schemaVersion?: 1;                                             // NEW (A-05)
  id: BrandId;
  extends?: BrandId;
  company: BrandCompany;
  locale?: BrandLocale;                                          // NEW (A-01)
  assets?: BrandAssets;
  theme: BrandTheme;
  layout?: BrandLayoutConfig;
  login?: BrandLoginConfig;
  head?: BrandHead;                                              // NEW (A-13)
  /** UI capabilities only, not security permissions. */
  features?: Record<string, boolean>;
  /** JSON values only. Keys starting with "_" are server-only (stripped by toClientBrand). */
  metadata?: Record<string, string | number | boolean | null>;
}

/** Child brands may omit anything their parent provides. */            // NEW
export type BrandConfigInput = Omit<BrandConfig, "company" | "theme"> & {
  company?: Partial<BrandCompany>;
  theme?: Partial<Omit<BrandTheme, "modes">> & { modes?: Partial<BrandTheme["modes"]> };
};

export interface ResolvedBrand extends Readonly<Omit<BrandConfig, "extends">> {
  readonly id: BrandId;
  readonly lineage: readonly BrandId[];                          // NEW: e.g. ["acme", "acme-premium"]
}

export interface BrandRegistry<Ids extends string = string> {
  defaultBrand: Ids;
  brands: Record<Ids, BrandConfigInput>;
}

export interface BrandResolutionInput {
  hostname?: string;
  pathname?: string;
  headers?: Readonly<Record<string, string | undefined>>;
  cookies?: Readonly<Record<string, string | undefined>>;        // NEW
}

/** Return null for "unknown tenant"; handled by onUnknownTenant (G-12). */
export type BrandResolver = (
  input: BrandResolutionInput
) => BrandId | null | Promise<BrandId | null>;                   // CHANGED: may return null
```

**Inheritance rules (final):**

| # | Rule |
|---|---|
| 1 | Plain objects merge recursively |
| 2 | Arrays **replace** the parent array |
| 3 | Scalars replace parent values |
| 4 | `undefined` never erases a parent value; to switch something off, use an explicit value (`false`, `""`, `visible: false`) |
| 5 | Missing parent ⇒ `BK_E_PARENT_NOT_FOUND` |
| 6 | Cycle ⇒ `BK_E_CIRCULAR_INHERITANCE`, message shows the chain (`a → b → c → a`) |
| 7 | Child `id` wins; `extends` stripped; `lineage` added |
| 8 | Depth > 8 ⇒ `BK_E_INHERITANCE_TOO_DEEP` |
| 9 | `__proto__`, `constructor`, `prototype` keys ignored (G-21) |
| 10 | The **resolved** brand is validated as a complete `BrandConfig` (e.g. `company.name` and `theme.modes.light` must exist somewhere in the chain) |

---

## 9. Final public API per package

### 9.1 `@brandkit/core`

```ts
// "@brandkit/core"  (no Zod)
defineBrand<const T extends BrandConfigInput>(brand: T): T
defineBrandRegistry<const R extends BrandRegistry>(registry: R): R      // structural checks (G-09, G-22)
mergeBrandConfig(parent, child): BrandConfigInput
resolveBrand(registry, id): ResolvedBrand                                // memoized, frozen in dev
getDefaultBrand(registry): ResolvedBrand
createThemeTokens(brand, mode: ResolvedColorMode): Readonly<Record<`--bk-${string}`, string>>
createThemeCss(brand, opts?: { modes?: ResolvedColorMode | "all"; scope?: "root" | "container" }): string
getModeScript(opts?: { cookieName?: string; defaultMode?: ColorModePreference }): string   // A-03
isFeatureEnabled(brand, key): boolean
filterNavigation(items, features): BrandNavigationItem[]
supportsDarkMode(brand): boolean
toClientBrand(brand): ResolvedBrand                                      // G-18
getContrastRatio(a, b): number | null                                   // A-02
// errors (all have .code = "BK_E_*")
BrandKitError · BrandKitValidationError · BrandNotFoundError · CircularInheritanceError

// "@brandkit/core/validate"  (Zod)
brandConfigSchema · brandRegistrySchema
validateBrand(input, opts?): BrandConfigInput            // throws BrandKitValidationError
validateRegistry(input, opts?): BrandRegistry
safeValidateBrand(input, opts?): { success: true; data } | { success: false; issues: BrandKitIssue[] }

// "@brandkit/core/brand.schema.json"   (A-06)
```

### 9.2 `@brandkit/react`

```tsx
<BrandProvider
  registry?               // enables runtime switching; omit when using a server-resolved brand only
  brandId? | defaultBrandId?     // controlled | uncontrolled
  onBrandChange?
  initialBrand?           // from server (toClientBrand output)
  mode? | defaultMode?    // ColorModePreference, controlled | uncontrolled
  onModeChange?
  persistMode?            // writes bk-mode cookie (default true)
  scope?                  // "root" (default) | "none" (use <BrandScope>)
  nonce?                  // CSP (A-04)
/>

<BrandScope as="div" />  // container scope (G-16)

useBrand()           → { brand, brandId, setBrand, mode, resolvedMode, setMode, supportsDarkMode }
useBrandTheme()      → { tokens, mode, resolvedMode, setMode }
useBrandValue(path)  → typed value at path, e.g. useBrandValue("company.name")
useBrandAssets()     → BrandAssets
useBrandFeatures()   → { features, isEnabled(key) }
useFeature(key)      → boolean
useBrandNavigation() → filtered visible tree (G-08)
useBrandLayout()     → layout config with defaults applied
useBrandLogin()      → login config with fallbacks (logo → assets.logo, title → company.name)
useBrandScopeProps() → attributes for portal containers (G-15)
useBrandHead()       → title template + favicon + theme-color in SPAs (A-13)

// headless components
BrandLogo · BrandImage · BrandText · Feature
BrandLayout · BrandHeader · BrandSidebar · BrandFooter · BrandNavigation · BrandLogin

// "@brandkit/react/testing"  (A-10)
renderWithBrand(ui, { registry?, brand?, mode? })
```

### 9.3 `@brandkit/next`

```ts
// "@brandkit/next/server"   (imports "server-only")
createBrandResolver({
  registry,                        // or loadBrand: (tenantId) => Promise<unknown>  (validated)
  resolveTenant,                   // BrandResolver
  onUnknownTenant?: "notFound" | "default" | "throw",   // default "notFound" (G-12)
  trustProxy?: boolean,            // read x-forwarded-host only if true
}) → {
  fromHeaders(headers: Headers): Promise<ResolvedBrand>,    // App Router: await headers()
  fromRequest(req: Request): Promise<ResolvedBrand>,        // middleware / route handlers
  fromHostname(hostname: string): Promise<ResolvedBrand>,
}
hostnameMap(map: Record<string, BrandId>, opts?: { subdomainOf?: string }): BrandResolver
normalizeHostname(host): string      // lowercase, strip port & trailing dot, IDN → punycode
getBrandMetadata(brand, opts?): Metadata          // title template, icons, themeColor (A-13)
<BrandStyles brand nonce? />          // server component: both-mode CSS (G-03)
<BrandModeScript nonce? />            // no-flash script (A-03)

// "@brandkit/next/client"
export { BrandProvider } from "@brandkit/react"

// "@brandkit/next/pages"  (stretch)
withBrandProps(resolver, getServerSideProps?)
```

**App Router usage (target):**

```tsx
// app/layout.tsx
import { headers, cookies } from "next/headers";
import { brandResolver } from "@/brand/resolver";      // created once; holds NO request data
import { BrandStyles, BrandModeScript } from "@brandkit/next/server";
import { BrandProvider } from "@brandkit/next/client";
import { toClientBrand } from "@brandkit/core";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const brand = await brandResolver.fromHeaders(await headers());
  const saved = (await cookies()).get("bk-mode")?.value;
  const mode = saved === "dark" || saved === "light" ? saved : brand.theme.defaultMode ?? "light";

  return (
    <html lang={brand.locale?.lang ?? "en"} dir={brand.locale?.dir ?? "ltr"}
          data-bk-brand={brand.id} data-bk-mode={mode} suppressHydrationWarning>
      <head>
        <BrandModeScript />
        <BrandStyles brand={brand} />
      </head>
      <body>
        <BrandProvider initialBrand={toClientBrand(brand)}>{children}</BrandProvider>
      </body>
    </html>
  );
}
```

### 9.4 `@brandkit/ui` (capped at 3 components for 0.1.0)

`BrandButton` · `BrandCard` · `BrandLoginShell` — styled only with `--bk-*` variables and CSS logical properties.

### 9.5 `@brandkit/themes`

`corporateTheme` · `modernTheme` · `minimalTheme` (plain `BrandTheme` objects) · `@brandkit/themes/tailwind.css` (A-11).

---

## 10. Token & CSS contract

**Frozen at 0.1.0. Renaming a variable after release is a breaking change.**

| Config path | CSS variable |
|---|---|
| `theme.modes.*.colors.primary` | `--bk-color-primary` |
| `…colors.onPrimary` (or derived) | `--bk-color-on-primary` |
| `…colors.surfaceForeground` | `--bk-color-surface-foreground` |
| `…font.family` | `--bk-font-family` |
| `…font.headingFamily` | `--bk-font-heading-family` |
| `…radius.md` | `--bk-radius-md` |
| `…space.md` | `--bk-space-md` |
| `…shadow.card` | `--bk-shadow-card` |

Rules: camelCase → kebab-case; groups emitted in order `color, font, radius, space, shadow`; keys sorted alphabetically inside each group; identical input ⇒ byte-identical output.

**Selectors:**

```css
/* root scope */
:root[data-bk-brand="acme"] { color-scheme: light; /* …light tokens… */ }
:root[data-bk-brand="acme"][data-bk-mode="dark"] { color-scheme: dark; /* …light merged with dark… */ }

/* container scope */
[data-bk-scope][data-bk-brand="acme"] { /* … */ }
[data-bk-scope][data-bk-brand="acme"][data-bk-mode="dark"] { /* … */ }
```

Root-scope attributes set on `<html>`: `data-bk-brand`, `data-bk-mode`, `dir`, `lang`.

---

## 11. Validation & security policy

| Input | Rule |
|---|---|
| Brand ID | `^[a-z0-9][a-z0-9-]{0,62}$`, must equal its registry key |
| Token keys | `^[a-zA-Z][a-zA-Z0-9]*$` |
| Token values | ≤ 128 chars; no `; { } < > \ "`, newline, `url(`, `expression(`, `/*` |
| Colors | G-04 list |
| Asset URLs | G-05 policy |
| `href` (nav, links) | relative, `https:`, `http:`, `mailto:`, `tel:` only — never `javascript:` |
| Metadata | JSON primitives only; `_`-prefixed keys are server-only |
| Hostnames | normalized; `x-forwarded-host` read only with `trustProxy: true` |
| Inheritance | depth ≤ 8, no cycles, pollution-safe merge |
| Client payload | only through `toClientBrand`; dev warning above 32 kB |

Error format (spec §11 format + error code):

```text
BrandKit validation error [BK_E_INVALID_COLOR]
brands.acme.theme.modes.light.colors.primary
Expected a valid color value. Received: "blue;}body{display:none"
```

**Security rules, repeated on purpose:** UI flags are never authorization · no secrets in brand config · no module-level tenant state · the host app maps domains to known tenants.

---

# PART C — Execute and track

## 12. Timeline

Start **Mon 2026-11-30** · Release **Sun 2027-01-17** · Assumed capacity **12–15 h/week**.

| Week | Dates | Phase | Acceptance | Status |
|---|---|---|---|---|
| W0 | Nov 26 – Nov 29, 2026 | **P0 Kickoff** | Repo + npm org created, plan accepted | 🟦 |
| W1 | Nov 30 – Dec 6, 2026 | **P1 Core engine** | Brands defined, validated, inherited, resolved → deterministic CSS | 🟦 |
| W2 | Dec 7 – Dec 13, 2026 | **P2 React runtime** | Live brand + mode switching, no flash, StrictMode-safe | ⬜ |
| W3 | Dec 14 – Dec 20, 2026 | **P3 UI configuration** | One app shows different nav/layout/login/direction per tenant | ⬜ |
| W4 | Dec 21 – Dec 27, 2026 | **P4 Next.js** | Concurrent tenant requests render correctly; 0 leaks, 0 hydration warnings | ⬜ |
| W5 | Dec 28, 2026 – Jan 3, 2027 | **P5 Quality + flagship** | Examples build from packed tarballs; flagship demo done | ⬜ |
| W6 | Jan 4 – Jan 10, 2027 | **P6 Docs & release prep** | Unfamiliar dev white-labels the example from docs alone | ⬜ |
| W6–W7 (actual) | Nov 29 – Dec 1, 2026 | P1–P6 ran far ahead of plan | M1–M5 met early; docs site live | ✅ |
| P8 | Dec 2, 2026 – Jan 31, 2027 | **P8 Platform** (≈ 77 h) | M8a ≈ Dec 20 · M8b ≈ Jan 10 · M8 ≈ Jan 31 | ⬜ |
| P6 rest | Feb 1 – Feb 21, 2027 | **P6 Docs (resumed)** | Docs for brand **and** platform; fresh-eyes test | ⏸️ |
| W7 | Feb 22 – Feb 28, 2027 (was Jan 11 – Jan 17) | **P7 Buffer + publish** | 🚀 `0.1.0` on npm | ⬜ |

> ⚠️ W4–W5 cover the year-end holidays. If capacity drops, shift W4 onward by one week (release → 2027-01-24) and log it in §19.

```text
Nov 30       Dec 7        Dec 14       Dec 21       Dec 28        Jan 4        Jan 11       Jan 17
|── P1 core ─|── P2 react ─|── P3 UI ────|── P4 next ──|─ P5 QA+demo ─|── P6 docs ──|─ P7 buffer ─| 🚀
      M1 ◆         M2 ◆          M3 ◆          M4 ◆           M5 ◆           M6 ◆          M7 ◆
```

---

## 13. Phase plan & task tracker

*Est* = hours. *Dep* = prerequisite task IDs or milestones.

### Phase 0 — Kickoff & setup (W0: Nov 26 – Nov 29, 2026)

| ID | Task | Est | Dep | Status | Notes |
|---|---|---|---|---|---|
| P0-01 | Read spec + this plan v2; confirm Part B | 1h | — | ⬜ | |
| P0-02 | Create npm org `brandkit`; reserve GitHub repo `brandkit` | 0.5h | — | ✅ | npm 404 check done 2026-11-26 (G-19); org + repo created by owner 2026-11-28 |
| P0-03 | Create GitHub repo (public, MIT, `.gitignore`, README stub, branch protection on `main`) | 0.5h | P0-02 | ✅ | Public repo https://github.com/AbdulsalamBirawi00/brandkit; bootstrap commit `1ca7bf1` pushed to `main` 2026-11-29; `main` protected (D-27) |
| P0-04 | Add spec + this plan to `docs/planning/` | 0.25h | P0-03 | 🟦 | Plan in `docs/planning/PROJECT_PLAN.md` (commit `1ca7bf1`); spec file still to add |
| P0-05 | Pin Node (current LTS) in `.nvmrc`, pnpm via `packageManager` | 0.25h | P0-03 | ✅ | `.nvmrc` = 26, `pnpm@11.25.0` (D-25, D-26); in bootstrap commit `1ca7bf1` |
| P0-06 | GitHub Project board mirroring task IDs | 0.5h | P0-03 | ⬜ | Optional |

**Exit:** repo exists, npm org owned, toolchain pinned.

### Phase 1 — Core engine `@brandkit/core` (W1: Nov 30 – Dec 6, 2026)

**Acceptance:** multiple brands can be defined, validated, inherited, resolved, and converted to deterministic CSS variables.

#### 1A. Monorepo scaffold

| ID | Task | Est | Dep | Status | Notes |
|---|---|---|---|---|---|
| P1-01 | pnpm workspace + root scripts | 0.5h | P0-05 | ✅ | Bootstrap commit `1ca7bf1`; CI green since PR #2. `packages/*` + `examples/*`; root `build/test/lint/typecheck/clean` run `pnpm -r --if-present` until P1-03 swaps in Turborepo |
| P1-02 | `tsconfig.base.json` (strict, `bundler`, `verbatimModuleSyntax`, `noUncheckedIndexedAccess`) | 0.5h | P1-01 | ✅ | Merged in PR #2 (`2387474`), CI green on Node 24 + 26. TypeScript 6.0.3 (D-28); `lib` ES2022 only, no DOM; `allowImportingTsExtensions` for config imports |
| P1-03 | `turbo.json` (build, test, lint, typecheck) | 0.5h | P1-01 | ✅ | Merged in PR #2 (`2387474`), CI green on Node 24 + 26. Root `build/test/lint/typecheck/clean` now run through Turborepo; `pnpm check` runs everything |
| P1-04 | ESLint (incl. restricted imports for core) + Prettier + EditorConfig | 0.75h | P1-01 | ✅ | Merged in PR #2 (`2387474`), CI green on Node 24 + 26. Flat config: `strict` + `stylistic`, `consistent-type-imports`, `no-explicit-any`; core blocks react/react-dom/next and the adapter packages (probe-tested). Prettier ignores `docs/planning` |
| P1-05 | Vitest workspace + coverage thresholds | 0.5h | P1-01 | ✅ | Merged in PR #2 (`2387474`), CI green on Node 24 + 26. Root `vitest.config.ts` (projects) + `vitest.shared.ts`; core threshold 90% lines/statements/functions/branches |
| P1-06 | tsup template (ESM, d.ts, `exports` map, `sideEffects: false`) | 1h | P1-02 | ✅ | Merged in PR #2 (`2387474`), CI green on Node 24 + 26. `tsup.shared.ts` → `definePackageBuild(entry)`: ESM, d.ts, sourcemaps, tree-shaking |
| P1-07 | CI: install → typecheck → lint → test → build | 1h | P1-03 | ✅ | Merged in PR #2 (`2387474`), CI green on Node 24 + 26. `.github/workflows/ci.yml`: Node 26 + 24 matrix; install (frozen) → format → typecheck → lint → test → build. `check (node 24)` + `check (node 26)` are required on `main` (D-30) |
| P1-08 | `packages/core` with entries `.` and `./validate` | 0.5h | P1-06 | ✅ | Merged in PR #2 (`2387474`), CI green on Node 24 + 26. `@brandkit/core` 0.0.0 with `.` and `./validate` entries, `sideEffects: false`; placeholder `BRAND_SCHEMA_VERSION` + smoke test |

#### 1B. Types, schema, validation

| ID | Task | Est | Dep | Status | Notes |
|---|---|---|---|---|---|
| P1-09 | Implement §8 types (footer, locale, head, schemaVersion, on-colors, start/end, lineage) | 1.5h | P1-08 | ✅ | G-01, A-01, A-05. Merged in PR #4 (`2c758e6`): `src/types.ts` (exported as types from `.`), JSDoc on every type; `types.test.ts` compile-time contract tests (11) |
| P1-10 | Zod 4 schemas mirroring types + type-equality test | 2h | P1-09 | ✅ | Merged in PR #5 (`020b28d`): `src/schema/brand.ts` (structure only; value rules in P1-11), strict objects (D-32); exported from `./validate`; schema ↔ type equality checked both ways; 13 tests. Zod `^4.6.7` is core's only dependency and appears only in `dist/validate.js` |
| P1-11 | Validators: color (G-04), asset (G-05), href, token key/value safety (G-06), brand ID (G-22) | 2h | P1-10 | ✅ | Merged in PR #6 (`f3ea9c6`): `src/policy.ts` (Zod-free, reusable by `createThemeCss`), layered onto the schemas via `createBrandSchemas(options)`; `validateBrand`/`validateRegistry` + `safe*` variants; reserved keys reported anywhere (D-33, D-34) |
| P1-12 | Error classes + `BK_E_*` codes + path formatter | 1h | P1-10 | ✅ | A-08. Merged in PR #6 (`f3ea9c6`): `src/errors.ts`, 16 codes (D-35), `formatPath`/`formatIssue` in the §11 format |

#### 1C. Registry, merge, resolve

| ID | Task | Est | Dep | Status | Notes |
|---|---|---|---|---|---|
| P1-13 | `defineBrand()` with `const` generics; registry ID/feature type inference | 1h | P1-09 | ✅ | A-07. Merged in PR #7 (`b096480`): `defineBrand` (const generic); `defineBrandRegistry` rejects a `defaultBrand` that is not a key and a key ≠ `id` at compile time; `BrandIdOf` / `FeatureKeyOf` types (D-38) |
| P1-14 | `defineBrandRegistry()` checks: key===id, default exists, parents, cycles, depth | 1.5h | P1-13 | ✅ | G-09, G-22. Merged in PR #7 (`b096480`): `src/registry.ts`: key pattern, key===id, default exists, parents, loops (chain in message), depth ≤ 8 hops (D-36); `getLineage` exported |
| P1-15 | `mergeBrandConfig()` — rules 1–4 and 9 (pollution-safe) | 2h | P1-09 | ✅ | G-21. Merged in PR #5 (`020b28d`): `src/merge.ts`; output shares no objects/arrays with inputs; own keys only |
| P1-16 | `resolveBrand()` — chain walk, lineage, full post-merge validation, errors | 1.5h | P1-14, P1-15 | ✅ | G-12. Merged in PR #7 (`b096480`): `src/resolve.ts`: chain walk, merge root→child, `extends` stripped, `lineage` added, rule 10 check (company.name, theme.modes.light; D-37); `getDefaultBrand` |
| P1-17 | WeakMap memoization + dev deep-freeze | 0.5h | P1-16 | ✅ | G-17, A-09. Merged in PR #7 (`b096480`): WeakMap per registry object → Map per ID; deep-frozen always (D-37); failures not cached |

#### 1D. Tokens, CSS, helpers

| ID | Task | Est | Dep | Status | Notes |
|---|---|---|---|---|---|
| P1-18 | Write frozen token contract `docs/tokens.md` (§10) | 0.5h | — | ✅ | G-07. Merged in PR #4 (`2c758e6`): naming, standard color table, modes, both scopes, worked example (D-31) |
| P1-19 | `createThemeTokens()` — dark over light, sorted output | 1.5h | P1-16, P1-18 | ✅ | G-02. Merged in PR #8 (`de31b8a`): `src/tokens.ts`: `createThemeTokens` (groups ordered, keys sorted, dark over light, frozen, memoized per brand object), `supportsDarkMode`, `getThemeMode`, `toKebabCase` |
| P1-20 | `createThemeCss()` — root/container selectors, `color-scheme`, unsafe-value guard | 1.5h | P1-19 | ✅ | G-06. Merged in PR #8 (`de31b8a`): `src/css.ts`: `createThemeCss` root/container selectors, `color-scheme`, brand ID + every key/value re-checked (throws, never escapes); output matches the `docs/tokens.md` example byte for byte (D-39) |
| P1-21 | `modes: "all"` output + `getModeScript()` | 1h | P1-20 | ✅ | G-03, A-03. Merged in PR #8 (`de31b8a`): `modes: "all"` default; `getModeScript` + `MODE_COOKIE`; script tested against a fake DOM (D-40) |
| P1-22 | `isFeatureEnabled`, `filterNavigation` (G-08 rules) | 1h | P1-16 | ✅ | Merged in PR #9 (`4f7622d`): `src/features.ts`: `isFeatureEnabled` (own keys, explicit `true` only), `filterNavigation` (all G-08 rules, returns new objects) (D-42) |
| P1-23 | `toClientBrand()` (strip `_` metadata, size warning) | 0.5h | P1-16 | ✅ | G-18. Merged in PR #9 (`4f7622d`): `src/client.ts`: copy, `_` metadata stripped, frozen, structured-clone/JSON safe; dev warning once per brand over 32 kB (UTF-8) (D-43) |
| P1-29 | Color parser (hex/rgb/hsl/oklch) + `getContrastRatio` + derived `on-*` tokens | 2h | P1-19 | ✅ | A-02. Merged in PR #8 (`de31b8a`): `src/color.ts`: hex/rgb/hsl/oklch → sRGB, `getContrastRatio` (null if unparseable or translucent), `deriveOnColor` (D-41) |
| P1-30 | Dev contrast warnings (fg/bg and on-color/color < 4.5:1) | 0.5h | P1-29 | ✅ | A-02. Merged in PR #9 (`4f7622d`): `src/contrast.ts`: `getContrastWarnings` (8 text/background pairs, < 4.5:1), dev warning once per brand+mode from `createThemeTokens`; caught a real fixture issue (D-44) |
| P1-31 | JSON Schema generation script → exported `brand.schema.json` | 1h | P1-10 | ✅ | A-06. Merged in PR #9 (`4f7622d`): `createBrandJsonSchema` / `createRegistryJsonSchema` in `/validate`; build writes `dist/brand.schema.json` + `dist/registry.schema.json`, exported as `@brandkit/core/brand.schema.json` / `registry.schema.json` (D-45) |

#### 1E. Tests & fixtures

| ID | Task | Est | Dep | Status | Notes |
|---|---|---|---|---|---|
| P1-24 | Tests: define, registry default, unknown ID, ID mismatch, missing parent, cycles (self, 2, 3), depth | 1.5h | P1-16 | ✅ | Merged in PR #7 (`b096480`): `registry.test.ts` + `resolve.test.ts` (31 tests): all structural errors, loops of 1/2/3, depth 8 vs 9, memo identity, freezing, isolation |
| P1-25 | Tests: merge rules incl. `__proto__` payload | 1h | P1-15 | ✅ | G-21. Merged in PR #5 (`020b28d`): 15 tests (rules 1–4, isolation, `__proto__`/`constructor`/`prototype` from either side); merge.ts 100% covered |
| P1-26 | Tests: token/CSS snapshot, determinism, injection rejection, on-color derivation | 1.5h | P1-20, P1-29 | ✅ | Merged in PR #8 (`de31b8a`): `color/tokens/css.test.ts`: doc example, determinism, snapshots of all 4 fixtures, injection rejection, on-colors, mode script; 323 tests total |
| P1-27 | Tests: invalid external JSON → path + code; asset/href policy | 1h | P1-12 | ✅ | Merged in PR #6 (`f3ea9c6`): policy, error and end-to-end validation tests (incl. the exact §11 example); 214 tests total, 100% lines / 97.5% branches |
| P1-28 | Fixtures: `acme`, `acme-premium` (extends acme), `nova`, `orbit` (Arabic, RTL) | 1h | P1-14 | ✅ | Reused by all examples. Merged in PR #7 (`b096480`): `src/fixtures/` (internal, not exported yet): acme, acme-premium, nova (no dark, no sidebar), orbit (ar-SA, RTL, sidebar end); pass `validateRegistry` |

**M1 (Dec 6):** core tests ≥ 90% coverage; build emits ESM + d.ts + JSON Schema.

### Phase 2 — React runtime `@brandkit/react` (W2: Dec 7 – Dec 13, 2026)

**Acceptance:** a React app switches brands and themes without reload and without flash.

| ID | Task | Est | Dep | Status | Notes |
|---|---|---|---|---|---|
| P2-01 | `packages/react` (peer React `^18.2 \|\| ^19`), `"use client"` banner | 0.5h | M1 | ✅ | Merged in PR #10 (`5e45424`): `packages/react`, peer `react ^18.2.0 \|\| ^19.0.0`, depends on `@brandkit/core`; every chunk starts with `"use client"` (D-50). jsdom tests; `react-hooks` lint rules |
| P2-02 | Split contexts (brand / mode) + `BrandProvider` props (§9.2) | 2h | P2-01 | ✅ | Merged in PR #10 (`5e45424`): `BrandContext` + `ModeContext`; `BrandProvider` with registry, brandId/defaultBrandId/onBrandChange, initialBrand, mode/defaultMode/onModeChange, scope, nonce (D-47). `persistMode` left for P2-14 |
| P2-03 | `setBrand` with registry check (dev throw / prod log + no-op) | 1h | P2-02 | ✅ | G-12. Merged in PR #10 (`5e45424`): unknown ID → `BrandNotFoundError` thrown in development, `console.error` + no-op in production; same for an invalid `setMode` value |
| P2-04 | Mode: preference vs resolved, `matchMedia` listener, initial value read from DOM | 1.5h | P2-02 | ✅ | G-03. Merged in PR #10 (`5e45424`): `useSystemMode` over `matchMedia` (listens only while preference is `system`); hydration reads `data-bk-mode` from `<html>` (D-48) |
| P2-05 | Root scope: inject `<style data-bk>` once; set `data-bk-*`, `dir`, `lang` on `<html>` | 1.5h | P2-02 | ✅ | G-16, A-01. Merged in PR #10 (`5e45424`): one `style[data-bk]` (server one adopted and restored), text updated on brand switch only; `data-bk-brand`, `data-bk-mode`, `dir` (default `ltr`), `lang` on `<html>`, restored on unmount (D-49) |
| P2-06 | `<BrandScope>` container scope | 1h | P2-05 | ✅ | G-16. Merged in PR #11 (`2416a15`): `src/scope.tsx`: `<BrandScope as>` renders one element with `data-bk-scope`, brand, mode, `dir`, `lang`; container CSS in one `<style data-bk-scope-css>` per brand, shared and removed with the last user; nested providers work (D-51) |
| P2-07 | `useBrandScopeProps()` for portals | 0.5h | P2-05 | ✅ | G-15. Merged in PR #11 (`2416a15`): `useBrandScopeProps()` returns the same attributes, memoized, and keeps the brand's container CSS in `<head>` |
| P2-08 | Hooks: `useBrand`, `useBrandTheme`, `useBrandValue`, `useBrandAssets`, `useBrandFeatures`, `useFeature`, `useBrandNavigation` | 2h | P2-02 | ✅ | Merged in PR #10 (`5e45424`): all seven hooks; `useBrandValue` takes typed dot paths (`BrandPath`, `BrandPathValue`), own properties only; missing provider → `BK_E_MISSING_PROVIDER` |
| P2-09 | Memoization / rerender minimization | 1h | P2-08 | ✅ | Merged in PR #10 (`5e45424`): split contexts, memoized values, callbacks held in refs so a parent rerender keeps the context value; brand-only hooks skip mode changes (tested) |
| P2-10 | Tests: init, controlled/uncontrolled, switching, mode, missing-provider error | 2h | P2-08 | ✅ | Merged in PR #10 (`5e45424`): `BrandProvider.test.tsx` + `hooks.test.tsx`: init, controlled/uncontrolled brand and mode, switching, system mode, hydration, missing provider |
| P2-11 | Tests: StrictMode (no duplicate style, correct cleanup) | 1h | P2-05 | ✅ | Merged in PR #10 (`5e45424`): StrictMode keeps one style, switches brand, and leaves `<html>` and `<head>` clean on unmount |
| P2-12 | Tests: rerender counts per hook | 1h | P2-09 | ✅ | Merged in PR #11 (`2416a15`): `rerenders.test.tsx`: all 8 hooks counted; parent rerender → 0, mode change → only `useBrand`/`useBrandTheme`/`useBrandScopeProps` once, brand switch → each once, same value again → 0 |
| P2-13 | `examples/react-vite`: 4 brands, switcher, mode toggle, custom CSS | 2h | P2-08 | ✅ | Merged in PR #12 (`0b39ad7`): `examples/react-vite` (Vite 8, React 19): brand switcher kept in `?brand=`, light/dark/system toggle, token-only CSS with logical properties, navigation and feature flags, all four brands side by side in `<BrandScope>`; checked live in the browser (D-55) |
| P2-14 | `persistMode` cookie + no-flash script in Vite `index.html` | 1h | P2-04, P1-21 | ✅ | A-03. Merged in PR #11 (`2416a15`): `persistMode` (default `true`): reads `bk-mode` on load (wins over `defaultMode`), writes it on uncontrolled `setMode` (D-52). Merged in PR #12 (`0b39ad7`): no-flash script in the Vite example's `index.html` (brand, `dir`, `lang`, mode) (D-55) |
| P2-15 | `Register` module augmentation for typed IDs/features in hooks | 1h | P2-08 | ✅ | A-07. Merged in PR #11 (`2416a15`): `Register` interface + `RegisteredBrandId` / `RegisteredFeatureKey` used by `setBrand`, `brandId`, provider props, `useFeature`, `isEnabled`; checked by `type-tests/` in its own `tsc` program (D-53) |
| P2-16 | `@brandkit/react/testing` → `renderWithBrand` | 0.5h | P2-08 | ✅ | A-10. Merged in PR #11 (`2416a15`): `@brandkit/react/testing` → `renderWithBrand(ui, { registry, brand, mode, providerProps })`; light mode and no cookies by default; `@testing-library/react` is an optional peer (D-54) |

**M2 (Dec 13):** Vite example switches 4 brands and light/dark/system live; no flash on reload.

### Phase 3 — Full UI configuration (W3: Dec 14 – Dec 20, 2026)

**Acceptance:** one React app presents different navigation, branding, layout, login and text direction per tenant.

| ID | Task | Est | Dep | Status | Notes |
|---|---|---|---|---|---|
| P3-01 | `BrandLogo` (default/dark/compact, auto-dark, alt = company name) | 1h | M2 | ✅ | Merged in PR #13 (`6943492`): `<BrandLogo variant>`: `auto` uses `logoDark` in dark mode; `dark`/`compact` forced; missing variant → `logo`; no logo → `fallback`; `alt` defaults to the company name (D-57) |
| P3-02 | `BrandImage` (named asset, fallback) | 0.5h | M2 | ✅ | Merged in PR #13 (`6943492`): `<BrandImage name alt>`: own `assets` keys only, `alt` required, `fallback` when missing |
| P3-03 | `BrandText` (typed path, `as` prop) | 0.5h | M2 | ✅ | Merged in PR #13 (`6943492`): `<BrandText path as fallback>`: typed `BrandPath`, renders strings and numbers only |
| P3-04 | `useBrandLayout` + headless `BrandLayout/Header/Sidebar/Footer` (slots, no forced styles) | 3h | M2 | ✅ | G-01. Merged in PR #14 (`f7b5a9d`): core `getBrandLayout` (defaults, D-59) + `useBrandLayout`; headless `BrandLayout` (header/sidebar/footer slots, fixed landmark order, `data-bk-layout`, `data-bk-sidebar`), `BrandHeader`, `BrandSidebar`, `BrandFooter` (default text + links), all usable on their own; no styles (D-60) |
| P3-05 | `BrandNavigation` headless tree (`renderItem`, `renderLink`, `aria-current`) | 2h | P1-22 | ✅ | G-08. Merged in PR #13 (`6943492`): `<BrandNavigation>`: `nav > ul > li`, `aria-current="page"`, `data-bk-active` on the active trail, labels without `href` as text, safe external links, `renderLink(props, item)`, `renderItem(item, state)`, `currentPath` / `isActive`; used in the Vite example (D-58) |
| P3-06 | Icon map registration (`icons={{ home: HomeIcon }}`) | 1h | P3-05 | ✅ | Merged in PR #13 (`6943492`): `icons` prop maps `icon` keys to components rendered with `aria-hidden`; unknown keys render none |
| P3-07 | `<Feature name>` component | 0.5h | P2-08 | ✅ | Merged in PR #13 (`6943492`): `<Feature name fallback>`; typed by `Register`; presentation only |
| P3-08 | `useBrandLogin` + headless `BrandLogin` (centered/split/minimal; host form as child) | 2h | M2 | ✅ | Merged in PR #14 (`f7b5a9d`): core `getBrandLogin` + `useBrandLogin` (logo → `assets.logo`, title → company name, layout → `centered`); `BrandLogin` with centered/split/minimal and the host form as children (D-62) |
| P3-09 | `useBrandHead` (title template, favicon, theme-color) | 0.5h | M2 | ✅ | A-13. Merged in PR #13 (`6943492`): core `formatBrandTitle` / `getBrandHead` + `useBrandHead(title)`: title template, favicon, `theme-color` (light primary by default), restored on unmount; used in the Vite example (D-56) |
| P3-10 | A11y: landmarks, keyboard-collapsible sidebar, focus management | 1h | P3-04 | ✅ | Merged in PR #14 (`f7b5a9d`): landmarks (`header`, labelled `aside`, `main` with `tabIndex=-1`, `footer`), optional skip link, `BrandSidebarToggle` with `aria-expanded`/`aria-controls`, collapsed sidebar `hidden`, focus moved to the toggle when it was inside the sidebar (D-61) |
| P3-11 | Component tests incl. nav hide rules and login fallbacks | 2h | P3-05, P3-08 | ✅ | Merged in PR #14 (`f7b5a9d`): `layout.test.tsx` (landmarks, end sidebar, disabled parts, collapse, focus, rail mode) + `login.test.tsx` (all three layouts, fallbacks) + core `presentation.test.ts`; nav hide rules covered in `navigation.test.tsx` |
| P3-12 | Playground: per-brand layout differences (sidebar start/end, header on/off, footer) | 2h | P3-04 | ✅ | Merged in PR #15 (`f828c8a`): Vite example uses `BrandLayout` per brand (acme: start sidebar + sticky header + footer; acme-premium: dark by default, gold accent; nova: top nav, no sidebar or footer, light only; orbit: end sidebar, RTL), `?page=login` shows `BrandLogin` (acme split with image, nova centered, orbit minimal), per-brand logos/favicons/login image in `public/brands/`, tenant facts panel; provider now follows the brand's `theme.defaultMode` (D-63, D-64) |
| P3-13 | RTL check: `orbit` flips sidebar/nav via `start/end` + logical CSS | 1h | P3-12 | ✅ | A-01. Merged in PR #15 (`f828c8a`): checked in the browser at 1280×800: orbit has `dir=rtl`, sidebar on the left of main, logo and toggle on the right, nav aligned to start; DOM order unchanged (skip link, header, aside, main, footer); example CSS uses logical properties only (scan: no physical left/right); login page RTL; no console errors (D-65) |

**M3 (Dec 20):** playground shows 4 visibly different tenants, including a correct RTL tenant.

### Phase 4 — Next.js integration `@brandkit/next` (W4: Dec 21 – Dec 27, 2026)

**Acceptance:** concurrent simulated tenant requests render the correct brand, with no leaks and no hydration warnings.

| ID | Task | Est | Dep | Status | Notes |
|---|---|---|---|---|---|
| P4-01 | `packages/next` with `./server` (`server-only`), `./client`, `./pages` entries | 0.5h | M2 | ✅ | Merged in PR #16 (`73e36b8`): `packages/next` with `./server` (imports `server-only`) and `./client` (re-exports `BrandProvider`, `BrandScope`); peers `next` ^15 \|\| ^16, `react` ^19; `./pages` entry comes with P4-10 (D-66) |
| P4-02 | `createBrandResolver` (registry or async `loadBrand` + validation, `onUnknownTenant`) | 2h | P4-01 | ✅ | G-10, G-12. Merged in PR #16 (`73e36b8`): `createBrandResolver({ registry?, loadBrand?, resolveTenant, onUnknownTenant, trustProxy, trustBrandHeader })` → `fromHeaders` / `fromRequest` / `fromHostname` / `forwardHeaders`; tenant IDs checked with `isValidBrandId` (now exported from core) and own registry keys only; `loadBrand` results validated, `id` must equal the tenant ID, registry brands usable as parents (D-67) |
| P4-03 | `normalizeHostname` + `hostnameMap` (incl. `subdomainOf`) | 1h | P4-02 | ✅ | Merged in PR #16 (`73e36b8`): `normalizeHostname` (lowercase, port and trailing dot removed, IDN → punycode via `URL`; userinfo, paths, lists and `%` escapes → `""`) and `hostnameMap(map, { subdomainOf })` with explicit keys only, one label under the parent (D-68) |
| P4-04 | `trustProxy` policy for forwarded headers | 0.5h | P4-03 | ✅ | Merged in PR #16 (`73e36b8`): `trustProxy` (default false): `x-forwarded-host` (first entry) is read only when enabled, otherwise `host`; `readHostname` exported |
| P4-05 | `<BrandStyles>` + `<BrandModeScript>` server components with `nonce` | 1.5h | P4-02 | ✅ | G-03, A-04. Merged in PR #16 (`73e36b8`): `<BrandStyles brand nonce>` renders `style[data-bk]` that `BrandProvider` adopts; `<BrandModeScript nonce cookieName defaultMode>`; no hooks, tested with `renderToStaticMarkup` |
| P4-06 | App Router layout pattern (§9.3) + cookie-based initial mode | 1.5h | P4-05 | ✅ | A-03. Merged in PR #17 (`fedc5d3`): `getInitialMode(brand, cookie)` (cookie → brand `defaultMode` → `system`; light for brands without dark) and `getBrandHtmlProps(brand, mode)` (`lang`, `dir`, `data-bk-*`, `suppressHydrationWarning`); layout pattern in `packages/next/README.md`: `BrandModeScript defaultMode={brand.theme.defaultMode}`, provider `defaultMode={mode.preference}` so SSR and hydration agree (D-72) |
| P4-07 | Middleware recipe (resolve once, set internal header, strip spoofed incoming copy) | 1h | P4-02 | ✅ | Merged in PR #16 (`73e36b8`): `forwardHeaders(request)` always strips an incoming `x-brandkit-brand` and sets the resolved tenant ID; `fromHeaders` trusts it only with `trustBrandHeader`; `fromRequest` never does; recipe for `proxy.ts` / `middleware.ts` in `packages/next/README.md` (D-69); follow-up merged in PR #17 (`fedc5d3`): `createBrandProxy(resolver, { onUnknownTenant })` answers unknown hosts with an unbranded 404 (Next forbids `notFound()` in a root layout) and forwards known tenants; `forwardHeaders` now sets the header only for registry tenants (any valid ID with `loadBrand`) (D-71) |
| P4-08 | `getBrandMetadata` (title template, icons, themeColor) | 1h | P4-02 | ✅ | A-13. Merged in PR #16 (`73e36b8`): `getBrandMetadata(brand, { title })` (title + `titleTemplate` as Next's `title.template`, application name, description, favicon) and `getBrandViewport(brand)` for `themeColor`, which Next reads from the viewport export (D-70) |
| P4-09 | `examples/next-app-router` (`acme.localhost`, `nova.localhost`, `orbit.localhost`) | 2h | P4-06 | ✅ | Merged in PR #17 (`fedc5d3`): `examples/next-app-router` (Next 16.4.6, port 3140): `acme`, `premium`, `nova`, `orbit` `.localhost` (+ plain `localhost` → acme), `createBrandProxy` + `trustBrandHeader`, React `cache()` per request, server-built shell from `getBrandLayout`, `next/link` navigation with `aria-current`, catch-all placeholder pages, login page. Checked in the browser: correct brand/dir/lang/mode in server HTML, dark cookie rendered dark on the server, spoofed header ignored, unknown host → 404 with no brand, 0 console errors or hydration warnings |
| P4-10 | **(stretch)** `withBrandProps` for Pages Router | 2h | P4-02 | ⬜ | G-14 |
| P4-11 | Test: 200+ interleaved mixed-tenant requests → 0 mismatches | 1.5h | P4-02 | ✅ | Critical. Merged in PR #16 (`73e36b8`): `concurrency.test.ts`: 400 interleaved requests over four tenants with random async delays, via registry and via async loader, through `fromRequest` and `fromHeaders` → 0 mismatches |
| P4-12 | **(stretch)** `examples/next-pages-router` | 1.5h | P4-10 | ⬜ | |
| P4-13 | Test/lint: no module-level mutable state in `next` | 0.5h | P4-11 | ✅ | Merged in PR #16 (`73e36b8`): `state.test.ts` scans every `next` source file for top-level `let`/`var` and module-level `Map`/`Set`/array/object constants |
| P4-14 | Test: each `onUnknownTenant` option; async loader cache keyed by tenant | 1h | P4-02 | ✅ | G-17. Merged in PR #16 (`73e36b8`): tests for `notFound` (Next 404 digest), `default` and `throw`; invalid and inherited-key tenant IDs; loader called on every resolution with the tenant ID, never mixing tenants |
| P4-15 | Playwright: SSR HTML has correct vars/dir/lang; 0 hydration warnings; no flash with dark cookie | 2h | P4-09 | ✅ | Merged in PR #18 (`f339a0d`): `examples/next-app-router/e2e` (Playwright 1.65.1, Chromium, `next dev` on port 3141): server HTML read with JS off for all four tenants (brand, mode, `dir`, `lang`, title, one brand-only stylesheet, tokens and `theme-color`), no other tenant's name in the HTML, dark cookie rendered dark on the server (body color checked), light cookie and no-dark brand, unknown host → unbranded 404, spoofed header ignored; 12 page loads plus dark-cookie, `system` (OS dark) and mode-switch tests with 0 console errors or hydration warnings; 25 tests; new CI job `e2e (playwright)` (D-74, D-75); follow-up done locally 2026-12-01: client-hint test, 26 tests (D-76) |
| P4-16 | Doc: deployment & proxy hostname guide (Vercel, Nginx, custom domains, `*.localhost` in dev) | 1h | P4-04 | ✅ | Merged in PR #17 (`fedc5d3`): `docs/deployment.md`: how the hostname is read, `*.localhost` in dev (`allowedDevOrigins`), subdomains vs custom domains, Vercel, Nginx (`proxy_set_header`), proxy recipe, caching/isolation checklist |

**M4 (Dec 27):** Next example serves 3 tenants by hostname; concurrency and Playwright tests green.

### Phase 5 — Quality, compatibility & flagship (W5: Dec 28, 2026 – Jan 3, 2027)

**Acceptance:** all examples build and use the published entry points; flagship demo complete.

| ID | Task | Est | Dep | Status | Notes |
|---|---|---|---|---|---|
| P5-01 | `@brandkit/themes` presets ×3 | 1.5h | M1 | ✅ | Merged in PR #22 (`394e883`): `corporateTheme`, `modernTheme`, `minimalTheme` (frozen `BrandTheme`s, light + dark, every standard color plus font, radius `sm md lg`, space `sm md lg xl`, `shadow.card`; system font stacks) and `withColors(theme, { light, dark })` for a preset in the brand's own colors. Tests: valid, CSS for both modes, every token `@brandkit/ui` reads, WCAG AA for all text pairs and `primary` on `background` in both modes; 25 tests, 100% coverage. 1.04 kB gzip. Used by the new `studio` brand in the Vite example (D-81) |
| P5-02 | `@brandkit/ui`: `BrandButton`, `BrandCard`, `BrandLoginShell` (logical CSS) | 2h | M3 | ✅ | Cap = 3. Merged in PR #22 (`394e883`): `BrandButton` (5 variants, 3 sizes, `fullWidth`, `type="button"` default, ref forwarded), `BrandCard` (`heading` names a section/article landmark, `footer`), `BrandLoginShell` (full-page shell around `BrandLogin`). One `@brandkit/ui/styles.css`: every selector in `:where()` (zero specificity), only `--bk-*` variables, logical properties only; a test enforces all three. No `"use client"`: button and card render in Server Components. JS 0.52 kB, CSS 1.55 kB gzip. Both examples use them (login, home, placeholder pages); 50 e2e tests incl. axe pass (D-81) |
| P5-03 | Flagship `multi-tenant-saas` scaffold (Next App Router, fintech dashboard) | 4h | M4 | ✅ | G-13. Merged in PR #23 (`d821302`): `examples/multi-tenant-saas` (Next 16.4.6 App Router, port 3150, React 19.3.1, Tailwind CSS 4.3.5): `proxy.ts` + hostname resolver (unknown hosts 404), one server-rendered shell (`BrandLayout`, `BrandNavigation` with an icon map), overview (balance tiles, transactions, accounts, module tiles), payments, cards, analytics and settings pages; numbers and dates formatted on the server from `locale.lang` + `metadata.currency`; the app's own strings in an en/ar dictionary (D-83). In `pnpm check` (typecheck, lint, `next build`), the tarball smoke and the `e2e` CI job |
| P5-04 | Flagship tenants **Acme Finance**, **Nova Pay**, **Orbit Bank (Arabic, RTL)** — different logo, palette, font, dark theme, nav, modules, login, layout | 3h | P5-03 | ✅ | Spec §14 checklist; D-18. Merged in PR #23 (`d821302`): `acme` (corporate preset + navy, sidebar start, sticky header, footer, split login with photo, all 3 modules, USD), `nova` (modern preset + magenta, top bar only, no footer, centered login, **dark by default**, payments + cards, GBP), `orbit` (minimal preset + green, Arabic font, `ar-SA` RTL, sidebar end, minimal login, payments + analytics, SAR with Arabic digits); each with logo + dark logo + favicon. Checklist table in the example README |
| P5-05 | Dev brand switcher `<BrandKitDevtools />` (example-only) + README GIF capture | 1h | P5-03 | ✅ | A-12. Merged in PR #23 (`d821302`): `<BrandKitDevtools />` in `src/components/devtools.tsx`, rendered by the root layout only when `NODE_ENV` is `development` and given only tenant names + host labels: switch tenant on the same path, light/dark/system via `setMode`, brand/lang/dir/mode/layout/features facts, 8 color swatches, Escape closes; `lang="en" dir="ltr"` inside RTL tenants. **GIF capture moved to P6-12** (no ffmpeg/gifski here; D-83) |
| P5-06 | Flagship modules gated by features (payments, cards, analytics), with "UI only, backend enforces" comments | 1h | P5-04 | ✅ | Merged in PR #23 (`d821302`): `requireModule(key)` (`src/lib/modules.ts`) 404s pages whose feature is off; nav items and overview tiles (`<Feature>`) hide with it; "UI only: the backend must check plan and permissions on every payments, cards and analytics request" in the guard, the tiles and each module page |
| P5-07 | Tailwind v4 bridge `tailwind.css`, used in flagship | 1h | P5-03 | ✅ | A-11. Merged in PR #23 (`d821302`): `@brandkit/themes/tailwind.css` (copied to `dist`, export `./tailwind.css`, `sideEffects: ["*.css"]`): one `@theme inline` block mapping 17 colors, `font-sans/heading/mono`, `radius-sm/md/lg`, `shadow-card` to `--bk-*` with fallbacks, plus `@custom-variant dark` on `data-bk-mode` (D-82). `tailwind.test.ts` (6 tests) checks every mapped name and that each token it reads exists in all 3 presets in both modes; README section. The flagship uses it, with `@brandkit/ui/styles.css` in `layer(components)` |
| P5-08 | **(stretch)** MUI + shadcn/ui recipes | 2h | M2 | ⬜ | |
| P5-09 | Type tests for the public API (`expectTypeOf`) | 1h | M1 | ✅ | Merged in PR #20 (`aeb9d46`): `src/api.types.test.ts(x)` in core, react and next (signatures, return types, literal IDs/feature keys, brand paths, `@ts-expect-error` for misuse), checked by `pnpm typecheck`; with the existing `types.test.ts` (core) and `type-tests/register.tsx` (react) |
| P5-10 | Export-surface snapshot test per package | 0.5h | — | ✅ | Merged in PR #20 (`aeb9d46`): `src/exports.test.ts` per package snapshots every export of every entry as `name: value / type / value+type`, read with the TypeScript compiler (`test-utils/export-surface.ts`), so type-only exports are covered too; replaces the hand-written list in `@brandkit/next` (D-79) |
| P5-11 | `publint` + `attw`; verify core root entry contains no Zod | 0.5h | — | ✅ | G-11. Merged in PR #20 (`aeb9d46`): `pnpm check:packages` (`scripts/check-packages.mjs`, also the last step of `pnpm check` and of both CI `check` jobs) packs each package with `pnpm pack`, runs publint 0.3.25 (strict) and attw 0.18.5 (`esm-only`) on the tarballs, and bundles the core root entry to prove it imports no `zod` (and `/validate` does). All clean |
| P5-12 | `size-limit` budgets (§3.4) + tree-shaking check | 1h | — | ✅ | Merged in PR #20 (`aeb9d46`): budgets in `check:packages` (esbuild, minified + gzip, peers and other BrandKit packages excluded; D-78). Core root was **6.54 kB, over the 6 kB target**: the color, href and reserved-key `Set`s in `policy.ts` were kept by every bundler as module-level side effects; marked `/* @__PURE__ */`, now **5.84 kB**. React 4.82 / 5 kB, core `/validate` 5.00 / 6.25 kB, next `/server` 2.44 / 3 kB. Tree-shaking: one helper is 23% of core, 14% of react (max 25%) |
| P5-13 | `@axe-core/playwright` on examples | 1h | P5-04 | ✅ | Merged in PR #20 (`aeb9d46`), for the Next example: `e2e/a11y.spec.ts` runs axe 4.14.1 (WCAG 2.1 A/AA) on 4 tenants × 3 pages × light/dark: 24 tests, **0 violations of any impact**; checked that axe does report a planted empty button (critical) and low contrast (serious). The flagship (P5-04) gets the same spec when it exists Flagship: `e2e/a11y.spec.ts` covers 3 tenants × (`/`, `/login`, `/settings`, each enabled module) × light/dark plus the open devtools panel: 32 tests, **0 violations of any impact allowed** (merged in PR #23, `d821302`). |
| P5-14 | CI: clean-checkout build; examples consume `pnpm pack` tarballs | 1.5h | P1-07 | ✅ | Merged in PR #20 (`aeb9d46`): `pnpm smoke:tarballs` (`scripts/smoke-tarballs.mjs`) packs the packages, copies both examples outside the workspace, points `@brandkit/*` (and npm `overrides`) at the tarballs, installs with npm, then type-checks and builds them (`vite build`, `next build`); new CI job `examples from tarballs` (D-79) |
| P5-15 | CI matrix: React 18/19 × Next 15/16 on `next-app-router` example | 1h | P5-14 | ✅ | Merged in PR #21 (`b2a2a2d`), `next 15` green on its first CI run. React 18: CI job `react 18` (merged in PR #19, `fe1aad6`) runs the 107+ `@brandkit/react` tests on 18.3.1; `@brandkit/next` needs React 19 (D-77). Next 15: CI job `next 15` forces `next` 15.5.29 with pnpm `overrides`, derives `middleware.ts` from `proxy.ts`, and runs the 80 `@brandkit/next` tests, the 50 Playwright tests and `next build`; all pass locally. Found and fixed: Next 15 does not declare `*.css` modules, so TypeScript 6 rejects `import "./globals.css"`; the example adds `src/css.d.ts` and the README documents it (D-80) |

**M5 (Jan 3):** flagship demo runs; all quality gates green.

### Phase 6 — Documentation & release prep (W6: Jan 4 – Jan 10, 2027)

**Acceptance:** an unfamiliar developer can follow the docs and white-label the example application.

> ⏸️ **Paused 2026-12-01 after P6-01, P6-02, P6-14** for the platform (Phase 8, D-90). P6-03…P6-15 resume after M8; P6-07 then also covers the platform's isolation model and P6-12 the platform pitch.

| ID | Task | Est | Dep | Status | Notes |
|---|---|---|---|---|---|
| P6-01 | VitePress site + GitHub Pages deploy | 1h | — | ✅ | Merged in PR #24 (`b35250f`): `docs/` is the workspace package `@brandkit/docs` (VitePress 1.6.4, `base: "/brandkit/"`, clean URLs, local search, edit links; `planning/**` excluded). Its `build` runs in `turbo build`, so `pnpm check` and CI fail on dead links. `.github/workflows/docs.yml` builds and deploys to GitHub Pages on pushes to main touching `docs/**` (configure-pages v6, upload-pages-artifact v5, deploy-pages v5). GitHub Pages enabled 2026-12-01 (source: GitHub Actions); live at https://abdulsalambirawi00.github.io/brandkit/ (D-85) |
| P6-02 | Getting Started (≤ 10 min) | 1.5h | M2 | ✅ | Merged in PR #24 (`b35250f`): `docs/guide/getting-started.md`: install, define 2 brands (presets + `withColors`, `Register`), React (`BrandProvider`, `useBrand`, `BrandLogo`, `BrandNavigation`, `Feature`), Next.js App Router (resolver, proxy, root layout), tokens in CSS and Tailwind; "not on npm yet" tip. Every API used was checked against the source; the Next.js part mirrors `examples/next-app-router` |
| P6-03 | Configuration reference (every field, defaults, validation) | 1.5h | M1 | ⬜ | |
| P6-04 | Inheritance & theming guide (merge table, token table, dark fallback, on-colors) | 1h | M1 | ⬜ | |
| P6-05 | React API reference | 1.5h | M3 | ⬜ | |
| P6-06 | Next.js guide (App Router, middleware, hostnames, no-flash, CSP) | 1.5h | M4 | ⬜ | |
| P6-07 | Security & tenant-isolation page + loading brands from a DB safely | 1h | M4 | ⬜ | G-17 |
| P6-08 | Styling guide (CSS, Modules, Tailwind, MUI, shadcn, styled-components, portals) | 1h | P5-07 | ⬜ | G-15 |
| P6-09 | RTL / multi-language brands guide | 0.5h | P3-13 | ⬜ | A-01 |
| P6-10 | Changesets + release workflow (npm provenance) + CodeQL + Renovate | 1.5h | P1-07 | ⬜ | A-14 |
| P6-11 | CONTRIBUTING, CODE_OF_CONDUCT, SECURITY.md, issue/PR templates | 0.5h | — | ⬜ | A-14 |
| P6-12 | README: pitch, GIF, quick start, comparison table | 1.5h | M5 | ⬜ | Includes the flagship GIF moved from P5-05 (D-83): tenant switch via devtools, light/dark, Orbit RTL |
| P6-13 | Release dry run (`changeset version` + `pnpm publish --dry-run`) | 0.5h | P6-10 | ⬜ | |
| P6-14 | Error-code reference page (`BK_E_*`) | 0.5h | P1-12 | ✅ | A-08. Merged in PR #24 (`b35250f`): `docs/reference/errors.md`: all 17 `BK_E_*` codes with when each is thrown (validation, registry/resolution, React) and how to fix it, plus `BrandKitValidationError.issues` and the printed format; the asset opt-ins shown with `validateBrand` options. `core/src/errors.docs.test.ts` fails if a code lacks a section or the page names a code that does not exist |
| P6-15 | "Fresh eyes" test: someone (or a new AI session) white-labels the flagship from docs only | 1h | P6-02…P6-09 | ⬜ | Acceptance gate |

**M6 (after M8; target Feb 21, 2027):** docs live, dry run passes, fresh-eyes test passed.

### Phase 8 — Platform: control plane, database per customer, control panel (added 2026-12-01; runs **before** Phase 7)

> Numbered 8 because task IDs never renumber (§1). It runs now; P6-03…P6-15 resume after M8, and Phase 7 publishes everything together (D-86, D-90).

**Goal:** sell one product (e.g. a POS) to many customers from **one codebase**. Each customer gets **its own database**, its own brand and its own modules, runs on the **shared** deployment or a **dedicated** one (chosen per customer), and is managed from one **control panel**. Works with **any backend technology**: the only contract is an HTTP API described by OpenAPI (D-87, D-88).

**Acceptance:** from the control panel, create a customer → its database is created and migrated → it is reachable on its own hostname with its own theme → turning a module off makes the backend refuse that module's requests. Shown for two shared customers and one dedicated customer of the reference POS, with no request ever reaching another customer's database.

#### 8A. Design & contracts

| ID | Task | Est | Dep | Status | Notes |
|---|---|---|---|---|---|
| P8-01 | Platform spec `docs/planning/PLATFORM.md`: domain model (customer, instance, domain, database, module, plan, admin, service token, audit event), lifecycle (`provisioning → active → suspended → deleting → deleted`, plus `failed`), shared vs dedicated, threat model, answers to Q-08…Q-12 | 2h | — | ✅ | Merged in PR #26 (`08af696`): `docs/planning/PLATFORM.md` (v1): purpose, building blocks, domain model (products, plans, customers, domains, database servers, customer databases, instances, service tokens, admins, jobs, webhooks, audit), customer lifecycle, shared vs dedicated hosting with the dedicated bundle (`.env`, `brand.json`, `compose.yaml`) and secret-free deploy webhook, runtime API usage for any language, database drivers, provisioning steps, migration runners (`command` argv without a shell, or `webhook`), fleet migrations, security model (roles, sessions, CSRF, `If-Match`, AES-256-GCM secrets with AAD and key rotation, connection rotation, threat table), `BK_P_*` errors, client rules (no request per list element), webhooks. Answers Q-08…Q-11; D-89 confirmed; D-91 |
| P8-02 | OpenAPI 3.1 contract: **admin API** (panel) and **runtime API** (backends); error codes in the `BK_E_*` style; contract tests fail if the server drifts from the spec | 3h | P8-01 | ✅ | Merged in PR #26 (`08af696`): `packages/platform-contract` (`@brandkit/platform-contract`): `openapi.yaml` (OpenAPI 3.1, 57 operations: session, products/plans, customers incl. `bulkUpdateCustomers`, brand, domains, suspend/resume/delete, databases, servers, instances/tokens, jobs, audit, admins, webhooks, runtime resolve/connection/heartbeat, one-time links); build publishes `openapi.json`/`openapi.yaml` with `@brandkit/core/brand.schema.json` inlined; entry exports `PlatformErrorCode`. 20 tests: valid 3.1 (source and bundle, plus a negative check), session/role/CSRF on admin ops, token/scopes on runtime ops, `If-Match`, pagination, secrets write-only/once/runtime-only with `no-store`, only two operations return a connection, error codes = code = PLATFORM.md §8. Added to `check:packages` (publint, attw). Server-drift contract tests come with the server (P8-06/P8-08) |
| P8-03 | Repo layout: `apps/control-plane` (API service), `apps/control-panel` (Next.js), `packages/platform` (TS SDK), `sdks/dotnet` (.NET SDK); turbo + CI wiring, including a `dotnet` CI job | 1.5h | P8-01 | ✅ | Merged in PR #27 (`998618f`): `apps/*` added to the workspace; `apps/control-plane` (`@brandkit/control-plane`, private: Hono 4.13.23 + `@hono/node-server`, Drizzle ORM 0.45.4, node-postgres, zod config, `control-plane migrate|serve` CLI, `GET /healthz` with a 503 problem document when the database is down); `sdks/dotnet` (`BrandKit.Platform` on net8.0 with `PlatformErrorCode`, xunit v3 tests on net9.0 checking the codes against `openapi.yaml`, `TreatWarningsAsErrors`). CI: Postgres 17 service + `CONTROL_PLANE_TEST_DATABASE_URL` in both `check` jobs (turbo `test.env`), new `dotnet` job (format, Release build, tests). The `dotnet` job failed on its first CI run: runners also ship the .NET 10 SDK, which no longer runs xunit through VSTest; `sdks/dotnet/global.json` now pins SDK 9.0 (latestFeature) and `setup-dotnet` reads it (D-93; PR #28, `2a4d3e0`). `apps/control-panel` and `packages/platform` are created by P8-17 and P8-14 (D-92) |

#### 8B. Control-plane service

| ID | Task | Est | Dep | Status | Notes |
|---|---|---|---|---|---|
| P8-04 | Control-plane database schema + migrations (customers, domains, databases, modules, plans, admins, service tokens, audit log) | 3h | P8-02 | ✅ | Merged in PR #27 (`998618f`): `src/db/schema.ts` → `drizzle/0000_init.sql` (14 tables) + `0001_audit_events_append_only.sql` (trigger). Database-enforced rules: brand-ID customer IDs, hostname pattern + one owner per hostname + one primary per customer, `deleteAfter` exactly while deleting, dedicated instance ⇔ one customer, one open job per customer, ciphertext-only secret columns, SHA-256 token hashes, argon2id-only password hashes, https webhooks, append-only audit. Prefixed ULIDs (`src/ids.ts`). 55 tests: 26 schema tests on PGlite 0.6.1, `drift.test.ts` (schema.ts vs last snapshot; proven to fail on an unmigrated column), contract test (routes and 7 enums = OpenAPI), healthz, config, and a real-Postgres integration test (migrate twice + healthz). Found and fixed live: `pg.Pool` without `connectionTimeoutMillis` hung `/healthz`, and an idle-client `error` crashed the server when Postgres restarted |
| P8-05 | Secrets: connection strings encrypted at rest (AES-256-GCM envelope, key from env or KMS), write-only in the admin API, readable only with runtime service tokens; key-rotation command | 2h | P8-04 | ✅ | Merged in PR #29 (`fefddd5`): `src/secrets.ts` (AES-256-GCM, random 96-bit IV, AAD `table:column:recordId`, `v1:<keyId>:<iv>:<ct>:<tag>`; `BRANDKIT_SECRET_KEYS` = `keyId=base64,…`, first key encrypts, all decrypt; config refuses bad keys without echoing them); `control-plane rotate-secrets` (one transaction, one `UPDATE … FROM (VALUES …)` per column, no-op when current, nothing changes if a value cannot be decrypted) and `generate-secret-key`; `PUT/GET /v1/admin/customers/{id}/database` (bring your own: owner only, engine must match the product, database name parsed from the string, `connectionVersion` +1, `no-store`; the string is never returned, checked on every read model). Runtime reads come with P8-08. RK-11; §21 rule 14 |
| P8-06 | Admin API: customers CRUD, domains (unique, validated hostnames), brand config (checked with `validateBrand`), modules, plan, hosting mode, suspend / resume / delete | 4h | P8-04 | ✅ | Merged in PR #29 (`fefddd5`): 24 admin routes (products, plans, customers incl. bulk, brand, domains, suspend/resume/delete, retry-provisioning, database; D-95). Brand via `safeValidateBrand` with `BK_E_*` issues at `brand.*`, `id` = customer ID, no `extends`; hostnames lowercased, unique, one primary; plans and modules checked against the product catalog; `If-Match` + `ETag` (`"v<version>"`) on customers, brand and products; lists cursor-paginated, all row data loaded with one query per table (never per row); bulk is all-or-nothing (422 per `customerIds.<i>`). Contract fix: `Product`/`Plan` were `allOf` over closed input schemas, so no response could validate (D-94). Every route test checks the response against the published `openapi.json` (ajv); a contract test checks each route's role against `x-brandkit-role`. Audit events come with P8-09; queued jobs wait for the worker (P8-11) |
| P8-07 | Admin auth: email + password (argon2id), sessions, roles `owner` / `support`, login rate limit, CSRF protection | 3h | P8-04 | ✅ | Merged in PR #29 (`fefddd5`): argon2id (64 MiB, t=3) with `@node-rs/argon2` (D-96); `POST/GET/DELETE /v1/admin/session`: `bk_session` cookie `HttpOnly; Secure; SameSite=Strict`, only its SHA-256 stored, 12 h absolute / 2 h idle; `X-BK-CSRF` on unsafe methods (timing-safe compare); owner/support role middleware; 5 failures per 15 min per email + IP → 429 with `Retry-After` (in memory; `TRUSTED_PROXY_HEADER` names the client-IP header); unknown email and wrong password get the same answer and the same work; admins API (list, create, change role/password/disabled; the last active owner stays; a new password or disabling ends that admin's sessions); `control-plane create-admin` for the first owner. Q-10 |
| P8-08 | Runtime API for backends: resolve by hostname or customer ID → status, client-safe brand, modules, plan and (server-only) database connection; per-backend service tokens with scopes; `ETag` + cache headers; module-check endpoint | 3h | P8-05, P8-06 | ✅ | Merged in PR #30 (`e703df3`): instances + service tokens (`/v1/admin/instances`, `…/tokens`, `DELETE /v1/admin/tokens/{id}`; token `bkst_<tok_ID>_<256-bit secret>`, only its SHA-256 stored, shown once with `no-store`, revoke is immediate and idempotent, deleting an instance drops its tokens); `GET /v1/runtime/resolve?host=`, `GET /v1/runtime/customers/{id}` (customer, client-safe brand via `toClientBrand`, effective modules, plan limits; `ETag` of the body + `Cache-Control: private, max-age=30`, `304` on `If-None-Match`), `GET …/{id}/connection` (`runtime:connection` scope, active customers only, else `409 BK_P_CUSTOMER_NOT_ACTIVE`; decrypted, `no-store`), `POST /v1/runtime/heartbeat` (release + health, shown on the instance). Reach in one SQL query (D-97): a shared instance sees its product's shared, non-deleted customers; a dedicated one only its own customer; anything else is `404 BK_P_CUSTOMER_NOT_FOUND`. Per-token rate limit 1200/min → 429 + `Retry-After` (D-98). The module check is the `modules` list in the resolution (no separate endpoint in the contract). A contract test checks every runtime route's scope against `x-brandkit-scopes` |
| P8-09 | Audit log on every admin write + signed webhooks (`customer.created`, `.updated`, `.suspended`, `.deleted`, `provisioning.failed`) | 2h | P8-06 | ✅ | Merged in PR #30 (`e703df3`): `audit()` writes one row per change in the write's own transaction (products, plans, customers incl. one row per bulk customer, brand, domains, database, admins, instances, tokens, webhooks, sign-in/out), with actor, IP and `{field: {from, to}}` changes; secret-named fields are stored as `[redacted]` (D-99). `GET /v1/admin/audit-events` (support; newest first, filter by `customerId`/`actorId`, cursor). Webhooks: `/v1/admin/webhooks` (owner; `whsec_` secret shown once, stored encrypted); customer changes queue one `deliver-webhook` job per subscribed active webhook in the same transaction (one insert); `deliverWebhook()` for the worker (P8-11) signs `BrandKit-Signature: t=…,v1=HMAC-SHA256(t.body)`, refuses https-less, credentialed, private/loopback/link-local URLs and hosts that resolve to them (`ALLOW_PRIVATE_WEBHOOKS=true` for local development only), no redirects, 10 s timeout, backoff 1 min doubling to 1 h for 24 h, then `failed` (D-100). `customer.activated`/`.deleted`/`provisioning.failed` are emitted by the worker (P8-11) |

#### 8C. Provisioning & databases

| ID | Task | Est | Dep | Status | Notes |
|---|---|---|---|---|---|
| P8-10 | Database driver interface + **SQL Server** and **PostgreSQL** drivers: create a database and a least-privilege login per customer, drop, health check, backup hook | 4h | P8-04 | ✅ | Merged in PR #31 (`0f2c6f7`): `src/drivers/` with `DatabaseDriver` (`createDatabase`, `dropDatabase`, `connectionString`, `health`). Names `bk_<id>` / `bk_<id>_app`, shortened with a hash past 63 characters; 32-byte base64url passwords with lower, upper and digits (D-101). PostgreSQL: the login owns its database, `CONNECT`/`TEMP` revoked from `PUBLIC`, works with a superuser or a `CREATEROLE CREATEDB` provisioner (D-102). SQL Server: `mssql` 12.7.14; names as bind parameters quoted server-side with `QUOTENAME`, login with `CHECK_POLICY`, user `db_owner` of its database only; drop ends the login's sessions first. Create and drop are idempotent (a second create sets the new password). Backup hook runs before every drop and stops it on failure. Database-server admin API (`/v1/admin/database-servers`, contract ops that no task held): admin connection tested by the driver, stored encrypted, never returned; delete refused while a database or a product default uses it (D-103). Real-server test `drivers.integration.test.ts`: PostgreSQL passes (superuser and `CREATEROLE CREATEDB` provisioner; added to CI); SQL Server first run on a real server (SQL Server 2022) after the merge found that `exec(...)` refuses function calls such as `quotename(...)`; fixed in PR #33 (`37ce307`) by building each statement in a variable first. All 6 real-server tests pass on both engines. Q-11 |
| P8-11 | Provisioning jobs: create database → run **the product's own migration command** (configurable command or container, connection injected by env) → optional seed → `active`; idempotent, retried, progress visible in the API | 4h | P8-10 | ✅ | Merged in PR #32 (`0f287c9`): `src/worker/` with a `worker` command (`node dist/main.js worker`). Claims due jobs with `FOR UPDATE SKIP LOCKED`, requeues jobs of a worker silent for 15 min; steps saved on the job row after each one, so a retry resumes where it stopped (D-104). Retries back off 30 s doubling to 15 min, 5 attempts; bad configuration fails at once. Provision: create database (product default server or `serverId`; skipped for bring-your-own) → store the connection encrypted → product migration → seed when the product's `migration.seed` is true (new contract field) → `active`, with system audit rows and `customer.activated` / `provisioning.failed` webhooks. Command runner: no shell, only `DATABASE_URL`, `BRANDKIT_CUSTOMER_ID`, `BRANDKIT_RELEASE`, `BRANDKIT_SEED` plus PATH/HOME/locale, secrets redacted from the kept 64 kB of output, killed at the timeout; webhook runner gets a 5-minute one-time link (`/v1/one-time/connections/:token`), never the connection itself (D-105, D-106). Purge after the grace period (`delete` jobs) also lands here (D-107). Jobs API: list, detail (fleet child counts), resume, cancel (`/v1/admin/jobs`). Jobs use the app clock and IDs are monotonic within a millisecond (D-108). 26 new tests; live run on the local stack: a real PostgreSQL server and a command runner provisioned a customer (5 steps, migration and seed rows written, no connection string in the job row) and purged it (database and login gone). `migrate`/`fleet-migrate` and `switch-hosting` jobs stay queued for P8-12 / P8-13 |
| P8-12 | Fleet migrations: run the product's migration on every customer database in batches, per-customer status, stop at a failure threshold, resume | 3h | P8-11 | ✅ | RK-12. Merged in PR #35 (`d6f26f2`): `POST /v1/admin/products/{id}/migrations` (`admin/migrations.routes.ts`) creates the `fleet-migrate` parent + one waiting `migrate` child per active or suspended customer in one transaction; `worker/fleet.ts` (rolling batches, pause at `maxFailures`, finish → `migration.finished`), `worker/migrate.ts` (skips customers that left and databases already on the release, sets `schemaRelease`); jobs API resume/cancel cascade to children (D-109…D-112). 15 tests in `worker/fleet.test.ts` |
| P8-13 | Dedicated mode: per-customer env file + Docker Compose bundle, signed deploy webhook to the owner's own pipeline, instance heartbeat (version, health) shown in the panel | 3h | P8-08 | ✅ | Does not drive Kubernetes or cloud accounts (Q-09). Merged in PR #36 (`e2da643`): `src/deploy/` (zip writer, bundle: `.env`, `brand.json`, `compose.yaml` with `${IMAGE_TAG}`), `GET /v1/admin/customers/{id}/deployment-bundle` (owner, audited, `no-store`), `GET /v1/one-time/bundles/{token}` (once, 10 min), provisioning step `request-deployment` → `deployment.requested`, job `switch-hosting` (request → wait for a healthy heartbeat → switch; to shared: switch only), step results can `wait` without using an attempt (D-113…D-117). Heartbeats were already stored and listed by P8-08; the panel shows them in P8-18. 14 tests in `deploy/deploy.test.ts` |

#### 8D. SDKs (backend-agnostic)

| ID | Task | Est | Dep | Status | Notes |
|---|---|---|---|---|---|
| P8-14 | TypeScript SDK `@brandkit/platform`: runtime client, cached resolver (TTL + `ETag`), per-customer connection-pool cache helper, a `loadBrand` for `@brandkit/next` backed by the control plane, module guard | 3h | P8-08 | ✅ | Merged in PR #37 (`baa2bf4`): `packages/platform` — `createPlatformClient` (`resolveHost`, `getCustomer`, `getConnection`, `heartbeat`, `invalidate`), `createPoolCache`, `hasModule`/`requireModule`/`requireActive`, `platformBrandSource` for `createBrandResolver`; `PlatformError` with the contract's codes (D-118…D-121). 24 unit tests + 5 end-to-end tests against the real runtime API (`apps/control-plane/src/runtime/sdk.test.ts`); in `check:packages` (publint, attw) with a 2.5 kB budget (2.02 kB) |
| P8-15 | .NET SDK (NuGet `BrandKit.Platform`): middleware that resolves the customer per request, `ITenantContext`, EF Core `DbContext` on the customer's connection, `[RequireModule]` attribute | 4h | P8-08 | ✅ | Merged in PR #38 (`5b13e03`; admin merge during a GitHub Actions outage, CI did not run on the PR, checks passed locally): `BrandKit.Platform` (net8.0) — `PlatformClient`/`IPlatformClient` with the TS SDK's caching (30 s fresh, `ETag`/304, 10 min stale-if-error, 404 cached, 401/403 never hidden, 5 min connections, one request per key), `UseBrandKitTenant()` middleware (host or dedicated `CustomerId`; 404/403/503 problem documents), scoped `ITenantContext`, `[RequireModule]` + `.RequireModule()`/`.WithoutTenant()`, `RuntimeConnection.ToAdoNetConnectionString()` (Npgsql keywords from the `postgres://` URI; redacted `ToString`). `BrandKit.Platform.EntityFrameworkCore`: `AddTenantDbContext<T>` (D-122…D-125). 40 xunit tests (TestHost + stub control plane + FakeTimeProvider; EF InMemory shows one database per customer). Built and tested in this repo; the Table360 backend is not touched |
| P8-16 | "Any stack" guide: call the runtime API directly (client generated from the OpenAPI file), or use dedicated mode, where the app only reads env variables and needs no code at all | 1h | P8-02, P8-13 | 🟦 | Done locally, not committed (2026-12-02): `docs/guide/any-stack.md` on the docs site (sidebar "Any stack (platform)"): dedicated mode with env variables only (bundle variables, heartbeat by `curl`), shared mode via the runtime API (request flow, generated clients from `openapi.yaml`, a ~60-line stdlib Python client with the caching rules, pool keying), connection-string formats per engine, webhook signature check. The Python snippets were run against a live control plane (resolve, `ETag`/304, cached 404, connection, signature valid/tampered). Found: `deployment.requested` is sent only on provisioning and on a switch to dedicated, not on later brand/module changes, so the guide says changes reach a zero-code deployment on its next redeploy with a fresh bundle (D-126) |

#### 8E. Control panel

| ID | Task | Est | Dep | Status | Notes |
|---|---|---|---|---|---|
| P8-17 | Panel scaffold (Next.js App Router, itself branded with BrandKit, en/ar), login, shell | 2h | P8-07 | ⬜ | |
| P8-18 | Customers: list + detail (status, domains, hosting mode, provisioning progress, instance health); create wizard; suspend / resume / delete with typed confirmation | 4h | P8-17, P8-11 | ⬜ | |
| P8-19 | Brand editor with live preview: form over the brand config, validation issues shown on their fields, logo upload, light/dark preview | 4h | P8-17 | ⬜ | Replaces backlog B-05 |
| P8-20 | Modules & plans editor, fleet-migration page, audit-log view | 3h | P8-17, P8-12 | ⬜ | |

#### 8F. Proof & quality

| ID | Task | Est | Dep | Status | Notes |
|---|---|---|---|---|---|
| P8-21 | Local dev stack: one command starts the control plane, the panel, PostgreSQL and SQL Server in Docker | 1.5h | P8-03 | ✅ | Merged in PR #27 (`998618f`); the panel joins it with P8-17: `compose.platform.yaml` (project `brandkit-platform`: control-plane Postgres 17 on 5440, customers' Postgres 17 on 5441, SQL Server 2022 on 14330 behind the opt-in `sqlserver` profile), root `pnpm platform:up | platform:dev | platform:down`; `platform:dev` starts the databases, migrates and serves :4100 (checked: `/healthz` ok; DB stopped → 503 in 3 ms; restarted → ok, no crash) |
| P8-22 | Reference product `examples/platform-pos`: a small POS (Next.js frontend + backend) sold to 3 customers, 2 on the shared deployment and 1 dedicated, each with its own database, brand and modules | 4h | P8-14, P8-13 | ⬜ | The platform's flagship |
| P8-23 | Isolation tests: 400 interleaved requests across customers never touch another customer's database; suspended customers refused; secrets never appear in admin, panel or client responses | 3h | P8-22 | ⬜ | RK-05, RK-11, RK-14 |
| P8-24 | E2E (Playwright): create a customer in the panel → provisioned → its host shows its brand → module off → backend refuses | 3h | P8-22, P8-18 | ⬜ | |
| P8-25 | Security review: threat-model checklist, token scopes, rate limits, CSRF, webhook signatures, dependency audit | 2h | P8-23 | ⬜ | |
| P8-26 | Platform docs: concepts, running the control plane, hosting modes, SDKs, any-stack guide, operations (backups, key rotation, fleet migrations) | 3h | P8-24 | ⬜ | Joins the docs site (P6-01) |

**M8a:** a customer created through the admin API gets its own provisioned, migrated database. **M8b:** both SDKs and the control panel work against it. **M8:** the reference POS passes P8-23 and P8-24.

### Phase 7 — Buffer & publish (after M8 and the rest of Phase 6; target Feb 22 – Feb 28, 2027)

| ID | Task | Est | Dep | Status | Notes |
|---|---|---|---|---|---|
| P7-01 | Finish carried-over tasks | — | M8, M6 | ⬜ | |
| P7-02 | Final API review vs §9; freeze §10 tokens | 1h | — | ⬜ | |
| P7-03 | Re-check peer ranges against current React/Next | 0.5h | — | ⬜ | |
| P7-04 | Trademark / name final check | 0.5h | — | ⬜ | G-19 |
| P7-05 | Publish `0.1.0` via Changesets | 0.5h | all | ⬜ | |
| P7-06 | GitHub release + announcement (LinkedIn / dev.to, portfolio entry) | 1h | P7-05 | ⬜ | |
| P7-07 | Retro → §20 + seed 0.2.0 backlog | 0.5h | P7-05 | ⬜ | |

**M7 (target Feb 28, 2027): 🚀 `0.1.0` published, with the platform.**

### Backlog (post 0.1.0)

| ID | Item |
|---|---|
| B-01 | Pages Router (if not shipped) |
| B-02 | More `@brandkit/ui` components (`BrandInput`, `BrandPageHeader`) |
| B-03 | DB / remote config adapters — ⏭️ moved to Phase 8 (P8-08, P8-14; D-86) |
| B-04 | `brandkit` CLI (`init`, `validate`) |
| B-05 | Visual brand editor — ⏭️ moved to Phase 8 (P8-19; D-86) |
| B-06 | Localized nav/login labels (`label: string \| Record<locale, string>`) |
| B-07 | Derived state colors (`color-mix()` hover/active) |
| B-08 | Storybook brand addon |
| B-09 | `@brandkit/devtools` package (promote A-12) |
| B-10 | Brand diff / preview tool |

---

## 14. Milestones & release gates

| ID | Milestone | Target | Gate | Status |
|---|---|---|---|---|
| M0 | Kickoff | 2026-11-29 | Repo + npm org exist, plan accepted | ✅ Met 2026-11-29: public repo `AbdulsalamBirawi00/brandkit` (P0-03), npm org (P0-02), plan accepted; `main` protected |
| M1 | Core engine | 2026-12-06 | 4 fixtures resolve → CSS; coverage ≥ 90%; JSON Schema emitted | ✅ Met 2026-11-29 (PR #9, `4f7622d`): 4 fixtures resolve to CSS, core coverage 100% lines / 96.8% branches, `brand.schema.json` + `registry.schema.json` emitted |
| M2 | React runtime | 2026-12-13 | Live switching, no flash, StrictMode-safe | ✅ Met 2026-11-29 (PR #12, `0b39ad7`): 4 brands and light/dark/system switch live in the Vite example; first paint after reload already has brand, mode, `dir` and `lang`; StrictMode tests pass |
| M3 | UI configuration | 2026-12-20 | Different nav/layout/login per tenant incl. RTL | ✅ Met 2026-11-30 (PR #15, `f828c8a`): four tenants show different navigation, layout and login in the Vite example; orbit RTL checked in the browser |
| M4 | Next.js | 2026-12-27 | Hostname SSR; 0 leaks; 0 hydration warnings | ✅ Met 2026-12-01 (PR #18, `f339a0d`): the Next example serves four tenants by hostname; 400-request concurrency test and 25 Playwright tests green in CI with 0 hydration warnings |
| M5 | Quality + flagship | 2027-01-03 | Flagship done; CI gates green; tarball examples | ⬜ |
| M8a | Platform core | 2026-12-20 | Customer created via admin API gets its own provisioned, migrated database | ⬜ |
| M8b | Platform SDKs + panel | 2027-01-10 | TS and .NET SDKs and the control panel work against the control plane | ⬜ |
| M8 | Platform proven | 2027-01-31 | Reference POS: 2 shared + 1 dedicated customer; isolation, e2e, security review pass | ⬜ |
| M6 | Docs ready | 2027-02-21 (was 2027-01-10) | Docs live; fresh-eyes passed; publish dry run OK | ⬜ |
| M7 | 🚀 0.1.0 | 2027-02-28 (was 2027-01-17) | Published on npm with provenance; GitHub release | ⬜ |

---

## 15. Definition of Done

- [ ] Merged to `main` through a PR with green CI (typecheck, lint, test, build).
- [ ] Tests cover the new behavior.
- [ ] Public API changes have JSDoc + a changeset.
- [ ] No React/Next/DOM import in `core`; no module-level tenant state in `next`.
- [ ] Security policy (§11) and engineering rules (§21) respected.
- [ ] Docs updated if user-facing.
- [ ] This file updated (status, header, progress log).

---

## 16. Testing matrix

| Area | Test | Tool | Task | Status |
|---|---|---|---|---|
| core | Define, registry, unknown ID, ID mismatch, parents, cycles, depth | Vitest | P1-24 | ⬜ |
| core | Merge rules + prototype pollution | Vitest | P1-25 | ⬜ |
| core | Token/CSS determinism, injection rejection, on-colors | Vitest | P1-26 | ⬜ |
| core | External JSON errors, asset/href policy | Vitest | P1-27 | ⬜ |
| react | Provider, controlled/uncontrolled, switching, mode, missing provider | RTL | P2-10 | ⬜ |
| react | StrictMode, rerender counts | RTL | P2-11, P2-12 | ⬜ |
| react | Components, nav hide rules, login fallbacks, a11y | RTL | P3-11 | ⬜ |
| react | RTL layout flip | RTL / Playwright | P3-13 | ⬜ |
| next | 200+ concurrent mixed-tenant requests | Vitest | P4-11 | ⬜ |
| next | Unknown-tenant options; cache keyed by tenant | Vitest | P4-14 | ⬜ |
| next | SSR vars/dir/lang, hydration, no flash | Playwright | P4-15 | ⬜ |
| pkg | Types, export snapshot, publint, attw, size, tree-shaking | CI | P5-09…P5-12 | ✅ |
| e2e | Tarball examples, axe, React/Next version matrix | CI / Playwright | P5-13…P5-15 | ✅ |

---

## 17. Risks

| ID | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| RK-01 | npm org/name lost or trademark conflict | Low | Med | Create org in W0 (P0-02); final check P7-04; fallbacks in Q-01 |
| RK-02 | Part-time capacity + holidays slip schedule | High | Med | W7 buffer; stretch items; shift rule in §12 |
| RK-03 | Next.js API changes (async request APIs, RSC rules) | Med | Med | Thin adapter; CI matrix Next 15/16 |
| RK-04 | Theme flash / hydration mismatch | Med | High | Both-mode CSS, no-flash script, cookie, Playwright test |
| RK-05 | Cross-tenant leak on server | Low | **Critical** | No module state, frozen brands, 200-request test, lint |
| RK-06 | CSS/HTML/URL injection from tenant config | Med | High | §11 validators + throw-on-unsafe + tests |
| RK-07 | Scope creep into a UI library | Med | Med | `ui` capped at 3 components |
| RK-08 | Token rename after release | Med | Med | §10 frozen; export + CSS snapshot tests |
| RK-09 | Zod size on client | Med | Low | Separate `/validate` entry; validate on server |
| RK-10 | RTL adds layout complexity | Med | Low | Logical properties only; `start/end` in schema from day one |
| RK-11 | Customer database credentials leak (logs, admin responses, client payloads) | Med | **Critical** | Encrypted at rest, write-only admin API, scoped service tokens, redacting logger, P8-23 secret scan |
| RK-12 | A fleet migration half-fails, leaving customers on different schema versions | High | High | Batches, per-customer status, failure threshold, resume; product migrations must be backward compatible for one version |
| RK-13 | Platform scope (≈ 77 h) slips the release further | High | Med | Milestones M8a/M8b/M8; Kubernetes/cloud drivers out of scope; release date re-checked at M8a |
| RK-14 | A request uses another customer's connection (cache key or pool mix-up) | Low | **Critical** | Pools keyed by customer ID + connection version; no module-level "current customer"; 400-request isolation test |
| RK-15 | Control plane down → every shared customer down | Med | High | SDK caches last good resolution (stale-if-error); dedicated customers need it only at deploy time |

---

## 18. Open questions

| ID | Question | Status | Answer |
|---|---|---|---|
| Q-01 | Fallback scope if the `@brandkit` npm org can't be created: `@brandkit-js`, `@tenantkit`, `@brandsmith` | Closed | Not needed: `brandkit` org created 2026-11-28 |
| Q-02 | Real weekly hours available? (plan assumes 12–15 h) | Open | |
| Q-03 | License | Closed | MIT (D-16) |
| Q-04 | ESM-only? | Closed | Yes (D-15) |
| Q-05 | RTL in 0.1.0? | Closed | Yes (A-01, D-17) |
| Q-06 | Flagship tenant names | Closed | Acme Finance, Nova Pay, Orbit Bank (D-18) |
| Q-07 | Docs hosting: GitHub Pages default URL or custom domain? | Closed | GitHub Pages default URL, live 2026-12-01 (D-85) |
| Q-08 | Control-plane database engine | Closed | PostgreSQL 17+ (`jsonb`, `SKIP LOCKED` job queue); PLATFORM.md §11 |
| Q-09 | Dedicated mode: how far should the panel deploy? | Closed | Bundle (`.env`, `brand.json`, `compose.yaml`) + signed `deployment.requested` webhook carrying a one-time bundle URL, no secrets; no Kubernetes/cloud drivers in 0.1.0 (PLATFORM.md §4.1) |
| Q-10 | Control-panel login | Closed | Email + password (argon2id), roles `owner` / `support`, server-side sessions, CSRF header; TOTP/SSO later (PLATFORM.md §7) |
| Q-11 | Customer database engines in 0.1.0 | Closed | SQL Server + PostgreSQL behind one driver interface (PLATFORM.md §6.1) |
| Q-12 | License of the platform (control plane + panel): MIT like the libraries, or a separate commercial product? | Open | Default MIT in this repo; owner to confirm before P7 |

---

## 19. Decision log

| ID | Date | Decision | Status | Ref |
|---|---|---|---|---|
| D-01 | 2026-11-26 | Toolchain: pnpm, Turborepo, tsup, Vitest, Zod 4, VitePress, Changesets | Accepted | §5.3 |
| D-02 | 2026-11-26 | Inheritance rules 1–10 | Accepted | §8 |
| D-03 | 2026-11-26 | Dark merges over light; `supportsDarkMode()` | Accepted | G-02 |
| D-04 | 2026-11-26 | Preference vs resolved mode; both-mode CSS; no-flash script; `bk-mode` cookie | Accepted | G-03, A-03 |
| D-05 | 2026-11-26 | Color and asset policies | Accepted | G-04, G-05 |
| D-06 | 2026-11-26 | Token contract `--bk-{color,font,radius,space,shadow}-*` (supersedes spec `--bk-type-*`, `--bk-spacing-*`); config keys renamed `font` / `space` / `shadow` | Accepted | §10 |
| D-07 | 2026-11-26 | Missing feature key ⇒ hidden; hidden parent hides subtree | Accepted | G-08 |
| D-08 | 2026-11-26 | `defineBrand` typing-only; registry does structural checks | Accepted | G-09 |
| D-09 | 2026-11-26 | Next API per §9.3; spec's `defineBrandConfig` / `withBrand` dropped | Accepted | G-10 |
| D-10 | 2026-11-26 | Zod only in `@brandkit/core/validate` | Accepted | G-11 |
| D-11 | 2026-11-26 | Unknown brand throws in core; Next default `onUnknownTenant: "notFound"` | Accepted | G-12 |
| D-12 | 2026-11-26 | Root scope default, no wrapper; `<BrandScope>` opt-in; `useBrandScopeProps` for portals | Accepted | G-15, G-16 |
| D-13 | 2026-11-26 | `toClientBrand` strips `_` metadata | Accepted | G-18 |
| D-14 | 2026-11-26 | Pages Router = stretch | Accepted | G-14 |
| D-15 | 2026-11-26 | ESM-only builds | Accepted | Q-04 |
| D-16 | 2026-11-26 | MIT license | Accepted | Q-03 |
| D-17 | 2026-11-26 | `locale.dir/lang` in schema; sidebar `start/end` instead of `left/right` | Accepted | A-01 |
| D-18 | 2026-11-26 | Flagship tenants: Acme Finance, Nova Pay, Orbit Bank (RTL) | Accepted | G-13 |
| D-19 | 2026-11-26 | Peers: React `^18.2 \|\| ^19`, Next `^15 \|\| ^16`; Node `>=20.9` | Accepted | §5.3 |
| D-20 | 2026-11-26 | Derived `on-*` colors + dev contrast warnings | Accepted | A-02 |
| D-21 | 2026-11-26 | `schemaVersion: 1`; JSON Schema exported | Accepted | A-05, A-06 |
| D-22 | 2026-11-26 | Typed IDs/features via inference + `Register` augmentation | Accepted | A-07 |
| D-23 | 2026-11-26 | Stable `BK_E_*` error codes | Accepted | A-08 |
| D-24 | 2026-11-26 | Brand ID pattern + key === id; prototype-pollution-safe merge | Accepted | G-21, G-22 |
| D-25 | 2026-11-28 | Pin `pnpm@11.25.0`, not 12.x: pnpm 12 ships native binaries that the Corepack bundled with Node 24 cannot launch (`bin/pnpm.cjs` missing). Revisit when moving to 12 | Accepted | §5.3, P0-05 |
| D-26 | 2026-11-28 | `.nvmrc` = 26 (current LTS, "Lithium"); CI on 26 + 24 (previous LTS); `engines` stays `>=20.9` | Accepted | §5.3, P0-05 |
| D-27 | 2026-11-29 | `main` protection: PR required (0 approvals, solo dev; stale reviews dismissed), enforced for admins, linear history, conversations resolved, no force-push/deletion. Required status checks added once CI exists (P1-07) | Accepted | P0-03, §15 |
| D-28 | 2026-11-29 | Pin TypeScript **6.0.3**, not 7.x: `typescript-eslint` 8.74 supports `<6.1.0` only, and TS 7's native compiler lacks the JS API tsup's d.ts build uses. Revisit when typescript-eslint supports 7 | Accepted | §5.3, P1-02 |
| D-29 | 2026-11-29 | pnpm 11 blocks dependency install scripts; only `esbuild` is allowed (`allowBuilds` in `pnpm-workspace.yaml`), needed by tsup and Vitest | Accepted | P1-01 |
| D-30 | 2026-11-29 | `main` requires `check (node 24)` and `check (node 26)` (GitHub Actions), branch up to date before merge; extends D-27 | Accepted | P1-07, §15 |
| D-31 | 2026-11-29 | Kebab-case rule for token keys: each uppercase letter → `-` + lowercase; digits stay attached (`space2xl` → `--bk-space-space2xl`, `shadowXl` → `--bk-shadow-shadow-xl`); keys sorted by config key | Accepted | §10, P1-18 |
| D-32 | 2026-11-29 | Schemas use strict objects: unknown keys are validation errors (catches typos in JSON configs). Token groups (`colors`, `font`, `radius`, `space`, `shadow`), `assets`, `features` and `metadata` accept any key | Accepted | P1-10, §11 |
| D-33 | 2026-11-29 | Href policy: no scheme ⇒ relative and allowed (`/x`, `./x`, `x`, `#x`, `?x`), except `//host` and backslashes; schemes limited to https/http/mailto/tel; http(s) must have a host and no userinfo. `company.website` uses the href policy. Asset policy stays exactly G-05 (bare `logo.png` rejected; `https://user@host` rejected) | Accepted | P1-11, §11 |
| D-34 | 2026-11-29 | Validation reports **every** issue, not just the first. `__proto__`/`constructor`/`prototype` keys anywhere ⇒ `BK_E_RESERVED_KEY` (not also `BK_E_UNKNOWN_KEY`). Added `safeValidateRegistry` and `createBrandSchemas(options)` to the `/validate` entry (beyond §9.1) | Accepted | P1-11, §9.1 |
| D-35 | 2026-11-29 | Error codes: `INVALID_TYPE`, `INVALID_VALUE`, `UNKNOWN_KEY`, `RESERVED_KEY`, `INVALID_BRAND_ID`, `INVALID_COLOR`, `INVALID_ASSET_URL`, `INVALID_HREF`, `INVALID_TOKEN_KEY`, `UNSAFE_TOKEN`, `VALIDATION`, `BRAND_NOT_FOUND`, `ID_MISMATCH`, `PARENT_NOT_FOUND`, `CIRCULAR_INHERITANCE`, `INHERITANCE_TOO_DEEP` (all `BK_E_*`). `BrandKitValidationError.code` = first issue's code | Accepted | P1-12, A-08 |
| D-36 | 2026-11-29 | Inheritance depth counts `extends` hops: up to 8 hops (lineage of 9 IDs) is allowed, 9 hops ⇒ `BK_E_INHERITANCE_TOO_DEEP` | Accepted | P1-14, §8 rule 8 |
| D-37 | 2026-11-29 | Resolved brands are deep-frozen in **all** environments, not only development (A-09 said dev). Memoization makes it a one-time cost and it blocks cross-tenant mutation in production too. Rule 10 check in the root entry (no Zod) covers `company.name` and `theme.modes.light`; full validation stays in `/validate` | Accepted | P1-16, P1-17, A-09 |
| D-38 | 2026-11-29 | `defineBrandRegistry` checks at compile time that `defaultBrand` is a key and each key equals its brand's `id`; at runtime it throws the first structural error. Extra exports: `getLineage`, `MAX_INHERITANCE_DEPTH`, `BrandIdOf`, `FeatureKeyOf`, `BrandMap` | Accepted | P1-13, P1-14, A-07 |
| D-39 | 2026-11-29 | `createThemeCss` defaults to `modes: "all"`. A brand without a dark theme gets no dark rule (it keeps light tokens and `color-scheme: light` under `data-bk-mode="dark"`). A single mode writes one rule on the base selector. Values are trimmed. Tokens are memoized per brand object | Accepted | P1-19, P1-20, G-02, G-03 |
| D-40 | 2026-11-29 | `getModeScript`: cookie `light`/`dark` wins, `system` follows `prefers-color-scheme`; with no valid cookie it uses `defaultMode`, and if that is omitted it leaves the server-rendered `data-bk-mode` alone. Cookie name limited to `[A-Za-z0-9_-]{1,64}`. Core tests may use Node types (`tsconfig.test.json`); source files may not | Accepted | P1-21, A-03 |
| D-41 | 2026-11-29 | `on-*` colors are derived only for `primary`, `secondary`, `danger`, `success`, `warning`, as black or white by WCAG 2 contrast (so mid-tone greens/oranges get black text). Named colors, `var()` and translucent colors get no derived color | Accepted | P1-29, A-02 |
| D-42 | 2026-11-29 | `filterNavigation`: an item left with no visible children loses its `children` key; an item without `href` and without children (a label) stays; feature lookups use own keys only | Accepted | P1-22, G-08 |
| D-43 | 2026-11-29 | Development warnings: on when `process.env.NODE_ENV !== "production"` (written out so bundlers replace it), off when `process` is missing; prefixed `[BrandKit]`; once per brand object (and mode) | Accepted | P1-23, P1-30 |
| D-44 | 2026-11-29 | Contrast warnings check foreground/background, surfaceForeground/surface, mutedForeground/muted and the five on-color pairs against 4.5:1. Advisory only, never a validation error. Acme fixture `mutedForeground` changed `#64748b` → `#475569` (was 4.34:1). Theme helpers moved to `src/theme.ts` | Accepted | P1-30, A-02 |
| D-45 | 2026-11-29 | JSON Schema (draft 2020-12) ships as two files: `brand.schema.json` (one brand input) and `registry.schema.json`. It covers structure, enums, brand ID and token key patterns; color/asset/href/unsafe-value policies stay in `validate*` | Accepted | P1-31, A-06 |
| D-46 | 2026-11-29 | Core adds `@brandkit/core/fixtures` (test and example brands, not runtime API) and error code `BK_E_MISSING_PROVIDER` | Accepted | P2-10, P2-13, A-08 |
| D-47 | 2026-11-29 | `BrandProvider`: `initialBrand` is used for its own ID even when a registry is passed; `setBrand` to the current ID is a no-op; change callbacks are read from refs so a parent rerender does not change context values; uncontrolled mode defaults to `system` | Accepted | P2-02, P2-09 |
| D-48 | 2026-11-29 | System mode is a `useSyncExternalStore` over `matchMedia`. Its server snapshot reads `data-bk-mode` from `<html>` when a DOM exists, so hydration matches what the no-flash script wrote | Accepted | P2-04, G-03 |
| D-49 | 2026-11-29 | Root scope keeps one `<style data-bk>` for the provider's lifetime; a server-rendered one is adopted and its text restored on unmount, never removed. `<html>` attributes are restored to their previous values on unmount; `lang` is left alone when the brand sets none | Accepted | P2-05, G-16 |
| D-50 | 2026-11-29 | Packages built with a `"use client"` banner skip tsup's Rollup tree-shaking pass (it drops module directives); esbuild still removes dead code | Accepted | P2-01 |
| D-51 | 2026-11-29 | Container scope CSS: one `<style data-bk-scope-css="{id}">` per brand in `<head>`, user count kept in its `data-bk-users` attribute (DOM state, no module variables); `useBrandScopeProps` counts as a user so portal containers get the CSS too | Accepted | P2-06, P2-07, G-15, G-16 |
| D-52 | 2026-11-29 | `persistMode`: on load the `bk-mode` cookie wins over `defaultMode` (same order as the no-flash script); only uncontrolled `setMode` writes it (`path=/`, one year, `SameSite=Lax`); a controlled `mode` leaves persistence to the host | Accepted | P2-14, A-03 |
| D-53 | 2026-11-29 | `Register` is declared in `@brandkit/react` and augmented with `registry: typeof registry`; without it IDs and feature keys stay `string`. Type tests live in `packages/react/type-tests` as a separate `tsc` program so the augmentation does not leak into unit tests | Accepted | P2-15, A-07 |
| D-54 | 2026-11-29 | `renderWithBrand`: `brand` is a registry ID or a resolved brand; mode defaults to `light` and cookies are off so tests do not depend on the machine; `@testing-library/react ^16` is an optional peer used only by `/testing` | Accepted | P2-16, A-10 |
| D-55 | 2026-11-29 | SPA no-flash pattern (Vite example): a build-time Vite plugin writes every brand's CSS into `<style data-bk>` and an inline script that sets `data-bk-brand`, `dir` and `lang` from `?brand=`, followed by `getModeScript()`. The provider adopts that style element. A packaged Vite plugin is left for later | Accepted | P2-13, P2-14, A-03 |
| D-56 | 2026-11-29 | Head helpers live in core (`formatBrandTitle`, `getBrandHead`) so React and Next share them. Only the first `%s` is replaced, literally; no page title → company name; a template without `%s` is ignored; `themeColor` defaults to the light `primary`. `useBrandHead` restores the previous title and tags on unmount | Accepted | P3-09, P4-08, A-13 |
| D-57 | 2026-11-29 | `BrandLogo`: `variant` is `auto` (default), `default`, `dark` or `compact`; a missing variant falls back to `logo`, no logo renders `fallback`. `BrandImage` requires `alt` (use `""` for decorative images); both read own asset keys only | Accepted | P3-01, P3-02 |
| D-58 | 2026-11-29 | `BrandNavigation` ships no text of its own: the host passes `aria-label`. Items without `href` render as a `<span>` label; external items get `target="_blank" rel="noopener noreferrer"`; the active link gets `aria-current="page"` and every `<li>` on the active trail gets `data-bk-active`. `renderLink(props, item)` props spread straight onto router links | Accepted | P3-05, P3-06, G-08 |
| D-59 | 2026-11-30 | Layout defaults (core `getBrandLayout`): header on with logo, not sticky; sidebar on at `start`, not collapsible; footer on only when it has text or links; `defaultCollapsed` counts only when collapsible. Core types are `ResolvedBrandLayout` / `ResolvedBrandLogin` so they do not clash with the React components | Accepted | P3-04, G-01 |
| D-60 | 2026-11-30 | `BrandLayout` keeps one DOM order (skip link, header, aside, main, footer) for every brand; the sidebar side is only a `data-bk-sidebar` value for CSS, so RTL and `end` sidebars never change reading order. Disabled parts are not rendered. No built-in text: sidebar label, skip link and toggle label come from the host | Accepted | P3-04, P3-10, A-01 |
| D-61 | 2026-11-30 | Sidebar collapse state lives in `BrandLayout` (`useBrandSidebar`). A collapsed sidebar gets `hidden` unless `hideWhenCollapsed={false}` (icon rail). Focus inside a collapsing sidebar moves to its toggle; elements are found by `id` / `data-bk-sidebar-toggle` instead of refs (React compiler lint rules) | Accepted | P3-10 |
| D-62 | 2026-11-30 | `BrandLogin` is a `<section>` named by its title heading (`titleAs`, default `h1`). `split` shows `backgroundImage` as a decorative `<img alt="">`; `minimal` drops logo and subtitle. The form and sign-in logic stay in the host | Accepted | P3-08 |
| D-63 | 2026-11-30 | `BrandProvider` mode order: the user's choice (or the `bk-mode` cookie), then the `defaultMode` prop, then the brand's `theme.defaultMode`, then `"system"`. Until the user picks a mode, switching brands follows the new brand's default; after that the choice is kept | Accepted | P3-12, G-02 |
| D-64 | 2026-11-30 | The Vite example's head script sets `data-bk-mode` from the brand's `theme.defaultMode` (system resolved with `matchMedia`) before `getModeScript()` runs without `defaultMode`, so only a saved cookie overrides it; first paint matches D-63 | Accepted | P3-12, A-03 |
| D-65 | 2026-11-30 | The playground ships generated demo assets (SVG logos, PNG favicons, one login JPEG) under `examples/react-vite/public/brands/<id>/`, and styles the headless parts with logical CSS only, keyed on `data-bk-*` attributes; it is the reference for RTL checks | Accepted | P3-12, P3-13, A-01 |
| D-66 | 2026-12-01 | `@brandkit/next` ships `./server` (guarded by `server-only`) and `./client` (named re-exports of `BrandProvider` and `BrandScope`, no banner of its own). Peers: `next` ^15 \|\| ^16, `react` ^19. Tests alias `server-only` to an empty module through a new `alias` option in `vitest.shared.ts` | Accepted | P4-01 |
| D-67 | 2026-12-01 | Resolver rules: a tenant ID must pass `isValidBrandId` and be an own registry key (or come back from `loadBrand`) before it is used; otherwise `onUnknownTenant` applies. `loadBrand` is called on every resolution and its brand is resolved in a fresh registry, so nothing loaded for one request is kept for another; per-request dedupe is the host's React `cache()` | Accepted | P4-02, P4-14, G-17 |
| D-68 | 2026-12-01 | `normalizeHostname` returns `""` for anything that is not a plain host (`@`, `/`, `\\`, `?`, `#`, `%`, `,`, whitespace), so `URL` parsing can never be steered to another host. `hostnameMap` never derives a brand ID from the host: every tenant is an explicit key | Accepted | P4-03 |
| D-69 | 2026-12-01 | Proxy header `x-brandkit-brand` carries the tenant ID only. `forwardHeaders` always deletes incoming copies; `fromHeaders` reads it only with `trustBrandHeader: true`; `fromRequest` (client-facing) never reads it. Unknown tenants are not handled in the proxy | Accepted | P4-07 |
| D-70 | 2026-12-01 | `getBrandMetadata` returns no `themeColor` (Next reads it from `viewport`); `getBrandViewport` returns it instead. The brand's `titleTemplate` becomes Next's `title.template` | Accepted | P4-08, A-13 |
| D-71 | 2026-12-01 | Next.js forbids `notFound()` in a root layout, so unknown hosts are stopped in the proxy: `createBrandProxy` returns a plain, unbranded, `no-store` 404 (or the host's `onUnknownTenant` response). `forwardHeaders` marks only known tenants: registry keys, or any valid ID when brands come from `loadBrand` (then `resolveTenant` must return `null` for unknown hosts) | Accepted | P4-07, G-12 |
| D-72 | 2026-12-01 | Server mode: `getInitialMode` gives `preference` (cookie → brand default → `system`) and `resolved` (`system` renders light; the mode script fixes it before paint). The layout passes `preference` to `BrandProvider` as `defaultMode`, and the example shows the preference rather than the resolved mode, so server HTML and hydration always match | Accepted | P4-06, A-03 |
| D-73 | 2026-12-01 | The Next example runs on port 3140 (3100 is often taken) with tenants on `*.localhost`; it reuses the Vite example's CSS and brand assets, and keeps the brand registry on the server (no client-side switching; switching tenants is a navigation to another host) | Accepted | P4-09 |
| D-74 | 2026-12-01 | Hydration under the `system` preference: the server cannot know the OS mode, and React keeps server attributes that differ. `BrandLogo` (`auto`) therefore renders a `<picture>` with a `prefers-color-scheme: dark` source when the preference is `system`, so server and client markup match and the browser picks the logo. Other output that depends on `resolvedMode` under `system` (custom code, `BrandScope` attributes in SSR) is a known limit to document in P6 | Accepted | P4-15, A-03 |
| D-75 | 2026-12-01 | Playwright lives in the root `devDependencies`: as an optional peer of `next` it would otherwise give the example its own `next` copy, splitting `next/server` and `next/navigation` between the package and the app. E2E runs on `next dev` (detailed hydration errors) in a separate, non-required CI job `e2e (playwright)`. `AGENTS.md`, which `next dev` writes, is gitignored in the example | Accepted | P4-15 |
| D-76 | 2026-12-01 | Supersedes the known limit in D-74. Under the `system` preference: (1) `useSystemMode`'s server snapshot is the mode the server rendered with (`BrandProvider` `initialResolvedMode`, default `light`), not the DOM, so hydration reproduces the server HTML exactly; (2) the root scope writes the live OS mode on `<html>` in its layout effect, so the page never flips to the server's mode; mode-dependent output updates right after hydration; (3) container scopes carry `data-bk-mode="system"` and their CSS gets a `prefers-color-scheme: dark` rule, so `BrandScope` markup is identical on both sides; (4) `createBrandProxy` sends `Accept-CH`/`Critical-CH: Sec-CH-Prefers-Color-Scheme` (option `colorSchemeHint`), and `getInitialMode(brand, cookie, hint)` uses the hint, so Chromium renders the right mode on the server from the second request on | Accepted | P4-15, A-03, G-03 |
| D-77 | 2026-12-01 | React 18 support is proven in CI by a `react 18` job that appends pnpm `overrides` (react/react-dom 18.3.1) and runs the react package tests; types stay on `@types/react` 19. `@brandkit/next` keeps `react` ^19 (Next 15/16 need it) | Accepted | P5-15 |
| D-78 | 2026-12-01 | Size budgets are measured by `scripts/check-packages.mjs` with esbuild (already used by tsup) instead of `size-limit`: one tool for budgets, the Zod check and tree-shaking, with no extra dependency tree. Each entry is bundled as an app would (minified ESM, browser, gzip -9), with peers, Zod and the other BrandKit packages external. §3.4 targets for core and react; other entries get ~25% headroom. Module-level values built with calls (`new Set(...)`) are marked `/* @__PURE__ */` so bundlers can drop them | Accepted | P5-12 |
| D-79 | 2026-12-01 | Export surface is snapshotted from the TypeScript compiler (values and types), not `Object.keys` of the runtime module. Tarball smoke installs with npm outside the workspace (not pnpm) so no workspace link or hoisting can hide a missing file or dependency; `overrides` point `@brandkit/next`'s own `@brandkit/*` dependencies at the tarballs. Axe runs WCAG 2.1 A/AA rules and fails on serious/critical (§3.4) | Accepted | P5-10, P5-13, P5-14 |
| D-80 | 2026-12-01 | Next 15 is proven in CI by a `next 15` job (pnpm `overrides` → `next` 15.5.29; React stays 19) that renames the example's `proxy` export to `middleware` in a derived `middleware.ts`, then runs the `@brandkit/next` tests, the full Playwright suite and `next build`. The example keeps `proxy.ts` (Next 16 warns about `middleware.ts`). Next 15 has no `*.css` module declaration, which TypeScript 6 needs for side-effect imports, so the example ships `src/css.d.ts` (same shape as Next 16's, so they merge) | Accepted | P5-15 |
| D-81 | 2026-12-01 | `@brandkit/ui` ships one stylesheet (`@brandkit/ui/styles.css`, `sideEffects: ["*.css"]`) instead of CSS-in-JS or injected styles: works the same in Vite, Next.js and RSC, needs no CSP nonce, and every selector is in `:where()` so app CSS always wins. Components carry `data-variant` / `data-size` attributes, not modifier classes. No `"use client"` banner, so button and card render in Server Components. `@brandkit/themes` keeps `@brandkit/core` as a peer (types only) and adds `withColors` so a preset can take a brand's colors without three levels of spreading. `check:packages` resolves each package from its own folder (self-reference) and skips `.css` exports in attw | Accepted | P5-01, P5-02 |
| D-82 | 2026-12-01 | Tailwind v4 bridge is one CSS file using `@theme inline`, so utilities read `--bk-*` at runtime and one build serves every tenant and mode; colors, fonts, radii and the card shadow are mapped (fallbacks to neighbor tokens), spacing is not (Tailwind v4 has one `--spacing` scale; use `p-(--bk-space-md)`); `dark:` is redefined on `data-bk-mode="dark"` so it follows the brand mode, not only the OS. `@brandkit/ui` is imported into `layer(components)` next to it, because unlayered CSS would beat utilities | Accepted | A-11, P5-07 |
| D-83 | 2026-12-01 | Flagship rules: tenants are config only (presets + `withColors`, `metadata.currency`); app strings live in the app's own en/ar dictionary (BrandKit brands, it does not translate); money and dates are formatted only in Server Components so hydration cannot differ; feature-gated pages 404 via `requireModule` and say the backend enforces; devtools render only in development and receive tenant names, never other tenants' configs. `BrandLogin` shows `login.logo ?? assets.logo` in both modes, so dark logins use a mark that reads on both (library follow-up: dark login logo). The README GIF moves to P6-12 | Accepted | G-13, A-12, P5-03…P5-06 |
| D-84 | 2026-12-01 | `BrandLogin` renders the brand logo through `BrandLogo` when the brand sets no `login.logo`, so the login gets `assets.logoDark` in dark mode and a `<picture>` with `prefers-color-scheme` for the `"system"` preference (same server HTML, no hydration change). An explicit `login.logo` stays one image for both modes: the brand chose it. Resolves the gap noted in D-83; the flagship drops its mark workaround | Accepted | P3-08, D-83 |
| D-85 | 2026-12-01 | Docs: VitePress 1.6.4 (latest 1.x; 2.0 is alpha) as workspace package `@brandkit/docs` in `docs/`, served at `/brandkit/` on GitHub Pages (Q-07 default). The site build is part of `turbo build`, so dead links fail `pnpm check` and PR CI; deploys run only from main in `docs.yml`. The error-code page is tested against `BrandKitErrorCode` so it cannot drift | Accepted | P6-01, P6-14, Q-07 |
| D-86 | 2026-12-01 | **Scope change (owner):** BrandKit is not only logo/color white-labeling. It must let one product be sold to many customers from one codebase, each with its own database, theme and modules, managed from a control panel. Added as Phase 8 (P8-01…P8-26) with capabilities R15…R20 (§4.5); B-03 and B-05 move into it; §4.4 no longer excludes provisioning and per-customer data isolation | Accepted | §4.5, Phase 8 |
| D-87 | 2026-12-01 | Owner's choices: **database per customer** (not shared tables or schemas); **shared and dedicated hosting, chosen per customer** | Accepted | P8-08, P8-10…P8-13 |
| D-88 | 2026-12-01 | **Backend-agnostic** ("besides the technology"): the only contract is an OpenAPI 3.1 HTTP API; TypeScript and .NET SDKs are conveniences; dedicated mode needs no code at all (env only); provisioning runs the product's own migration command, so BrandKit never knows the product's schema | Accepted | P8-02, P8-11, P8-14…P8-16 |
| D-89 | 2026-12-01 | Proposed platform stack: TypeScript on Node (Hono + Drizzle ORM) with PostgreSQL for the control plane; Next.js App Router panel branded with BrandKit; SQL Server and PostgreSQL drivers; .NET 10 SDK; connection strings AES-256-GCM encrypted. Confirmed or changed in P8-01 | Accepted (confirmed in PLATFORM.md, 2026-12-01) | P8-01, Q-08…Q-11 |
| D-90 | 2026-12-01 | **Schedule (owner):** pause Phase 6 after P6-01, P6-02, P6-14 and build the platform now, inside `0.1.0`. Release moves from 2027-01-17 to 2027-02-28 (tentative, re-checked at M8a). Phase keeps the number 8 because IDs never renumber | Accepted | §12, §14, RK-13 |
| D-91 | 2026-12-01 | Platform design (PLATFORM.md v1): customer ID = brand ID; one control plane serves several products (`Product` record with module catalog, migration runner, compose template); modules come with `resolve` (the separate module-check endpoint is dropped); suspended customers still resolve for a branded notice but get no connection; connection pools keyed by customer ID + `connectionVersion`; migration runners are `argv` commands without a shell or a webhook with a one-time connection URL; secrets leave only through `runtime:connection`, dedicated bundles and one-time links, always `no-store`. The OpenAPI file lives in `@brandkit/platform-contract` and inlines `brand.schema.json` at build time so the brand schema keeps one source (core's Zod) | Accepted | P8-01, P8-02 |
| D-92 | 2026-12-01 | Platform layout and tooling: `apps/*` holds deployables (control plane now; control panel with P8-17), `packages/*` libraries, `sdks/dotnet` the .NET SDK. The .NET library targets **net8.0** instead of .NET 10 (D-89): a lower target runs on .NET 8, 9 and 10 alike; tests run on net9.0. Control-plane tests use PGlite (in-process PostgreSQL) so `pnpm check` needs no server; a real-Postgres integration test runs when `CONTROL_PLANE_TEST_DATABASE_URL` is set (CI service container, local stack). A drift test compares `schema.ts` with the last migration snapshot. Generated `drizzle/` is excluded from Prettier. Local stack ports avoid 5432/1433; SQL Server is an opt-in profile (amd64 image, emulated on Apple silicon) | Accepted | P8-03, P8-04, P8-21 |
| D-93 | 2026-12-02 | `sdks/dotnet/global.json` pins the .NET SDK to 9.0 (`rollForward: latestFeature`) and CI installs it from that file: hosted runners also carry newer SDKs, and the .NET 10 SDK refuses xunit's default VSTest mode. Moving to .NET 10 means opting into Microsoft.Testing.Platform (P8-15) | Accepted | P8-03 |
| D-94 | 2026-12-02 | Contract fix: `Product` and `Plan` responses are standalone objects instead of `allOf` over `ProductInput`/`PlanInput`. The inputs are closed (`additionalProperties: false`), so with `allOf` no response with an `id` was valid; found by the new response validation. A contract test now refuses `allOf` over a closed schema | Accepted | P8-02, P8-06 |
| D-95 | 2026-12-02 | Admin API behavior: changing `hosting` queues a `switch-hosting` job and the customer keeps its mode until the job finishes (only `active` customers); delete needs a typed confirmation and a `suspended` or `failed` customer, sets `deleteAfter` = now + the product's grace days and queues the `delete` job for that time; `resume` during the grace period cancels it; deleted customers are read-only tombstones; bulk actions check every customer first and change all or none; a plan still referenced (tombstones included) cannot be deleted | Accepted | P8-06 |
| D-96 | 2026-12-02 | argon2id through `@node-rs/argon2` 2.0.2 (prebuilt, no compiler): Node's built-in `crypto.argon2` needs 24.7+, and `engines` allows any 24. The login limiter is in memory (one control-plane process serves the panel; with several, also limit at the proxy). `@brandkit/platform-contract` moves to runtime dependencies (the server imports its error codes) | Accepted | P8-07 |
| D-97 | 2026-12-02 | Runtime reach is one SQL condition joined into every runtime query: a shared instance reaches customers of its product with hosting `shared` and status not `deleted`; a dedicated instance reaches only its own customer. Everything outside answers the same `404 BK_P_CUSTOMER_NOT_FOUND` as an unknown customer, so a token cannot probe other customers. Resolutions carry a strong `ETag` of the body and `Cache-Control: private, max-age=30` | Accepted | P8-08 |
| D-98 | 2026-12-02 | Service tokens: `bkst_<tokenId>_<secret>` with 256 random bits, stored as SHA-256 (a slow hash adds nothing for random secrets), compared timing-safe; `lastUsedAt` written at most once a minute; per-token in-memory limit of 1200 requests a minute (429 + `Retry-After`), same single-process caveat as D-96 | Accepted | P8-08 |
| D-99 | 2026-12-02 | Audit events are written in the same transaction as the change (no change without its event). Fields named like secrets (`password`, `secret`, `token`, `connection`, …) are stored as `[redacted]`. Sign-in names the admin explicitly, since there is no session yet. Every list operation in the contract now declares `422` (bad `limit`/`cursor`/filter), which the server already answered | Accepted | P8-09, P8-02 |
| D-100 | 2026-12-02 | Webhook events are `deliver-webhook` jobs with `customerId` null (so they never block a customer's one-active-job rule), queued in the change's transaction. SSRF: URLs must be https without credentials; private, loopback, link-local, CGNAT and multicast addresses are refused when stored and again after DNS on every delivery; redirects are not followed. Known gap: DNS is checked before the fetch, so a rebinding host could switch between the two; pinning the resolved address comes with the worker (P8-11) | Accepted | P8-09, P8-11 |
| D-101 | 2026-12-02 | Customer database `bk_<customerId>` and login `bk_<customerId>_app` (hyphens → underscores). PostgreSQL allows 63 characters and customer IDs may have 63, so a longer name keeps its first characters plus an 8-hex SHA-256 of the full stem: deterministic and still unique. Passwords are 32 random bytes in base64url, redrawn until they have lower, upper case and digits, so SQL Server's policy accepts them | Accepted | P8-10 |
| D-102 | 2026-12-02 | PostgreSQL driver works with a least-privilege provisioner (`CREATEROLE CREATEDB`, no superuser): after creating the login it runs `GRANT <login> TO current_user`, which PostgreSQL 16+ requires to make the login a database owner and to drop it later. DDL takes no bind parameters, so identifiers and the password are quoted in the driver (backslashes refused). SQL Server passes names as parameters and quotes them server-side with `QUOTENAME`. The password reaches the server in the DDL text, so statement logging on the database server must stay off for these sessions | Accepted | P8-10 |
| D-103 | 2026-12-02 | The database-server admin API (`list/create/update/deleteDatabaseServer`, in the contract since P8-02 but in no task) ships with P8-10, since registering a server needs a driver to test its admin connection. Delete is refused while any customer database row (dropped ones included, for history) or a product's `defaultServerId` points at the server. The backup hook is a function the host passes to `createDrivers({ backup })`; it runs before every drop and a failure stops the drop. Driver unit tests use fake sessions; real connections are tested in `drivers.integration.test.ts` (PostgreSQL in CI on the existing service, SQL Server locally only, since its image is large) | Accepted | P8-10 |
| D-104 | 2026-12-02 | One job worker design for every job kind: workers claim due jobs with `FOR UPDATE SKIP LOCKED` (any number can share the queue) and run them one at a time; a `running` job whose worker has been silent for 15 min goes back to the queue. Each step is saved on the job row as it starts and ends, and every save checks the job is still `running`, so a cancel stops the worker before its next step. A failed step requeues the job with backoff 30 s × 2ⁿ (max 15 min); after 5 attempts, or at once for a configuration error (`PermanentError`: no database server, engine mismatch, webhook runner without `PUBLIC_URL`), the job fails, the customer becomes `failed` and `provisioning.failed` is sent. A crash outside the step bookkeeping requeues the job after 60 s | Accepted | P8-11 |
| D-105 | 2026-12-02 | Command migration runners run without a shell and get a clean environment: `DATABASE_URL`, `BRANDKIT_CUSTOMER_ID`, `BRANDKIT_RELEASE`, `BRANDKIT_SEED` (seed run only) plus PATH, HOME, LANG, TZ and the Windows temp/root variables, so no control-plane secret reaches the product's code. `${NAME}` in argv is replaced for those variables only. The connection string and its password are redacted from output; the last 64 kB is kept on the step; the command is killed at `timeoutSeconds` (default 600). Webhook runners never receive the connection: they get a one-time link valid 5 min, used once, stored as a SHA-256 hash, and the target passes the same SSRF check as webhooks | Accepted | P8-11 |
| D-106 | 2026-12-02 | Contract change: `MigrationRunner` gains `seed: boolean` (default false). When true, provisioning runs the same runner a second time with `BRANDKIT_SEED=1` (`seed: true` in the webhook body); the product decides what seeding means. The release passed is the job's release, else the product's `currentRelease`, else `initial` | Accepted | P8-11 |
| D-107 | 2026-12-02 | The purge of deleted customers (`delete` jobs queued at the end of the grace period by P8-06) is done by the P8-11 worker: drop the database through the driver (backup hook first), or only mark it dropped for a bring-your-own database, then mark the customer `deleted`, its domains deleted, audit `customer.purge` and send `customer.deleted`. A customer no longer `deleting` (restored meanwhile) skips the purge | Accepted | P8-11 |
| D-108 | 2026-12-02 | Jobs are created with the app clock (`runAfter`, `createdAt`), not the database's `now()`, so the claim query and tests agree on time. `newId` is monotonic within one millisecond (ULID-style increment, last entropy kept per timestamp, 256 entries max), so jobs created in the same millisecond still sort in creation order | Accepted | P8-11 |
| D-109 | 2026-12-02 | Fleet migrations create every child up front, in the start request's transaction, as `paused` (= waiting for its batch), so progress and per-customer status are visible at once and the one-open-job-per-customer index reserves each customer for the run. Start is refused (409) when a fleet run of the product is open (the product row is locked while checking) or when a chosen customer has an open job (the first 20 are named); `customerIds` that are unknown or not active/suspended are 422 issues per index | Accepted | P8-12 |
| D-110 | 2026-12-02 | Batches roll: each look at the parent (every 5 s) queues the oldest waiting children until `batchSize` are queued or running, rather than waiting for a whole batch to finish. Once `maxFailures` children have failed the parent pauses and queues nothing more (children already running finish). With nothing left, the parent ends `succeeded`, or `failed` when some children failed under the limit, and sends `migration.finished` with `{ job: { id, productId, release, status }, children: { total, succeeded, failed, cancelled } }`. Each child keeps the normal retries (5 attempts with backoff) before it counts as failed | Accepted | P8-12 |
| D-111 | 2026-12-02 | Resuming a fleet job puts its failed children back to waiting (attempts reset) and requeues the parent; cancelling it cancels its waiting and queued children at once and its running child after the current step. In the jobs API, waiting children count as `queued` | Accepted | P8-12 |
| D-112 | 2026-12-02 | A `migrate` child skips (succeeds) when its customer is no longer active or suspended, or when the database already records the release; a missing or dropped database fails it at once. A fleet run does **not** change the product's `currentRelease`: the owner sets it, so a late run of an older release cannot roll new customers back | Accepted | P8-12 |
| D-113 | 2026-12-02 | Every deployment bundle (admin download or one-time link) creates a **new** service token (`runtime:resolve` + `runtime:connection`, label `bundle <time>`) on the customer's dedicated instance, which the first bundle creates. Earlier bundle tokens are not revoked, so a running deployment keeps working until its redeploy; the owner revokes old ones in the instances API. Bundles are made for active or suspended customers that are dedicated or have an open switch to dedicated, with a database, and need `PUBLIC_URL` (now also passed to `serve`); `compose.yaml` is included only when the product has a template, and then needs `currentRelease` | Accepted | P8-13 |
| D-114 | 2026-12-02 | The bundle is a zip written with Node's own `zlib` (deflate + `crc32`, no dependency); files are `-rw-------`. `.env` values are single-quoted (literal for Docker Compose) or, when they contain `'`, double-quoted with `\` and `"` escaped | Accepted | P8-13 |
| D-115 | 2026-12-02 | `request-deployment` (last provisioning step for dedicated customers, first step of a switch to dedicated) first checks a bundle can be made (a missing setting fails the job at once), then stores a one-time `bundle` link (10 min) and queues `deployment.requested` `{ customer: { id }, release, bundleUrl, expiresAt }` in one transaction. The one-time download builds the bundle in the same transaction that uses the link, so a bundle that cannot be built leaves the link unused (answer `404`, as the contract allows nothing else). A delivery delayed past 10 minutes needs the admin download | Accepted | P8-13 |
| D-116 | 2026-12-02 | `switch-hosting` to dedicated waits for a heartbeat with `health: ok` from the customer's dedicated instance **sent after the job was created**, checking every 30 s for at most 24 h (then the job fails; resume restarts the wait). Waiting is a new step result `{ wait, retryAfterMs }`: the job is requeued without using an attempt. `switch` then sets `hosting` (audit `customer.hosting-switch`, event `customer.updated`); a failed or cancelled switch leaves the mode unchanged. To shared is `switch` only; the dedicated instance and its tokens stay until the owner deletes them. Moving DNS is the owner's job | Accepted | P8-13 |
| D-117 | 2026-12-02 | `suspend` and `rotate-connection` jobs still have no handler (nothing creates them yet); the worker test that checks unhandled kinds stay queued now uses `suspend` | Accepted | P8-13 |
| D-118 | 2026-12-02 | `@brandkit/platform` (MIT, ESM only, no Node-only APIs: global `fetch`, so it also runs on edge runtimes) caches resolutions per hostname and per customer ID, never per request: 30 s fresh, then `If-None-Match` revalidation, then 10 min stale-if-error on network errors, `429` and `5xx`. Unknown customers (`404 BK_P_CUSTOMER_NOT_FOUND`) are cached as `null` for 30 s. `401`/`403` always throw, so a revoked token stops working at once. Concurrent calls for one key share a request; at most 10 000 entries (least recently stored dropped). Resolving a hostname also fills the by-ID entry, so `platformBrandSource` costs one request per new tenant | Accepted | P8-14 |
| D-119 | 2026-12-02 | Connections are reused for 5 minutes (inside the 10-minute overlap of a password rotation, PLATFORM.md §7.4) and kept for 10 more minutes while the control plane is down or busy; any other error (`404`, `409` not active, `401`, `403`) drops them at once. Errors never contain the connection string | Accepted | P8-14 |
| D-120 | 2026-12-02 | `createPoolCache` is driver-agnostic (`open(connection)` / `close(pool)`), one pool per customer and `connectionVersion`; a new version opens a new pool and closes the old one after 60 s so running queries finish; a pool that fails to open is not kept | Accepted | P8-14 |
| D-121 | 2026-12-02 | The "`loadBrand` for `@brandkit/next`" is `platformBrandSource(client)` → `{ resolveTenant, loadBrand }`, passed to `createBrandResolver`; `@brandkit/platform` does not depend on `next`. The module guard is `requireModule` / `hasModule` on the resolution already in hand (D-91), plus `requireActive` | Accepted | P8-14 |
| D-122 | 2026-12-02 | The .NET SDK mirrors `@brandkit/platform` (D-118…D-120) rather than inventing new rules: same cache times, same single-flight, same "never hide 401/403", same error codes on `PlatformException`; one singleton `IPlatformClient` per app, `HttpClient` from `IHttpClientFactory` (named `BrandKit.Platform`) with the timeout applied per request | Accepted | P8-15 |
| D-123 | 2026-12-02 | The tenant middleware answers before the endpoint runs: `404` `BK_P_CUSTOMER_NOT_FOUND`, `403` `BK_P_CUSTOMER_NOT_ACTIVE` (unless `RequireActive = false`, for a branded suspended page), `403` `BK_P_FORBIDDEN` with `module` for a missing `[RequireModule]`, `503` + `Retry-After` when the control plane is unreachable with nothing cached. Module checks read endpoint metadata, so attributes on MVC actions and minimal API handlers and the `.RequireModule()` convention all work; `WithoutTenant()` skips health checks and webhooks | Accepted | P8-15 |
| D-124 | 2026-12-02 | EF Core lives in its own package `BrandKit.Platform.EntityFrameworkCore` (the core needs only ASP.NET Core). `AddTenantDbContext<T>((connection, options) => …)` builds a scoped context from the request's `RuntimeConnection` and makes the middleware load the connection first, so the context is built synchronously; the provider (`UseNpgsql`/`UseSqlServer`) is the app's choice. ADO.NET pools by connection string, so a password rotation opens a new pool without a pool cache | Accepted | P8-15 |
| D-125 | 2026-12-02 | Dedicated deployments set `CustomerId` (+ optional `DatabaseUrl` from the bundle): the customer is resolved by ID, and the connection comes from `DatabaseUrl` with no control plane call. The .NET SDK stays on SDK 9.0 (D-93); moving tests to Microsoft.Testing.Platform waits for the move to .NET 10 | Accepted | P8-15 |
| D-126 | 2026-12-02 | The "any stack" guide documents what the platform does today: a zero-code dedicated deployment picks up plan, module and brand changes when it is redeployed with a fresh bundle (the owner downloads it); the platform sends `deployment.requested` only on provisioning and on a switch to dedicated. Automatic redeploy on change (PLATFORM.md §4 "the platform triggers it") is not built; deployments that need live changes call `GET /v1/runtime/customers/{id}` with their bundle token | Accepted | P8-16 |

---

## 20. Progress log

Newest first.

| Date | Phase | Done | Next |
|---|---|---|---|
| 2026-12-02 | P8 | PR #38 merged (`5b13e03`, admin merge during the GitHub Actions outage at the owner's request; `enforce_admins` restored right after): P8-15 ✅ (110/145). Done locally, not committed: P8-16 "any stack" guide on the docs site (D-126); its Python snippets pass against a live control plane. `pnpm check` green | Open the PR for P8-16 · then P8-17 control panel |
| 2026-12-02 | P8 | PR #37 merged (`baa2bf4`, after the GitHub Actions outage): P8-14 ✅ (109/145). Done locally, not committed: P8-15 .NET SDK — `PlatformClient` with the TS SDK's caching, `UseBrandKitTenant()` middleware, `ITenantContext`, `[RequireModule]`, `BrandKit.Platform.EntityFrameworkCore` (D-122…D-125). `dotnet format`, Release build (0 warnings) and 40/40 tests pass; `pnpm check` green | Open the PR for P8-15 · then P8-16 |
| 2026-12-02 | P8 | PR #36 merged (`e2da643`): P8-13 ✅ (108/145). Done locally, not committed: P8-14 TypeScript SDK `@brandkit/platform` — cached runtime client, pool cache, module/status guards, brand source for `@brandkit/next` (D-118…D-121); tested against the real runtime API. `pnpm check` green (42/42 tasks, package checks incl. the new 2.5 kB budget) | Open the PR for P8-14 · then P8-15 .NET SDK |
| 2026-12-02 | P8 | PR #35 merged (`d6f26f2`): P8-12 ✅ (107/145). Done locally, not committed: P8-13 dedicated mode — deployment bundles (admin + one-time link), `deployment.requested` on dedicated provisioning, `switch-hosting` job with heartbeat wait (D-113…D-117). `pnpm check` green (control plane 316 tests, 90.0% branches). Not yet run on the live local stack | Open the PR for P8-13 · then P8-14 TypeScript SDK |
| 2026-12-02 | P8 | Done locally, not committed: P8-12 fleet migrations — start route, `fleet-migrate` coordinator and `migrate` child jobs, resume/cancel cascade in the jobs API, `migration.finished` webhook (D-109…D-112). `pnpm check` green (control plane 302 tests, 90.2% branches). Not yet run on the live local stack | Open the PR for P8-12 · then P8-13 dedicated mode / hosting switch |
| 2026-12-02 | P8 | PR #33 merged (`37ce307`): SQL Server driver fix; tracker and control-plane README brought up to date for a handover (worker status, how to run the real-database driver tests and a live provisioning run) | P8-12 fleet migrations |
| 2026-12-02 | P8 | PR #32 merged (`0f287c9`): P8-11 ✅ (106/145). First SQL Server driver run on a real server: create and drop failed (`Incorrect syntax near 'quotename'`, since `exec(...)` takes only variables and literals); fixed locally by building each statement in a variable, unit test now refuses `exec(` with a function call. All 6 driver tests pass on real PostgreSQL and SQL Server | Open the fix PR · then P8-12 fleet migrations |
| 2026-12-02 | P8 | PR #31 merged (`0f2c6f7`): P8-10 ✅ (105/145). Done locally, not committed: P8-11 provisioning jobs — the job worker (`worker` command), provision and purge steps, command and webhook migration runners, one-time connection links, jobs API (list, detail, resume, cancel), `seed` contract field (D-104…D-108). `pnpm check` green (control plane 97.3% statements, 90.0% branches). Live run on the local stack: customer provisioned on a real PostgreSQL server through a real command runner (migrate + seed), then suspended, deleted and purged (database and login dropped) | Open the PR · then P8-12 fleet migrations |
| 2026-12-02 | P8 | PR #30 merged (`e703df3`): P8-08, P8-09 ✅ (104/145). Done locally, not committed: P8-10 database drivers (PostgreSQL and SQL Server behind one interface, idempotent create/drop, health, backup hook; D-101…D-103) and the database-server admin API. `pnpm check` green (control plane 98.5% statements, 93.3% branches); PostgreSQL driver passes on a real server with a superuser and with a `CREATEROLE CREATEDB` provisioner; live API run: wrong admin password → 422, right one → 201. SQL Server driver unit-tested only so far (image still downloading) | Run the SQL Server driver test on a real server · open the PR · then P8-11 provisioning jobs |
| 2026-12-02 | P8 | PR #29 merged (`fefddd5`): P8-05…P8-07 ✅ (102/145). Done locally, not committed: P8-08 runtime API (instances, service tokens, resolve by host/ID with `ETag`/304, connection, heartbeat, per-token rate limit; D-97, D-98) and P8-09 audit log on every admin write + signed webhooks with SSRF checks (D-99, D-100); contract: `422` on all list operations. `pnpm check` green (control plane 98.5% statements, 93.2% branches); real-Postgres integration test and a live smoke run (resolve → 304, connection, heartbeat, private webhook refused, suspend → queued delivery job, redacted audit, revoked token → 401) pass | Open the PR for P8-08 + P8-09 · then P8-10 database drivers, P8-11 job worker |
| 2026-12-02 | P8 | PR #28 merged (`2a4d3e0`): `dotnet` job green with SDK 9.0 (D-93). Done locally, not committed: P8-05 secrets (AES-256-GCM, `rotate-secrets`, write-only bring-your-own connection), P8-06 admin API (24 routes), P8-07 admin auth (argon2id, sessions, CSRF, rate limit, admins, `create-admin`); contract fix for `Product`/`Plan` (D-94); D-95, D-96. Control plane: 154 tests (98% lines), every response validated against `openapi.json`; real-Postgres integration test and a live smoke run (sign-in → product → plan → customer → bring-your-own database; only ciphertext in the table; no CSRF header → 403); `pnpm check` 38/38 | PR for P8-05…P8-07 · P8-08 runtime API · P8-09 audit log + webhooks · owner: Q-12 |
| 2026-12-02 | P8 | PR #27 merged (`998618f`): P8-03, P8-04, P8-21 ✅ (99/145). Its new `dotnet` job (not required) failed on the runner's .NET 10 SDK; fix: `global.json` pins SDK 9.0 (D-93), passes locally (format, Release build 0 warnings, 2/2 tests) | Watch the `dotnet` job on the fix PR · P8-05 secrets · P8-06 admin API · P8-07 admin auth · owner: Q-12 |
| 2026-12-01 | P8 | PR #26 merged (`08af696`): P8-01, P8-02 ✅ (96/145). Written locally: P8-03 layout (`apps/control-plane`, `sdks/dotnet`, CI Postgres service + `dotnet` job; D-92), P8-04 control-plane schema (14 tables, database-enforced rules, append-only audit trigger, drift test), P8-21 local stack (`compose.platform.yaml`, `pnpm platform:dev`). Fixed two outage bugs found live (pool timeout, idle-client crash). `pnpm check` 38/38 tasks incl. the real-Postgres test; `dotnet test` 2/2. Not committed | Open the PR · P8-05 secrets · P8-06 admin API · P8-07 admin auth · owner: Q-12 |
| 2026-12-01 | P8 | PR #25 merged (`4824a2b`, Phase 8 plan). Written locally: P8-01 `docs/planning/PLATFORM.md` (domain model, lifecycle, hosting modes, provisioning, migrations, security model, errors; Q-08…Q-11 closed, D-89 accepted, D-91) and P8-02 `@brandkit/platform-contract` (OpenAPI 3.1, 57 operations, brand schema inlined from core; 20 contract tests; in `check:packages`). `pnpm check` 34/34 tasks. Not committed | Owner: Q-12 license · open the PR · P8-03 repo layout + P8-21 local stack · P8-04 control-plane schema |
| 2026-12-01 | P8 | PR #24 merged (`b35250f`): P6-01, P6-02, P6-14 ✅ (94/119); GitHub Pages enabled, docs live at https://abdulsalambirawi00.github.io/brandkit/. **Scope change (D-86…D-90):** the owner wants one product sold to many customers with a database each, shared or dedicated hosting per customer, any backend, and a control panel. Added Phase 8 (P8-01…P8-26, ≈ 77 h), §4.5, §5.5, M8a/M8b/M8, RK-11…RK-15, Q-08…Q-12; Phase 6 paused; release moved to 2027-02-28 (94/145) | P8-01 platform spec (answers Q-08…Q-12) · P8-02 OpenAPI contract · P8-03 repo layout |
| 2026-12-01 | P6 | PR #23 merged (`d821302`): P5-03…P5-07 ✅, all six CI jobs green (91/119); Phase 5 done except stretch P5-08. Written locally: `BrandLogin` dark logo via `BrandLogo` (D-84, 2 new tests); docs site `@brandkit/docs` (VitePress 1.6.4) with home, Getting started (P6-02), error codes (P6-14, tested against the code), existing deployment and tokens pages; Pages deploy workflow (D-85). `pnpm check` 30/30 tasks (docs build included, no dead links); e2e 50 + 53 pass. Not committed | Open the PR; enable GitHub Pages (Source: GitHub Actions) so `docs.yml` can deploy; then P6-03…P6-09 guides |
| 2026-12-01 | P5 | PR #22 merged (`394e883`): P5-01, P5-02 ✅ (86/119). Flagship written locally (P5-03…P5-07): `examples/multi-tenant-saas` with Acme Finance, Nova Pay (dark default, top bar) and Orbit Bank (Arabic RTL), feature-gated payments/cards/analytics (404 + "backend enforces"), `<BrandKitDevtools />` (dev only), `@brandkit/themes/tailwind.css` (D-82, D-83). Flagship Playwright: 53 tests pass twice from a cold dev server (21 tenant/module/Tailwind/devtools/hydration + 32 axe with 0 violations of any impact); `pnpm check` 29/29 tasks; tarball smoke builds all 3 examples. Not committed | Open the PR; follow-ups: dark logo in `BrandLogin`, GIF in P6-12; then stretch P5-08 or Pages Router P4-10/P4-12 |
| 2026-12-01 | P5 | PR #21 merged (`b2a2a2d`): P5-15 ✅, `next 15` green on its first CI run; the React 18/19 × Next 15/16 matrix is complete. Written locally: `@brandkit/themes` (3 presets + `withColors`, AA contrast in both modes) and `@brandkit/ui` (`BrandButton`, `BrandCard`, `BrandLoginShell`, one `:where()` stylesheet); both examples use them, the Vite example adds a `studio` brand on `modernTheme`; publint, attw, size budgets, tarball smoke and 50 e2e tests pass (D-81). Not committed | PR for this batch · flagship P5-03…P5-07 · Pages Router · P0-04 |
| 2026-12-01 | P5 | PR #20 merged (`aeb9d46`): P5-09…P5-14 ✅, all five CI jobs green (the new `examples from tarballs` job first caught Turbopack refusing a tsconfig `extends` outside the project root; fixed in the PR). Next 15 for P5-15 written locally: CI job `next 15`; on 15.5.29 the 80 next tests, 50 Playwright tests and `next build` pass after adding `src/css.d.ts` (D-80). Not committed | PR for this batch · `@brandkit/themes` + `@brandkit/ui` (P5-01, P5-02) · flagship · Pages Router · P0-04 |
| 2026-12-01 | P5 | PR #19 merged (gap fixes, `fe1aad6`), `react 18` CI job green on first run. Quality gates written locally (P5-09…P5-14): type tests and export-surface snapshots in every package; `pnpm check:packages` (publint, attw, no Zod in core root, size budgets, tree-shaking; D-78); core root cut from 6.54 to 5.84 kB gzip with pure annotations; axe on 24 page/mode combinations, 0 violations; tarball smoke for both examples with npm (D-79); CI jobs `examples from tarballs`. Not committed | PR for this batch · Next 15 in P5-15 · `@brandkit/ui` + themes · flagship · Pages Router · P0-04 |
| 2026-12-01 | P4/P5 | PR #18 merged (P4-15): **M4 met**; M0 ticked. Gap fixes written locally: system-mode hydration (server snapshot, root scope writes live OS mode, `data-bk-mode="system"` container CSS, color-scheme client hint; D-76), CI job `react 18` (P5-15 part; 107 tests pass on React 18.3.1; D-77); 364 core + 107 react + 77 next tests, 26 e2e, `pnpm check` green. Not committed | PR for this batch · quality checks P5-09 … P5-14 · `@brandkit/ui` + themes · Pages Router · P0-04 (spec file or close) |
| 2026-12-01 | P4 | PR #17 merged (P4-06, P4-09, P4-16, `createBrandProxy`). Written locally: Playwright e2e for the Next example, 25 tests (P4-15), CI job `e2e (playwright)`; fixed a hydration mismatch it found (`BrandLogo` under `system`, D-74) and a duplicate `next` install (D-75); M4 gates met locally; 363 core + 104 react + 75 next tests, `pnpm check` green. Not committed | PR for this batch → M4 ✅ · stretch P4-10, P4-12 (Pages Router) · Phase 5 · React 18 test run |
| 2026-12-01 | P4 | PR #16 merged (P4-01 … P4-05, P4-07, P4-08, P4-11, P4-13, P4-14). Written locally: layout helpers `getInitialMode` / `getBrandHtmlProps` (P4-06), `createBrandProxy` (P4-07 follow-up), `examples/next-app-router` checked in the browser on four hosts (P4-09), `docs/deployment.md` (P4-16); 363 core + 102 react + 75 next tests, `pnpm check` green. Not committed | PR for this batch · P4-15 Playwright (SSR HTML, hydration, dark cookie) → M4 · stretch P4-10, P4-12 · React 18 test run |
| 2026-12-01 | P4 | PR #15 merged (P3-12, P3-13): **M3 met**, Phase 3 done. Written locally: `@brandkit/next` with `./server` and `./client` (P4-01), `createBrandResolver` (P4-02), hostname helpers (P4-03, P4-04), `BrandStyles` / `BrandModeScript` (P4-05), proxy header recipe (P4-07), metadata + viewport (P4-08), 400-request concurrency test (P4-11), module-state test (P4-13), unknown-tenant and loader tests (P4-14); 363 core + 102 react + 64 next tests, `pnpm check` green. Not committed | PR for this batch · P4-06 layout pattern + P4-09 Next example · P4-15 Playwright · P4-16 deployment doc · stretch P4-10, P4-12 |
| 2026-11-30 | P3 | PR #14 merged (P3-04, P3-08, P3-10, P3-11). Written locally: playground with a different layout, navigation and login per tenant (P3-12) and the orbit RTL check (P3-13); provider now follows the brand's default mode (D-63); M3 gates met locally; 102 react tests, `pnpm check` green. Not committed | PR for this batch → M3 ✅ · React 18 test run · P0-04 spec file · Phase 4 (Next.js) |
| 2026-11-30 | P3 | PR #13 merged (P3-01 … P3-03, P3-05 … P3-07, P3-09). Written locally: layout shell with header/sidebar/footer and collapsible sidebar (P3-04, P3-10), login frame (P3-08), their tests (P3-11); 363 core + 100 react tests. Not committed | PR for this batch · P3-12 playground + P3-13 RTL check → M3 · React 18 test run |
| 2026-11-29 | P3 | PR #12 merged (P2-13, P2-14): **M2 met**, Phase 2 done. Written locally: `BrandLogo`, `BrandImage`, `BrandText`, `Feature`, `BrandNavigation` with icon map, `useBrandHead` + core head helpers (P3-01 … P3-03, P3-05 … P3-07, P3-09); Vite example uses them, checked in the browser; 358 core + 84 react tests. Not committed | PR for this batch · P3-04 layout, P3-08 login, P3-10 a11y, P3-11 … P3-13 · React 18 test run |
| 2026-11-29 | P2 | PR #11 merged (P2-06, P2-07, P2-12, P2-15, P2-16; `persistMode` part of P2-14). Written locally: `examples/react-vite` with the no-flash head script (P2-13, rest of P2-14); verified live: brand and mode switching, RTL, system mode following the OS, correct first paint after reload. M2 gates met locally. Not committed | PR for this batch → M2 ✅ · React 18 test run · Phase 3 (headless UI components) starts Dec 14 |
| 2026-11-29 | P2 | PR #10 merged (P2-01 … P2-05, P2-08 … P2-11). Written locally: `<BrandScope>` + `useBrandScopeProps` (P2-06, P2-07), per-hook rerender tests (P2-12), `persistMode` cookie (P2-14), `Register` typing (P2-15), `@brandkit/react/testing` (P2-16); 352 core + 64 react tests. Not committed | PR for this batch · P2-13 Vite example with no-flash script → M2 · React 18 test run |
| 2026-11-29 | P2 | PR #9 merged (P1-22, P1-23, P1-30, P1-31): **M1 met**, Phase 1 done. Written locally: `@brandkit/react` package with `BrandProvider`, split contexts, `setBrand`/`setMode`, system mode, root scope CSS and attributes, seven hooks, StrictMode tests (P2-01 … P2-05, P2-08 … P2-11); 352 core + 46 react tests. Not committed | PR for this batch · P2-06/07 `BrandScope` + `useBrandScopeProps` · P2-12 … P2-16 (rerender tests, Vite example, `persistMode`, `Register`, testing helper) · React 18 test run |
| 2026-11-29 | P1 | PR #8 merged (P1-19, P1-20, P1-21, P1-26, P1-29). Written locally: features/navigation (P1-22), `toClientBrand` (P1-23), contrast warnings (P1-30), JSON Schema (P1-31) — last Phase 1 tasks; M1 gates met locally; 352 tests. Not committed | PR for this batch → M1 ✅ · P0-04 spec file · Phase 2 (`@brandkit/react`) starts Dec 7 |
| 2026-11-29 | P1 | PR #7 merged (P1-13, P1-14, P1-16, P1-17, P1-24, P1-28). Written locally: color parser + contrast (P1-29), tokens (P1-19), CSS + mode script (P1-20, P1-21), tests (P1-26); 323 tests, `pnpm check` green. Not committed | PR for this batch · P1-22 features/nav · P1-23 `toClientBrand` · P1-30 contrast warnings · P1-31 JSON Schema → M1 |
| 2026-11-29 | P1 | PR #6 merged (P1-11, P1-12, P1-27). Written locally: `defineBrand`/`defineBrandRegistry` (P1-13, P1-14), `resolveBrand` + memo/freeze (P1-16, P1-17), tests (P1-24), fixtures (P1-28); 245 tests, `pnpm check` green. Not committed | PR for this batch · P1-19 tokens · P1-29 color parser · P1-22 features/nav · P1-23 `toClientBrand` |
| 2026-11-29 | P1 | PR #5 merged (P1-10, P1-15, P1-25). Written locally: value policies + `validate*` (P1-11), errors and codes (P1-12), tests (P1-27); 214 tests, `pnpm check` green; Zod only in `dist/validate.js`. Not committed | PR for P1-11/12/27 · P1-13 `defineBrand` · P1-14 registry checks · P1-16 resolve |
| 2026-11-29 | P1 | PR #4 merged (P1-09, P1-18). Written locally: Zod schemas (P1-10), `mergeBrandConfig` (P1-15) + tests (P1-25); `pnpm check` green, 41 tests, 100% coverage; root entry has no Zod. Not committed | PR for P1-10/15/25 · P1-11 validators · P1-12 errors · P1-13/14 registry |
| 2026-11-29 | P1 | P1-09 types + P1-18 token contract written locally; `pnpm check` green (13 tests, 100% coverage). Not committed | PR for P1-09 + P1-18 · P1-10 Zod schemas · P1-15 merge |
| 2026-11-29 | P1 | PR #2 merged (`2387474`): Phase 1A complete (P1-01 … P1-08), first CI run green on Node 24 + 26; both checks now required on `main` (D-30) | P1-09 types · P1-18 token contract doc · add spec (P0-04) |
| 2026-11-29 | P1 | Phase 1A scaffold done locally (P1-02 … P1-08): tsconfig, Turborepo, ESLint/Prettier/EditorConfig, Vitest + coverage, tsup template, CI workflow, `@brandkit/core` with two entries. `pnpm check` green locally. Not committed | PR for 1A → first CI run → make CI a required check · P1-09 types |
| 2026-11-29 | P0 | Bootstrap commit `1ca7bf1` pushed to `main`; `main` protected (D-27). P0-03 + P0-05 done | Add spec (P0-04) · P1-02 tsconfig · P1-03 turbo · P1-07 CI, then add it as a required check |
| 2026-11-29 | P0 | Created public GitHub repo `AbdulsalamBirawi00/brandkit`; local folder linked as `origin`; MIT LICENSE added | First commit + push · branch protection · add spec (P0-04) |
| 2026-11-28 | P0 | npm org + GitHub repo created (P0-02). Local repo at `~/Desktop/brandkit`: plan in `docs/planning/`, `.nvmrc` 26, pnpm 11.25.0 pinned, workspace + root scripts; `pnpm install` and all root scripts run clean (no packages yet) | Link remote + first commit (P0-03) · add spec (P0-04) · P1-02 tsconfig · P1-03 turbo |
| 2026-11-26 | P0 | Plan v2: 22 gaps resolved, 14 additions accepted; final types, API and token contract written; npm names checked (404 = unpublished) | P0-02 create npm org · P0-03 create repo · P1-01 scaffold |
| 2026-11-26 | P0 | Plan v1 created from spec (20 gaps identified) | — |

---

## 21. Engineering rules

1. Dependencies one-directional (§5.2). No cycles.
2. `core` is framework-independent — no React, Next, DOM.
3. Separate browser and server entry points (`server-only` in the Next server entry).
4. **Never** keep tenant state in a mutable module-level variable.
5. UI flags and navigation visibility are **never** authorization.
6. Never serialize secrets into client brand config; always go through `toClientBrand`.
7. Validate all external configuration at runtime; hostnames, tenant IDs and loaded config are untrusted.
8. Small, composable APIs; headless first, styled optional.
9. Serializable configuration only; never execute tenant-provided code.
10. Don't force a UI framework or styling system.
11. Shipped styles use CSS logical properties (RTL-safe).
12. Test real consumer apps (packed tarballs), not only isolated functions.
13. Semantic versioning; every public change has a changeset.
14. Customer database credentials never leave the server side: encrypted at rest, write-only in the admin API, readable only with scoped runtime service tokens, never logged.
15. The platform's only cross-technology contract is the OpenAPI file; SDKs follow it and never add behavior the HTTP API lacks.
16. Never resolve one customer's request with another customer's connection: pools and caches are keyed by customer ID + connection version.

---

## 22. Handoff

To continue in another account, another chat, or with a teammate:

1. Provide **this file** + `BrandKit_Full_Project_Specification.md` (+ the repo URL once it exists).
2. Paste:

> I'm building **BrandKit**, an open-source white-label engine for React/Next.js. Attached are the original spec and `PROJECT_PLAN.md` (v2). The plan is the source of truth — where it differs from the spec, the plan wins (resolved gaps §6, additions §7, final types §8, API §9, token contract §10).
> Read both. Then: (1) state the current phase/week and progress from the header and §20; (2) list the next 3 unfinished tasks by ID in dependency order; (3) flag any open questions (§18) blocking them. Follow the rules in §21. When we finish work, update the plan (task status, header, progress log, decision log).

3. Repo quick start (once scaffolded):

```bash
pnpm install
pnpm build
pnpm test
pnpm --filter react-vite dev
pnpm --filter multi-tenant-saas dev   # open acme.localhost:3000, nova.localhost:3000, orbit.localhost:3000
```

---

## 23. Glossary

| Term | Meaning |
|---|---|
| Brand | Full presentation config for one tenant/product identity |
| Tenant | A customer/company served by the host app; maps to a brand ID |
| Registry | `{ defaultBrand, brands }` — all known brands |
| Resolved brand | Brand after applying its `extends` chain; has `lineage`, no `extends` |
| Mode preference / resolved mode | `light \| dark \| system` chosen vs `light \| dark` actually applied |
| Token | Named design value emitted as a CSS custom property `--bk-*` |
| On-color | Text/icon color readable on top of a brand color (`--bk-color-on-primary`) |
| Root / container scope | Variables on `<html>` vs on one element subtree |
| Feature flag | Presentation-only toggle; never a permission |
| Headless component | Supplies structure, behavior and data; the host app supplies styling |
| Host app | The developer's application that consumes BrandKit |
| Lineage | Ordered list of brand IDs a resolved brand inherits from |
| Customer (platform) | One buyer of the product: a tenant with its own database, brand, modules, plan and hosting mode |
| Control plane | The platform service and database that know every customer; serves the admin and runtime APIs |
| Control panel | The web app where the owner manages customers through the admin API |
| Shared / dedicated hosting | One product deployment for many customers, vs. a deployment of its own for one customer |
| Provisioning | Creating a customer's database and login, running the product's migrations and seed |
| Fleet migration | Running the product's migration on every customer database |
