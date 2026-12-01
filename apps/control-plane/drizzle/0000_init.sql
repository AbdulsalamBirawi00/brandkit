CREATE TABLE "admins" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text NOT NULL,
	"disabled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_login_at" timestamp with time zone,
	CONSTRAINT "admins_role_check" CHECK (role IN ('owner', 'support')),
	CONSTRAINT "admins_password_hash_check" CHECK ("admins"."password_hash" LIKE '$argon2id$%')
);
--> statement-breakpoint
CREATE TABLE "audit_events" (
	"id" text PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_type" text NOT NULL,
	"actor_id" text,
	"actor_email" text,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"changes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"ip" "inet",
	CONSTRAINT "audit_events_actor_type_check" CHECK ("audit_events"."actor_type" IN ('admin', 'token', 'system'))
);
--> statement-breakpoint
CREATE TABLE "customer_databases" (
	"customer_id" text PRIMARY KEY NOT NULL,
	"server_id" text,
	"engine" text NOT NULL,
	"name" text NOT NULL,
	"login" text,
	"connection" text NOT NULL,
	"connection_version" integer DEFAULT 1 NOT NULL,
	"schema_release" text,
	"status" text DEFAULT 'creating' NOT NULL,
	"last_checked_at" timestamp with time zone,
	CONSTRAINT "customer_databases_engine_check" CHECK (engine IN ('sqlserver', 'postgres')),
	CONSTRAINT "customer_databases_status_check" CHECK (status IN ('creating', 'ready', 'unreachable', 'dropped')),
	CONSTRAINT "customer_databases_connection_version_check" CHECK ("customer_databases"."connection_version" >= 1),
	CONSTRAINT "customer_databases_connection_encrypted" CHECK ("customer_databases"."connection" ~ '^v1:[A-Za-z0-9_-]+:')
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" text PRIMARY KEY NOT NULL,
	"product_id" text NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'provisioning' NOT NULL,
	"hosting" text NOT NULL,
	"plan_id" text NOT NULL,
	"module_overrides" jsonb DEFAULT '{"add":[],"remove":[]}'::jsonb NOT NULL,
	"brand" jsonb NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"suspended_reason" text,
	"delete_after" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_id_check" CHECK ("customers"."id" ~ '^[a-z0-9][a-z0-9-]{0,62}$'),
	CONSTRAINT "customers_status_check" CHECK (status IN ('provisioning', 'active', 'suspended', 'deleting', 'deleted', 'failed')),
	CONSTRAINT "customers_hosting_check" CHECK (hosting IN ('shared', 'dedicated')),
	CONSTRAINT "customers_delete_after_check" CHECK (("customers"."status" = 'deleting') = ("customers"."delete_after" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "database_servers" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"engine" text NOT NULL,
	"host" text NOT NULL,
	"port" integer,
	"admin_connection" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "database_servers_engine_check" CHECK (engine IN ('sqlserver', 'postgres')),
	CONSTRAINT "database_servers_port_check" CHECK ("database_servers"."port" IS NULL OR "database_servers"."port" BETWEEN 1 AND 65535),
	CONSTRAINT "database_servers_admin_connection_encrypted" CHECK ("database_servers"."admin_connection" ~ '^v1:[A-Za-z0-9_-]+:')
);
--> statement-breakpoint
CREATE TABLE "domains" (
	"hostname" text PRIMARY KEY NOT NULL,
	"customer_id" text NOT NULL,
	"primary" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "domains_hostname_check" CHECK (length("domains"."hostname") <= 253 AND "domains"."hostname" ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$')
);
--> statement-breakpoint
CREATE TABLE "instances" (
	"id" text PRIMARY KEY NOT NULL,
	"product_id" text NOT NULL,
	"kind" text NOT NULL,
	"customer_id" text,
	"name" text NOT NULL,
	"last_heartbeat_release" text,
	"last_heartbeat_health" text,
	"last_heartbeat_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "instances_kind_check" CHECK (kind IN ('shared', 'dedicated')),
	CONSTRAINT "instances_customer_matches_kind" CHECK (("instances"."kind" = 'dedicated') = ("instances"."customer_id" IS NOT NULL)),
	CONSTRAINT "instances_heartbeat_health_check" CHECK ("instances"."last_heartbeat_health" IS NULL OR "instances"."last_heartbeat_health" IN ('ok', 'degraded'))
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"product_id" text NOT NULL,
	"customer_id" text,
	"parent_id" text,
	"release" text,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error" text,
	"run_after" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_by" text,
	"locked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "jobs_kind_check" CHECK (kind IN ('provision', 'migrate', 'fleet-migrate', 'suspend', 'delete', 'rotate-connection', 'switch-hosting', 'deliver-webhook')),
	CONSTRAINT "jobs_status_check" CHECK (status IN ('queued', 'running', 'paused', 'succeeded', 'failed', 'cancelled')),
	CONSTRAINT "jobs_attempts_check" CHECK ("jobs"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "one_time_links" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"customer_id" text NOT NULL,
	"job_id" text,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "one_time_links_kind_check" CHECK (kind IN ('bundle', 'connection'))
);
--> statement-breakpoint
CREATE TABLE "plans" (
	"id" text PRIMARY KEY NOT NULL,
	"product_id" text NOT NULL,
	"name" text NOT NULL,
	"modules" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"limits" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"modules" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"migration" jsonb NOT NULL,
	"database_engine" text NOT NULL,
	"default_server_id" text,
	"current_release" text,
	"deletion_grace_days" integer DEFAULT 30 NOT NULL,
	"compose_template" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_database_engine_check" CHECK (database_engine IN ('sqlserver', 'postgres')),
	CONSTRAINT "products_deletion_grace_days_check" CHECK ("products"."deletion_grace_days" BETWEEN 0 AND 365)
);
--> statement-breakpoint
CREATE TABLE "service_tokens" (
	"id" text PRIMARY KEY NOT NULL,
	"instance_id" text NOT NULL,
	"label" text,
	"scopes" text[] NOT NULL,
	"secret_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "service_tokens_scopes_check" CHECK (cardinality(scopes) >= 1 AND scopes <@ ARRAY['runtime:resolve', 'runtime:connection']::text[]),
	CONSTRAINT "service_tokens_secret_hash_check" CHECK ("service_tokens"."secret_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id_hash" text PRIMARY KEY NOT NULL,
	"admin_id" text NOT NULL,
	"csrf_token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "webhooks" (
	"id" text PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"events" text[] NOT NULL,
	"secret" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"last_delivery_at" timestamp with time zone,
	"last_delivery_status" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webhooks_url_check" CHECK ("webhooks"."url" LIKE 'https://%'),
	CONSTRAINT "webhooks_events_check" CHECK (cardinality("webhooks"."events") >= 1),
	CONSTRAINT "webhooks_secret_encrypted" CHECK ("webhooks"."secret" ~ '^v1:[A-Za-z0-9_-]+:'),
	CONSTRAINT "webhooks_last_delivery_status_check" CHECK ("webhooks"."last_delivery_status" IS NULL OR "webhooks"."last_delivery_status" IN ('delivered', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "customer_databases" ADD CONSTRAINT "customer_databases_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_databases" ADD CONSTRAINT "customer_databases_server_id_database_servers_id_fk" FOREIGN KEY ("server_id") REFERENCES "public"."database_servers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "domains" ADD CONSTRAINT "domains_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instances" ADD CONSTRAINT "instances_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instances" ADD CONSTRAINT "instances_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_parent_id_jobs_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "one_time_links" ADD CONSTRAINT "one_time_links_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "one_time_links" ADD CONSTRAINT "one_time_links_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_default_server_id_database_servers_id_fk" FOREIGN KEY ("default_server_id") REFERENCES "public"."database_servers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_tokens" ADD CONSTRAINT "service_tokens_instance_id_instances_id_fk" FOREIGN KEY ("instance_id") REFERENCES "public"."instances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_admin_id_admins_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."admins"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "admins_email_key" ON "admins" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "audit_events_at_idx" ON "audit_events" USING btree ("at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_events_target_idx" ON "audit_events" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE INDEX "audit_events_actor_idx" ON "audit_events" USING btree ("actor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_databases_server_name_key" ON "customer_databases" USING btree ("server_id","name");--> statement-breakpoint
CREATE INDEX "customers_product_status_idx" ON "customers" USING btree ("product_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "database_servers_name_key" ON "database_servers" USING btree ("name");--> statement-breakpoint
CREATE INDEX "domains_customer_idx" ON "domains" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "domains_one_primary_per_customer" ON "domains" USING btree ("customer_id") WHERE "domains"."primary";--> statement-breakpoint
CREATE INDEX "instances_product_idx" ON "instances" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "instances_one_dedicated_per_customer" ON "instances" USING btree ("customer_id") WHERE "instances"."kind" = 'dedicated';--> statement-breakpoint
CREATE INDEX "jobs_queue_idx" ON "jobs" USING btree ("run_after") WHERE "jobs"."status" = 'queued';--> statement-breakpoint
CREATE INDEX "jobs_parent_idx" ON "jobs" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "jobs_customer_created_idx" ON "jobs" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_one_open_per_customer" ON "jobs" USING btree ("customer_id") WHERE "jobs"."status" IN ('queued', 'running', 'paused') AND "jobs"."customer_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "one_time_links_expires_idx" ON "one_time_links" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "plans_product_name_key" ON "plans" USING btree ("product_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "products_name_key" ON "products" USING btree ("name");--> statement-breakpoint
CREATE INDEX "service_tokens_instance_idx" ON "service_tokens" USING btree ("instance_id");--> statement-breakpoint
CREATE UNIQUE INDEX "service_tokens_secret_hash_key" ON "service_tokens" USING btree ("secret_hash");--> statement-breakpoint
CREATE INDEX "sessions_admin_idx" ON "sessions" USING btree ("admin_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_idx" ON "sessions" USING btree ("expires_at");