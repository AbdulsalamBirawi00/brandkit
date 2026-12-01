# BrandKit Platform — specification (P8-01)

> Status: **v1, 2026-12-01.** Source of truth for Phase 8 together with `PROJECT_PLAN.md` (§4.5, §5.5, Phase 8).
> Where this file and the plan disagree on platform design, this file wins; the plan wins on scope and schedule.
> The HTTP contract itself is `packages/platform-contract/openapi.yaml` (P8-02); this file explains it.

## 1. What the platform is for

The owner builds **one product** (the running example is a POS) and sells it to **many customers**. Every customer:

- gets **its own database** (never shared tables, never shared schemas; D-87);
- has its own **brand** (a BrandKit brand config: logo, colors, dark theme, fonts, direction, layout, login);
- has its own **modules** (which parts of the product it paid for) and **plan** (limits such as number of branches);
- runs either on the product's **shared** deployment or on a **dedicated** deployment of its own, chosen per customer (D-87);
- is created, changed, suspended and deleted from one **control panel**.

The product can be written in **any technology** (D-88). The only contract between the platform and a product is HTTP (OpenAPI 3.1) and, for dedicated deployments, environment variables.

Out of scope (the product owns these): the product's own users, logins and permissions; its schema and migrations (the platform only *runs* them); billing and payments; backups beyond a hook; Kubernetes or cloud-account automation (Q-09).

## 2. Building blocks

```text
                       ┌────────────────────────── control plane ───────────────────────────┐
 Control panel ─admin─►│ API (Hono)   ·   worker (jobs)   ·   PostgreSQL (its own database)  │
  (Next.js)     API    └───────┬──────────────────────┬──────────────────────┬──────────────┘
                               │ runtime API           │ drivers               │ signed webhooks
                               ▼                       ▼                       ▼
                  product instances            database servers          owner's deploy pipeline
                  (shared or dedicated)        (SQL Server, PostgreSQL)  (dedicated deployments)
```

| Part | Runs where | Job |
|---|---|---|
| **Control plane API** | `apps/control-plane`, one Node process | Admin API for the panel, runtime API for product instances |
| **Worker** | same app, `--worker` mode, 1…n processes | Runs jobs: provisioning, migrations, suspension, deletion, webhooks |
| **Control-plane database** | PostgreSQL 17+ (Q-08) | Products, customers, domains, databases, instances, tokens, jobs, audit |
| **Control panel** | `apps/control-panel`, Next.js App Router | The owner's UI; talks only to the admin API |
| **SDKs** | `packages/platform` (TypeScript), `sdks/dotnet` (.NET 10) | Thin, cached clients of the runtime API; optional |

## 3. Domain model

IDs: customers use the BrandKit brand-ID pattern `^[a-z0-9][a-z0-9-]{0,62}$` so a customer ID **is** its brand ID and a safe hostname label. Every other record uses a prefixed ULID: `prd_`, `pln_`, `srv_`, `ins_`, `tok_`, `job_`, `adm_`, `whk_`, `evt_`.

