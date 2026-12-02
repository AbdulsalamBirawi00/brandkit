/**
 * Allowed values shared by the database schema, the API and the contract tests. They must match
 * the enums in `@brandkit/platform-contract/openapi.yaml` (checked in `enums.test.ts`).
 */

export const CUSTOMER_STATUSES = [
  "provisioning",
  "active",
  "suspended",
  "deleting",
  "deleted",
  "failed",
] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

export const HOSTING_MODES = ["shared", "dedicated"] as const;
export type HostingMode = (typeof HOSTING_MODES)[number];

export const DATABASE_ENGINES = ["sqlserver", "postgres"] as const;
export type DatabaseEngine = (typeof DATABASE_ENGINES)[number];

export const DATABASE_STATUSES = ["creating", "ready", "unreachable", "dropped"] as const;
export type DatabaseStatus = (typeof DATABASE_STATUSES)[number];

export const ADMIN_ROLES = ["owner", "support"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const RUNTIME_SCOPES = ["runtime:resolve", "runtime:connection"] as const;
export type RuntimeScope = (typeof RUNTIME_SCOPES)[number];

export const JOB_KINDS = [
  "provision",
  "migrate",
  "fleet-migrate",
  "suspend",
  "delete",
  "rotate-connection",
  "switch-hosting",
  "deliver-webhook",
] as const;
export type JobKind = (typeof JOB_KINDS)[number];

export const JOB_STATUSES = [
  "queued",
  "running",
  "paused",
  "succeeded",
  "failed",
  "cancelled",
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const ONE_TIME_LINK_KINDS = ["bundle", "connection"] as const;
export type OneTimeLinkKind = (typeof ONE_TIME_LINK_KINDS)[number];

export interface ModuleDefinition {
  key: string;
  label: string;
}

export interface ModuleOverrides {
  add: string[];
  remove: string[];
}

export type MigrationRunner =
  | { type: "command"; argv: string[]; timeoutSeconds?: number; seed?: boolean }
  | { type: "webhook"; url: string; timeoutSeconds?: number; seed?: boolean };

export interface JobStep {
  name: string;
  status: "pending" | "running" | "succeeded" | "failed" | "skipped";
  startedAt: string | null;
  finishedAt: string | null;
  output: string | null;
}
