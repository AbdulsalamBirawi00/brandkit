# @brandkit/control-plane

The BrandKit platform service (Phase 8): admin API for the control panel, runtime API for product
instances, and the job worker. Design: [`docs/planning/PLATFORM.md`](../../docs/planning/PLATFORM.md);
HTTP contract: [`@brandkit/platform-contract`](../../packages/platform-contract).

**Status:** database schema and migrations (P8-04), CLI and `GET /healthz`. The admin and runtime
routes, secrets and the worker arrive with P8-05 … P8-13.

## Run it locally

```bash
pnpm platform:dev        # from the repo root: starts PostgreSQL in Docker, migrates, serves :4100
curl http://127.0.0.1:4100/healthz
```

`.env.example` holds the local defaults; a `.env` next to it overrides them.

| Command                 |                                                     |
| ----------------------- | --------------------------------------------------- |
| `control-plane migrate` | Apply pending migrations (safe to repeat)           |
| `control-plane serve`   | Run the API (`DATABASE_URL`, `HOST`, `PORT`)        |
| `pnpm db:generate`      | Write a migration after changing `src/db/schema.ts` |

## Database

`src/db/schema.ts` (Drizzle) → `drizzle/*.sql`. The database enforces the rules that must never
break, not only the API: brand-ID customer IDs, one owner per hostname and one primary hostname
per customer, dedicated instances tied to exactly one customer, one open job per customer,
ciphertext-only secret columns, hashed tokens and sessions, argon2id password hashes, and an
append-only audit log (trigger in `0001_audit_events_append_only.sql`).

## Tests

- Unit and schema tests run on PGlite (PostgreSQL in WebAssembly), no server needed.
- `drift.test.ts` fails if `schema.ts` changed without a migration.
- `contract.test.ts` fails if a route or enum differs from the OpenAPI contract.
- `client.integration.test.ts` runs against a real server when `CONTROL_PLANE_TEST_DATABASE_URL`
  is set (CI service container, or `pnpm platform:up` locally).