| Entity | Key fields | Notes |
|---|---|---|
| **Product** | `id`, `name`, `modules` (catalog: `key`, `label`), `migration` (runner, §6.3), `databaseEngine`, `defaultServerId`, `currentRelease` | One control plane can serve several products; the POS is one |
| **Plan** | `id`, `productId`, `name`, `modules[]`, `limits` (`Record<string, number>`) | Limits are opaque numbers the product enforces (`maxBranches: 3`) |
| **Customer** | `id`, `productId`, `name`, `status`, `hosting` (`shared` \| `dedicated`), `planId`, `moduleOverrides` (`{ add[], remove[] }`), `brand` (brand config), `metadata` | Effective modules = plan modules + `add` − `remove`, limited to the product catalog |
| **Domain** | `hostname`, `customerId`, `primary` | Lowercase, unique across the control plane, validated with the same rules as `hostnameMap` |
| **Database server** | `id`, `engine`, `host`, `port`, `adminConnection` (encrypted), `options` | Where the provisioner creates customer databases |
| **Customer database** | `customerId`, `serverId`, `engine`, `name`, `login`, `connection` (encrypted, write-only), `connectionVersion`, `schemaRelease`, `status` | `connectionVersion` increments on every rotation (§7.4) |
| **Instance** | `id`, `productId`, `kind` (`shared` \| `dedicated`), `customerId` (dedicated only), `name`, `lastHeartbeat` (`release`, `health`, `at`) | A running deployment of the product |
| **Service token** | `id`, `instanceId`, `scopes[]`, `hash`, `createdAt`, `lastUsedAt`, `revokedAt` | Format `bkst_<id>_<secret>`; only the SHA-256 of the secret is stored |
| **Admin** | `id`, `email`, `passwordHash` (argon2id), `role` (`owner` \| `support`), `disabledAt` | Panel users (Q-10) |
| **Job** | `id`, `kind`, `customerId?`, `productId`, `status`, `steps[]`, `attempts`, `error?`, `parentId?` | Fleet migrations are a parent job with one child per customer |
| **Webhook** | `id`, `url`, `events[]`, `secret` (encrypted), `active` | HTTPS only |
| **Audit event** | `id`, `at`, `actor` (admin, token or system), `action`, `target`, `changes` (secrets redacted), `ip` | Append-only |

### 3.1 Customer lifecycle

```text
          create
            │
            ▼
     ┌─────────────┐  job fails   ┌────────┐
     │ provisioning│─────────────►│ failed │──retry──┐
     └─────┬───────┘              └────────┘         │
           │ database created + migrated + seeded     │
           ▼                                          │
       ┌────────┐ ◄──────────────────────────────────┘
       │ active │ ◄────── resume ──────┐
       └───┬────┘                      │
           │ suspend            ┌──────┴────┐
           └───────────────────►│ suspended │
                                └─────┬─────┘
                                      │ delete (typed confirmation, owner only)
                                      ▼
                                ┌──────────┐  grace period ends   ┌─────────┐
                                │ deleting │─────────────────────►│ deleted │
                                └──────────┘  backup hook, drop DB └─────────┘
```

- Only `active` customers get a database connection from the runtime API.
- `suspended` customers still resolve (status + brand), so the product can show a branded "account suspended" page.
- `deleting` keeps the database for a grace period (default 30 days, product setting); `resume` is still possible until it ends. `deleted` keeps a tombstone row (ID, name, dates) so the ID and its domains are never silently reused.

## 4. Hosting modes

| | **Shared** | **Dedicated** |
|---|---|---|
| Deployment | One product deployment (1…n instances) serves every shared customer of the product | One deployment per customer |
| Finding the customer | Per request: hostname → runtime API `resolve` (cached) | Fixed at startup: `BRANDKIT_CUSTOMER_ID` |
| Finding its database | Runtime API `connection` (cached, keyed by customer ID + `connectionVersion`) | `DATABASE_URL` env variable |
| Code needed in the product | A middleware: SDK or ~20 lines of HTTP | **None** in zero-code mode; optional SDK for live brand/module changes |
| Token scope | `runtime:resolve`, `runtime:connection` for **shared customers of its product only** | Same scopes, **its own customer only** |
| Brand and module changes | Live (cache TTL) | Live with a token; otherwise on the next deploy (the platform triggers it) |
| Isolation | Separate databases; one process | Separate databases **and** processes |

Switching a customer between modes is a job: provision the dedicated deployment (bundle + webhook), wait for its first healthy heartbeat, then move the domains. The database does not move.

### 4.1 Dedicated deployment bundle

`GET /v1/admin/customers/{id}/deployment-bundle` (owner only, audited, `Cache-Control: no-store`) returns a zip:

| File | Content |
|---|---|
| `.env` | `DATABASE_URL`, `BRANDKIT_CUSTOMER_ID`, `BRANDKIT_MODULES` (comma list), `BRANDKIT_PLAN_LIMITS` (JSON), `BRANDKIT_CONTROL_PLANE_URL`, `BRANDKIT_SERVICE_TOKEN` (new token for this instance) |
| `brand.json` | The customer's client-safe brand config |
| `compose.yaml` | The product's compose template (product setting) filled with the image tag of `currentRelease` |

