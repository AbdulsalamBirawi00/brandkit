# @brandkit/control-plane

The BrandKit platform service (Phase 8): admin API for the control panel, runtime API for product
instances, and the job worker. Design: [`docs/planning/PLATFORM.md`](../../docs/planning/PLATFORM.md);
HTTP contract: [`@brandkit/platform-contract`](../../packages/platform-contract).

**Status:** database schema (P8-04), encrypted secrets (P8-05), admin API and sign-in (P8-06,
P8-07), runtime API (P8-08), audit log and webhooks (P8-09), PostgreSQL and SQL Server drivers
(P8-10), the job worker for provisioning, purges and webhook deliveries (P8-11) and fleet
migrations (`POST /v1/admin/products/{id}/migrations`, jobs `fleet-migrate` + `migrate`, P8-12),
dedicated deployments (bundles, `deployment.requested`, `switch-hosting`, P8-13). Progress: [`PROJECT_PLAN.md`](../../docs/planning/PROJECT_PLAN.md).

## Run it locally

```bash
pnpm platform:dev        # from the repo root: starts PostgreSQL in Docker, migrates, serves :4100
curl http://127.0.0.1:4100/healthz

# First owner (password on stdin, at least 12 characters):
printf '%s\n' 'choose-a-long-password' | \
  pnpm --filter @brandkit/control-plane exec tsx --env-file=.env.example src/main.ts create-admin you@example.com owner
```

`.env.example` holds the local defaults; a `.env` next to it overrides them.

| Command                                     |                                                           |
| ------------------------------------------- | --------------------------------------------------------- |
| `control-plane migrate`                     | Apply pending migrations (safe to repeat)                 |
| `control-plane serve`                       | Run the API                                               |
| `control-plane worker`                      | Run queued jobs: provisioning, purges, webhook deliveries |
| `control-plane create-admin <email> [role]` | Add a panel user (`owner` by default); password on stdin  |
| `control-plane generate-secret-key [keyId]` | Print a new `BRANDKIT_SECRET_KEYS` entry                  |
| `control-plane rotate-secrets`              | Re-encrypt every stored secret with the first key         |
| `pnpm db:generate`                          | Write a migration after changing `src/db/schema.ts`       |

| Variable                 |                                                                                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`           | Control-plane PostgreSQL                                                                                                                                      |
| `BRANDKIT_SECRET_KEYS`   | `keyId=base64(32 bytes),…`; the first key encrypts, all keys decrypt                                                                                          |
| `HOST`, `PORT`           | Listen address (default `127.0.0.1:4100`)                                                                                                                     |
| `TRUSTED_PROXY_HEADER`   | Client-IP header set by your reverse proxy (e.g. `x-forwarded-for`), for the login rate limit                                                                 |
| `PUBLIC_URL`             | Public base URL of the control plane; needed by webhook migration runners (one-time connection links) and dedicated deployment bundles (`serve` and `worker`) |
| `MIGRATIONS_CWD`         | Working directory for command migration runners (default: the worker's)                                                                                       |
| `ALLOW_PRIVATE_WEBHOOKS` | `true` lets webhooks target private or loopback addresses; local development only (default `false`)                                                           |

### Rotating the secret key

1. Generate a key and put it **first**: `BRANDKIT_SECRET_KEYS=new=…,old=…`; restart.
2. Run `control-plane rotate-secrets` (one transaction; it stops without changes if any value
   cannot be decrypted).
3. Remove the old key and restart.

## Admin API (P8-06, P8-07)

Sign in with `POST /v1/admin/session`; the `bk_session` cookie is `HttpOnly`, `Secure`,
`SameSite=Strict`, 12 h absolute and 2 h idle, stored server-side as a SHA-256 hash. Unsafe
requests need `X-BK-CSRF` (from the sign-in response or `GET /v1/admin/session`); changes to
customers, their brand and products need `If-Match` with the last `ETag`. Login failures are limited
to 5 per 15 minutes per email + IP (in memory, per process). Roles follow PLATFORM.md §7.1:
`support` reads everything and edits brand, domains, modules, plan and status; `owner` also
creates and deletes customers, manages products, plans, admins and database connections.

Connection strings are write-only: `PUT /v1/admin/customers/{id}/database` encrypts them
(AES-256-GCM, AAD bound to the row) and no admin response ever contains them.

## Database

`src/db/schema.ts` (Drizzle) → `drizzle/*.sql`. The database enforces the rules that must never
break, not only the API: brand-ID customer IDs, one owner per hostname and one primary hostname
per customer, dedicated instances tied to exactly one customer, one open job per customer,
ciphertext-only secret columns, hashed tokens and sessions, argon2id password hashes, and an
append-only audit log (trigger in `0001_audit_events_append_only.sql`).

## Tests

- Unit and schema tests run on PGlite (PostgreSQL in WebAssembly), no server needed.
- `drift.test.ts` fails if `schema.ts` changed without a migration.
- `contract.test.ts` fails if a route, its admin role or an enum differs from the OpenAPI contract;
  route tests check every response body against the published `openapi.json` (`expectContract`).
- `client.integration.test.ts` runs against a real server when `CONTROL_PLANE_TEST_DATABASE_URL`
  is set (CI service container, or `pnpm platform:up` locally).
- `drivers.integration.test.ts` creates and drops real customer databases. Each engine runs only
  when its variable is set and is skipped otherwise; CI runs PostgreSQL only.

  ```bash
  pnpm platform:up
  docker compose -f compose.platform.yaml --profile sqlserver up -d --wait   # optional, large image
  CONTROL_PLANE_TEST_CUSTOMERS_POSTGRES_URL=postgres://provisioner:provisioner@127.0.0.1:5441/postgres \
  CONTROL_PLANE_TEST_SQLSERVER_URL='Server=127.0.0.1,14330;User Id=sa;Password=Provisioner!2026;Encrypt=true;TrustServerCertificate=true' \
    pnpm --filter @brandkit/control-plane exec vitest run src/drivers
  ```

### A live provisioning run

1. `pnpm platform:dev`, create an owner (above), then run `control-plane worker` with the same
   environment in a second terminal.
2. Register a database server: `POST /v1/admin/database-servers` with the `customers-postgres`
   service (`host` `127.0.0.1`, `port` 5441, `adminConnection`
   `postgres://provisioner:provisioner@127.0.0.1:5441/postgres`).
3. Create a product with that server as `defaultServerId` and a `command` migration runner (for
   example `node` running a script that reads `DATABASE_URL`), then a plan and a customer.
4. The customer goes from `provisioning` to `active`; `GET /v1/admin/jobs?customerId=…` shows each
   step and its output. Suspend and delete it, and the purge job drops the database once its
   `runAfter` (the end of the grace period) has passed.
