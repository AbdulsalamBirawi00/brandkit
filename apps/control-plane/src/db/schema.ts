/**
 * Control-plane database schema (P8-04). Design: docs/planning/PLATFORM.md §3.
 *
 * Rules kept by the database itself, not only by the API:
 * - customer IDs follow the brand-ID pattern (they are brand IDs and hostname labels);
 * - a hostname belongs to one customer, and a customer has at most one primary hostname;
 * - a dedicated instance has exactly one customer, a shared instance none;
 * - one customer has at most one queued, running or paused job at a time;
 * - secret columns hold ciphertext only (`v1:<keyId>:…`, P8-05) and are never selected by
 *   admin read models;
 * - audit events are append-only (trigger in a custom migration).
 *
 * Generate a migration after changing this file: `pnpm --filter @brandkit/control-plane db:generate`.
 */
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  inet,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import {
  ADMIN_ROLES,
  CUSTOMER_STATUSES,
  DATABASE_ENGINES,
  DATABASE_STATUSES,
  HOSTING_MODES,
  JOB_KINDS,
  JOB_STATUSES,
  ONE_TIME_LINK_KINDS,
  RUNTIME_SCOPES,
  type JobStep,
  type MigrationRunner,
  type ModuleDefinition,
  type ModuleOverrides,
} from "./enums";

const CUSTOMER_ID_PATTERN = "^[a-z0-9][a-z0-9-]{0,62}$";
const HOSTNAME_PATTERN =
  "^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(\\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$";
const CIPHERTEXT_PATTERN = "^v1:[A-Za-z0-9_-]+:";

/** `column IN ('a', 'b')` for a check constraint. */
const oneOf = (column: string, values: readonly string[]) =>
  sql.raw(`${column} IN (${values.map((value) => `'${value}'`).join(", ")})`);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const prefixedId = () => text("id").primaryKey();

// ─── products & plans ────────────────────────────────────────────────────────

export const databaseServers = pgTable(
  "database_servers",
  {
    id: prefixedId(),
    name: text("name").notNull(),
    engine: text("engine").notNull(),
    host: text("host").notNull(),
    port: integer("port"),
    adminConnection: text("admin_connection").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("database_servers_name_key").on(t.name),
    check("database_servers_engine_check", oneOf("engine", DATABASE_ENGINES)),
    check("database_servers_port_check", sql`${t.port} IS NULL OR ${t.port} BETWEEN 1 AND 65535`),
    check(
      "database_servers_admin_connection_encrypted",
      sql`${t.adminConnection} ~ ${sql.raw(`'${CIPHERTEXT_PATTERN}'`)}`,
    ),
  ],
);

export const products = pgTable(
  "products",
  {
    id: prefixedId(),
    name: text("name").notNull(),
    modules: jsonb("modules").$type<ModuleDefinition[]>().notNull().default([]),
    migration: jsonb("migration").$type<MigrationRunner>().notNull(),
    databaseEngine: text("database_engine").notNull(),
    defaultServerId: text("default_server_id").references(() => databaseServers.id),
    currentRelease: text("current_release"),
    deletionGraceDays: integer("deletion_grace_days").notNull().default(30),
    composeTemplate: text("compose_template"),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("products_name_key").on(t.name),
    check("products_database_engine_check", oneOf("database_engine", DATABASE_ENGINES)),
    check("products_deletion_grace_days_check", sql`${t.deletionGraceDays} BETWEEN 0 AND 365`),
  ],
);

export const plans = pgTable(
  "plans",
  {
    id: prefixedId(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    name: text("name").notNull(),
    modules: jsonb("modules").$type<string[]>().notNull().default([]),
    limits: jsonb("limits").$type<Record<string, number>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("plans_product_name_key").on(t.productId, t.name)],
);

// ─── customers ───────────────────────────────────────────────────────────────

export const customers = pgTable(
  "customers",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    name: text("name").notNull(),
    status: text("status").notNull().default("provisioning"),
    hosting: text("hosting").notNull(),
    planId: text("plan_id")
      .notNull()
      .references(() => plans.id),
    moduleOverrides: jsonb("module_overrides")
      .$type<ModuleOverrides>()
      .notNull()
      .default({ add: [], remove: [] }),
    brand: jsonb("brand").$type<Record<string, unknown>>().notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, string | number | boolean | null>>()
      .notNull()
      .default({}),
    suspendedReason: text("suspended_reason"),
    deleteAfter: timestamp("delete_after", { withTimezone: true }),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("customers_product_status_idx").on(t.productId, t.status),
    check("customers_id_check", sql`${t.id} ~ ${sql.raw(`'${CUSTOMER_ID_PATTERN}'`)}`),
    check("customers_status_check", oneOf("status", CUSTOMER_STATUSES)),
    check("customers_hosting_check", oneOf("hosting", HOSTING_MODES)),
    check(
      "customers_delete_after_check",
      sql`(${t.status} = 'deleting') = (${t.deleteAfter} IS NOT NULL)`,
    ),
  ],
);