The deploy **webhook** (`deployment.requested`) never carries secrets: it carries the customer ID, release and a **one-time bundle URL** valid for 10 minutes. The owner's pipeline (GitHub Actions, a VPS script, …) downloads the bundle and deploys it.

## 5. The runtime API (product instances)

Authenticated with `Authorization: Bearer bkst_…`. Every response has an `ETag`; clients send `If-None-Match` and get `304`. `Cache-Control: private, max-age=30`.

| Endpoint | Returns | Scope |
|---|---|---|
| `GET /v1/runtime/resolve?host=pos.acme.com` | `{ customer: { id, name, status, hosting }, brand, modules[], plan: { id, limits } }` | `runtime:resolve` |
| `GET /v1/runtime/customers/{id}` | Same as `resolve`, by ID | `runtime:resolve` |
| `GET /v1/runtime/customers/{id}/connection` | `{ engine, connectionString, connectionVersion }` — only for `active` customers | `runtime:connection` |
| `POST /v1/runtime/heartbeat` | `204`; body `{ release, health: "ok" \| "degraded", details? }` | any runtime scope |

- `resolve` for an unknown hostname: `404` `BK_P_CUSTOMER_NOT_FOUND`. A token may never learn whether a hostname belongs to a customer outside its reach: those also answer `404`.
- `connection` for a customer that is not `active`: `409` `BK_P_CUSTOMER_NOT_ACTIVE`.
- Modules come with `resolve`; products check them from the cached result (no per-check request). The plan's separate "module check endpoint" is dropped (D-91).
- Frontends (for example `@brandkit/next` `loadBrand`) use a token with **only** `runtime:resolve`; only backends hold `runtime:connection`.

### 5.1 How a shared backend uses it (any language)

```text
request ─► host = trusted host header
         ─► cache.get(host) or GET /v1/runtime/resolve?host=…   (30 s, ETag, stale-if-error 10 min)
         ─► status != active → 403 / branded "suspended" page
         ─► pool = pools.get(customer.id + ":" + connectionVersion)
                   or GET …/connection → open pool                (never keyed by host alone)
         ─► handle request with pool; check modules from the cached resolve
```

## 6. Provisioning and migrations

### 6.1 Database drivers

One interface, implemented for **SQL Server** and **PostgreSQL** in 0.1.0 (Q-11):

```ts
interface DatabaseDriver {
  engine: "sqlserver" | "postgres";
  createDatabase(server, { name, login, password }): Promise<void>; // idempotent
  dropDatabase(server, { name, login }): Promise<void>; // idempotent
  connectionString(server, { name, login, password }): string;
  health(connection): Promise<"ok" | "unreachable">;
}
```

- Database name `bk_<customerId>` (hyphens → underscores), login `bk_<customerId>_app` with a 32-byte random password.
- The login gets rights on **its database only** (PostgreSQL: owner of its database, `CONNECT` revoked from `PUBLIC`; SQL Server: contained user or login mapped as `db_owner` of its database only).
- Server admin credentials stay inside the control plane; the product never sees them.

### 6.2 Provisioning job

Steps, each idempotent and recorded on the job, retried with backoff (max 5 attempts):

1. `create-database` (driver)
2. `store-connection` (encrypted, `connectionVersion = 1`)
3. `migrate` — run the product's migration runner with `DATABASE_URL` for this customer (§6.3)
4. `seed` (optional, same runner with `BRANDKIT_SEED=1`)
5. `activate` — status `active`, webhook `customer.activated`
6. dedicated only: `request-deployment` — webhook `deployment.requested` (§4.1)

A failed step leaves the customer `failed` with the error on the job; **retry** resumes from that step.

### 6.3 Migration runner (product setting)

The platform never knows the product's schema (D-88). The product declares how to migrate one database:

| Runner | Setting | Example |
|---|---|---|
| `command` (default) | `argv` array, run without a shell, on the worker host | `["./efbundle", "--connection", "${DATABASE_URL}"]` · `["npx", "prisma", "migrate", "deploy"]` · `["flyway", "migrate"]` |
| `webhook` | HTTPS URL on the owner's side | Control plane POSTs `{ customerId, release, connectionUrl }` where `connectionUrl` is a one-time, 5-minute URL to fetch the connection |

Environment given to the runner: `DATABASE_URL`, `BRANDKIT_CUSTOMER_ID`, `BRANDKIT_RELEASE`. `${VAR}` placeholders are substituted per argument (never through a shell). Exit code `0` = success; output is stored on the job with secrets redacted, truncated to 64 kB.

### 6.4 Fleet migrations

`POST /v1/admin/products/{id}/migrations` with `{ release, batchSize = 10, maxFailures = 1, customerIds? }` creates a parent job and one child per **active or suspended** customer. The worker runs batches; after `maxFailures` failed children it stops the rest (`paused`). The owner can **resume** (retry failed + continue) or **cancel**. Each customer database records `schemaRelease`; the panel shows which customers are on which release. Migrations must be backward compatible with the previous release, because shared instances keep serving during a fleet run (RK-12).

## 7. Security model

### 7.1 Actors and what they may do

| Actor | Authenticates with | May |
|---|---|---|
| Owner (admin) | email + password session | Everything, including database servers, tokens, admins, webhooks, deletion, deployment bundles |
| Support (admin) | email + password session | Read everything except secrets; edit brand, domains, modules, plan; suspend/resume; start provisioning retries. Not: delete customers, manage servers/tokens/admins/webhooks, download bundles, run fleet migrations |
| Shared instance | service token | Resolve and get connections of **shared** customers of **its** product |
| Dedicated instance | service token | Resolve and get the connection of **its** customer |
| Worker | runs inside the control plane | Everything the jobs need |

Nobody reads a stored connection string through the admin API: it is write-only (bring-your-own database) and leaves the control plane only through `runtime:connection`, a deployment bundle or a one-time runner URL.

### 7.2 Admin sessions

- argon2id (memory 64 MiB, t = 3); login rate limit 5 per 15 minutes per email + IP; generic error message.
- Session cookie `bk_session`: `HttpOnly`, `Secure`, `SameSite=Strict`, 12 h absolute, 2 h idle; stored server-side (revocable).
- Unsafe methods require header `X-BK-CSRF` matching the session's token.
- Optimistic concurrency: `PATCH`/`PUT` on customers and products require `If-Match` with the `ETag` from the last read, so two admins never overwrite each other silently (`412` `BK_P_PRECONDITION_FAILED`).
- TOTP and SSO: backlog (B-11).

### 7.3 Secrets at rest

- AES-256-GCM per value, random 96-bit IV, AAD = `table:column:recordId` so a ciphertext cannot be copied to another row.
- Stored as `v1:<keyId>:<iv>:<ciphertext>:<tag>`; keys from `BRANDKIT_SECRET_KEYS` (`keyId=base64key,…`, first one encrypts). `control-plane rotate-secrets` re-encrypts everything with the first key.
- Service-token secrets are hashed (SHA-256, 32-byte random secrets make slow hashing unnecessary).

### 7.4 Rotating a customer's database password

Job `rotate-connection`: create new password → `connectionVersion + 1` → instances pick it up on their next `connection` fetch (pools keyed by version) → after 10 minutes the old password is invalidated. Dedicated zero-code deployments get a new bundle (redeploy).

### 7.5 Threats