export const domains = pgTable(
  "domains",
  {
    hostname: text("hostname").primaryKey(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    primary: boolean("primary").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index("domains_customer_idx").on(t.customerId),
    uniqueIndex("domains_one_primary_per_customer")
      .on(t.customerId)
      .where(sql`${t.primary}`),
    check(
      "domains_hostname_check",
      sql`length(${t.hostname}) <= 253 AND ${t.hostname} ~ ${sql.raw(`'${HOSTNAME_PATTERN}'`)}`,
    ),
  ],
);

export const customerDatabases = pgTable(
  "customer_databases",
  {
    customerId: text("customer_id")
      .primaryKey()
      .references(() => customers.id),
    serverId: text("server_id").references(() => databaseServers.id),
    engine: text("engine").notNull(),
    name: text("name").notNull(),
    login: text("login"),
    connection: text("connection").notNull(),
    connectionVersion: integer("connection_version").notNull().default(1),
    schemaRelease: text("schema_release"),
    status: text("status").notNull().default("creating"),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("customer_databases_server_name_key").on(t.serverId, t.name),
    check("customer_databases_engine_check", oneOf("engine", DATABASE_ENGINES)),
    check("customer_databases_status_check", oneOf("status", DATABASE_STATUSES)),
    check("customer_databases_connection_version_check", sql`${t.connectionVersion} >= 1`),
    check(
      "customer_databases_connection_encrypted",
      sql`${t.connection} ~ ${sql.raw(`'${CIPHERTEXT_PATTERN}'`)}`,
    ),
  ],
);

// ─── instances & tokens ──────────────────────────────────────────────────────

export const instances = pgTable(
  "instances",
  {
    id: prefixedId(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    kind: text("kind").notNull(),
    customerId: text("customer_id").references(() => customers.id),
    name: text("name").notNull(),
    lastHeartbeatRelease: text("last_heartbeat_release"),
    lastHeartbeatHealth: text("last_heartbeat_health"),
    lastHeartbeatAt: timestamp("last_heartbeat_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("instances_product_idx").on(t.productId),
    uniqueIndex("instances_one_dedicated_per_customer")
      .on(t.customerId)
      .where(sql`${t.kind} = 'dedicated'`),
    check("instances_kind_check", oneOf("kind", HOSTING_MODES)),
    check(
      "instances_customer_matches_kind",
      sql`(${t.kind} = 'dedicated') = (${t.customerId} IS NOT NULL)`,
    ),
    check(
      "instances_heartbeat_health_check",
      sql`${t.lastHeartbeatHealth} IS NULL OR ${t.lastHeartbeatHealth} IN ('ok', 'degraded')`,
    ),
  ],
);

export const serviceTokens = pgTable(
  "service_tokens",
  {
    id: prefixedId(),
    instanceId: text("instance_id")
      .notNull()
      .references(() => instances.id, { onDelete: "cascade" }),
    label: text("label"),
    scopes: text("scopes").array().notNull(),
    secretHash: text("secret_hash").notNull(),
    createdAt: createdAt(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    index("service_tokens_instance_idx").on(t.instanceId),
    uniqueIndex("service_tokens_secret_hash_key").on(t.secretHash),
    check(
      "service_tokens_scopes_check",
      sql.raw(
        `cardinality(scopes) >= 1 AND scopes <@ ARRAY[${RUNTIME_SCOPES.map((scope) => `'${scope}'`).join(", ")}]::text[]`,
      ),
    ),
    check("service_tokens_secret_hash_check", sql`${t.secretHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

// ─── admins & sessions ───────────────────────────────────────────────────────

export const admins = pgTable(
  "admins",
  {
    id: prefixedId(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: text("role").notNull(),
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
    createdAt: createdAt(),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("admins_email_key").on(sql`lower(${t.email})`),
    check("admins_role_check", oneOf("role", ADMIN_ROLES)),
    check("admins_password_hash_check", sql`${t.passwordHash} LIKE '$argon2id$%'`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    /** SHA-256 of the cookie value; the cookie itself is never stored. */
    idHash: text("id_hash").primaryKey(),
    adminId: text("admin_id")
      .notNull()
      .references(() => admins.id, { onDelete: "cascade" }),
    csrfToken: text("csrf_token").notNull(),
    createdAt: createdAt(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("sessions_admin_idx").on(t.adminId), index("sessions_expires_idx").on(t.expiresAt)],
);

// ─── jobs ────────────────────────────────────────────────────────────────────

export const jobs = pgTable(
  "jobs",
  {
    id: prefixedId(),
    kind: text("kind").notNull(),
    status: text("status").notNull().default("queued"),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    customerId: text("customer_id").references(() => customers.id),
    parentId: text("parent_id").references((): AnyPgColumn => jobs.id),
    release: text("release"),
    params: jsonb("params").$type<Record<string, unknown>>().notNull().default({}),
    steps: jsonb("steps").$type<JobStep[]>().notNull().default([]),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    runAfter: timestamp("run_after", { withTimezone: true }).notNull().defaultNow(),
    lockedBy: text("locked_by"),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    createdAt: createdAt(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    index("jobs_queue_idx")
      .on(t.runAfter)
      .where(sql`${t.status} = 'queued'`),
    index("jobs_parent_idx").on(t.parentId),
    index("jobs_customer_created_idx").on(t.customerId, t.createdAt),
    uniqueIndex("jobs_one_open_per_customer")
      .on(t.customerId)
      .where(sql`${t.status} IN ('queued', 'running', 'paused') AND ${t.customerId} IS NOT NULL`),
    check("jobs_kind_check", oneOf("kind", JOB_KINDS)),
    check("jobs_status_check", oneOf("status", JOB_STATUSES)),
    check("jobs_attempts_check", sql`${t.attempts} >= 0`),
  ],
);

// ─── webhooks, one-time links, audit ─────────────────────────────────────────

export const webhooks = pgTable(
  "webhooks",
  {
    id: prefixedId(),
    url: text("url").notNull(),
    events: text("events").array().notNull(),
    secret: text("secret").notNull(),
    active: boolean("active").notNull().default(true),
    lastDeliveryAt: timestamp("last_delivery_at", { withTimezone: true }),
    lastDeliveryStatus: text("last_delivery_status"),
    createdAt: createdAt(),
  },
  (t) => [
    check("webhooks_url_check", sql`${t.url} LIKE 'https://%'`),
    check("webhooks_events_check", sql`cardinality(${t.events}) >= 1`),
    check("webhooks_secret_encrypted", sql`${t.secret} ~ ${sql.raw(`'${CIPHERTEXT_PATTERN}'`)}`),
    check(
      "webhooks_last_delivery_status_check",
      sql`${t.lastDeliveryStatus} IS NULL OR ${t.lastDeliveryStatus} IN ('delivered', 'failed')`,
    ),
  ],
);

export const oneTimeLinks = pgTable(
  "one_time_links",
  {
    /** SHA-256 of the URL token. */
    tokenHash: text("token_hash").primaryKey(),
    kind: text("kind").notNull(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id),
    jobId: text("job_id").references(() => jobs.id),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("one_time_links_expires_idx").on(t.expiresAt),
    check("one_time_links_kind_check", oneOf("kind", ONE_TIME_LINK_KINDS)),
  ],
);

export const auditEvents = pgTable(
  "audit_events",
  {
    id: prefixedId(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    actorType: text("actor_type").notNull(),
    actorId: text("actor_id"),
    actorEmail: text("actor_email"),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    changes: jsonb("changes").$type<Record<string, unknown>>().notNull().default({}),
    ip: inet("ip"),
  },
  (t) => [
    index("audit_events_at_idx").on(t.at.desc()),
    index("audit_events_target_idx").on(t.targetType, t.targetId),
    index("audit_events_actor_idx").on(t.actorId),
    check("audit_events_actor_type_check", sql`${t.actorType} IN ('admin', 'token', 'system')`),
  ],
);