| Threat | Mitigation |
|---|---|
| Request served with another customer's database | Pools keyed by customer ID + `connectionVersion`; no module-level "current customer"; 400-request interleaving test (P8-23, RK-14) |
| Stolen service token | Scoped per instance and per product/customer; revocable; `lastUsedAt` visible; dedicated tokens reach one customer only |
| Compromised shared instance | Can reach shared customers of its product (inherent to shared hosting); customers needing more isolation go dedicated |
| Leaked connection strings in logs, errors, audit or panel | Write-only API fields, redacting logger and audit diff, runner output redaction, P8-23 secret scan of every admin/panel response |
| Admin account takeover | argon2id, rate limits, `SameSite=Strict` + CSRF header, owner/support split, audit log |
| Hostname spoofing on shared instances | SDKs read the host only from a configured trusted header/proxy; unknown hosts get `404` |
| Command injection through the migration runner | `argv` arrays, no shell; only owners edit runners; placeholders only from platform values; customer IDs are pattern-validated |
| SSRF through webhooks | HTTPS only; private, loopback and link-local addresses refused unless `allowPrivateWebhooks` is set for local development |
| Malicious brand config | Validated with `validateBrand` (color, asset, href and token policies; §11 of the plan) before saving |
| Enumerating customers | Runtime API needs a token; out-of-reach customers answer `404`; admin API needs a session |

## 8. Errors

RFC 9457 `application/problem+json` with a stable `code`:

| Code | HTTP | When |
|---|---|---|
| `BK_P_UNAUTHENTICATED` | 401 | No or invalid session/token |
| `BK_P_FORBIDDEN` | 403 | Role or scope does not allow it |
| `BK_P_NOT_FOUND` | 404 | Record does not exist or is out of reach |
| `BK_P_CUSTOMER_NOT_FOUND` | 404 | `resolve` for an unknown hostname or ID |
| `BK_P_CUSTOMER_NOT_ACTIVE` | 409 | Connection requested for a customer that is not `active` |
| `BK_P_CONFLICT` | 409 | Duplicate customer ID or hostname, job already running, invalid status change |
| `BK_P_VALIDATION` | 422 | Body invalid; `issues[]` carries `path`, `code` (incl. `BK_E_*` from `validateBrand`) and `message` |
| `BK_P_PRECONDITION_FAILED` | 412 | `If-Match` missing or stale |
| `BK_P_RATE_LIMITED` | 429 | With `Retry-After` |
| `BK_P_INTERNAL` | 500 | Unexpected; details only in server logs |

## 9. Rules for clients (panel and SDKs)

1. **No request per list element** (the owner's hard rule from Table360). Lists return what list screens need (status, domains, plan, hosting, release) in one call; actions on many customers use `POST /v1/admin/customers/bulk` (suspend, resume, set plan, add/remove modules) and fleet jobs. The OpenAPI file is reviewed against this rule.
2. Lists are cursor-paginated (`limit` ≤ 200, `cursor`).
3. Clients read `ETag` and send `If-Match` when changing customers and products.
4. SDKs cache `resolve` (30 s fresh, 10 min stale-if-error) and connections (until `connectionVersion` changes) and never log secrets (RK-15).

## 10. Webhooks

Events: `customer.created`, `customer.activated`, `customer.updated`, `customer.suspended`, `customer.resumed`, `customer.deleting`, `customer.deleted`, `provisioning.failed`, `migration.finished`, `deployment.requested`. Body `{ id, type, at, data }`; header `BrandKit-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "t.body">`; receivers reject timestamps older than 5 minutes. Delivery is a job: retried with backoff for 24 h, then marked failed in the panel.

## 11. Decisions this file settles

| Question | Answer |
|---|---|
| Q-08 Control-plane database | **PostgreSQL** (17+): `jsonb` for brand configs, `SELECT … FOR UPDATE SKIP LOCKED` for the job queue, one engine to operate |
| Q-09 Dedicated deployments | Bundle (`.env`, `brand.json`, `compose.yaml`) + signed `deployment.requested` webhook with a one-time bundle URL; no Kubernetes or cloud drivers in 0.1.0 |
| Q-10 Panel login | Email + password (argon2id), roles `owner` and `support`, server-side sessions; TOTP/SSO later (B-11) |
| Q-11 Customer database engines | SQL Server and PostgreSQL behind one driver interface |
| Q-12 License | **Open — owner decides** (MIT like the libraries, or a separate commercial product) |
| Stack (D-89) | Confirmed: Node ≥ 24, Hono, Drizzle ORM, PostgreSQL, Next.js panel, .NET 10 SDK |
| Module check endpoint | Dropped; modules come with `resolve` (D-91) |
| Several products per control plane | Yes, `Product` is a first-class record (D-91) |
