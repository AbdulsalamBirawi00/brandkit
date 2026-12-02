/**
 * Request bodies of the admin API, mirroring `@brandkit/platform-contract/openapi.yaml`.
 * Brand configs are checked separately with `safeValidateBrand` (see `brand.ts`).
 */
import { z } from "zod";

import { PASSWORD_MIN_LENGTH } from "../auth/password";
import { ADMIN_ROLES, CUSTOMER_STATUSES, DATABASE_ENGINES, HOSTING_MODES } from "../db/enums";
import { PREFIXED_ID_PATTERN } from "../ids";

export const CUSTOMER_ID = /^[a-z0-9][a-z0-9-]{0,62}$/;
export const HOSTNAME =
  /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/;

const prefixedId = z.string().regex(PREFIXED_ID_PATTERN, "Must be a prefixed record ID");
const customerId = z.string().regex(CUSTOMER_ID, "Must match ^[a-z0-9][a-z0-9-]{0,62}$");
const moduleKey = z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,62}$/, "Invalid module key");
const release = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/, "Invalid release label");
const name = (max: number) => z.string().trim().min(1).max(max);
const uniqueList = <T extends z.ZodType>(item: T) =>
  z.array(item).refine((list) => new Set(list).size === list.length, "Items must be unique");

/** Hostnames are stored lowercase (PLATFORM.md §3). */
export const hostname = z
  .string()
  .max(253)
  .transform((value) => value.toLowerCase())
  .pipe(z.string().regex(HOSTNAME, "Not a valid hostname"));

const metadata = z
  .record(
    z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/, "Invalid metadata key"),
    z.union([z.string().max(500), z.number(), z.boolean(), z.null()]),
  )
  .refine((value) => Object.keys(value).length <= 50, "At most 50 metadata keys");

const limits = z
  .record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,63}$/, "Invalid limit key"), z.number())
  .refine((value) => Object.keys(value).length <= 50, "At most 50 limits");

const webhookUrl = z
  .string()
  .max(2048)
  .regex(/^https:\/\//, "Must be an https:// URL")
  .pipe(z.url());

const migrationRunner = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("command"),
    argv: z.array(z.string().min(1).max(1024)).min(1).max(64),
    timeoutSeconds: z.int().min(10).max(3600).optional(),
    seed: z.boolean().optional(),
  }),
  z.strictObject({
    type: z.literal("webhook"),
    url: webhookUrl,
    timeoutSeconds: z.int().min(10).max(3600).optional(),
    seed: z.boolean().optional(),
  }),
]);

const moduleCatalog = z
  .array(z.strictObject({ key: moduleKey, label: name(100) }))
  .max(100)
  .refine(
    (modules) => new Set(modules.map((module) => module.key)).size === modules.length,
    "Module keys must be unique",
  );

const productFields = {
  name: name(100),
  modules: moduleCatalog,
  migration: migrationRunner,
  defaultServerId: prefixedId,
  currentRelease: release,
  deletionGraceDays: z.int().min(0).max(365),
  composeTemplate: z.string().max(65_536),
};

export const ProductInput = z.strictObject({
  ...productFields,
  databaseEngine: z.enum(DATABASE_ENGINES),
  defaultServerId: productFields.defaultServerId.optional(),
  currentRelease: productFields.currentRelease.optional(),
  deletionGraceDays: productFields.deletionGraceDays.default(30),
  composeTemplate: productFields.composeTemplate.optional(),
});

const nonEmpty = (value: object) => Object.keys(value).length > 0;
const NON_EMPTY = "Change at least one field";

export const ProductPatch = z.strictObject(productFields).partial().refine(nonEmpty, NON_EMPTY);

const planFields = { name: name(100), modules: uniqueList(moduleKey), limits };
export const PlanInput = z.strictObject({ ...planFields, limits: limits.default({}) });
export const PlanPatch = z.strictObject(planFields).partial().refine(nonEmpty, NON_EMPTY);

export const ModuleOverrides = z.strictObject({
  add: uniqueList(moduleKey).default([]),
  remove: uniqueList(moduleKey).default([]),
});

export const DomainInput = z.strictObject({ hostname, primary: z.boolean().default(false) });

export const CustomerInput = z.strictObject({
  id: customerId,
  productId: prefixedId,
  name: name(200),
  hosting: z.enum(HOSTING_MODES),
  planId: prefixedId,
  moduleOverrides: ModuleOverrides.default({ add: [], remove: [] }),
  brand: z.record(z.string(), z.unknown()),
  domains: z.array(DomainInput).max(20).default([]),
  serverId: prefixedId.optional(),
  metadata: metadata.default({}),
});

export const CustomerPatch = z
  .strictObject({
    name: name(200),
    hosting: z.enum(HOSTING_MODES),
    planId: prefixedId,
    moduleOverrides: ModuleOverrides,
    metadata,
  })
  .partial()
  .refine(nonEmpty, NON_EMPTY);

/** Any JSON object; `checkBrand` does the real validation with `validateBrand`. */
export const BrandBody = z.record(z.string(), z.unknown());

/** `POST /v1/admin/products/{id}/migrations` (P8-12). */
export const FleetMigrationInput = z.strictObject({
  release,
  batchSize: z.number().int().min(1).max(100).default(10),
  maxFailures: z.number().int().min(1).max(1000).default(1),
  customerIds: uniqueList(customerId).max(10_000).optional(),
});

export const SuspendInput = z.strictObject({ reason: z.string().max(500).optional() });
export const DeleteInput = z.strictObject({ confirm: z.string() });

export const BulkInput = z.strictObject({
  customerIds: uniqueList(customerId).pipe(z.array(z.string()).min(1).max(1000)),
  action: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("suspend"), reason: z.string().max(500).optional() }),
    z.strictObject({ type: z.literal("resume"), reason: z.string().max(500).optional() }),
    z.strictObject({ type: z.literal("setPlan"), planId: prefixedId }),
    z.strictObject({ type: z.literal("addModules"), modules: z.array(moduleKey).min(1) }),
    z.strictObject({ type: z.literal("removeModules"), modules: z.array(moduleKey).min(1) }),
  ]),
});

export const CustomerListQuery = z.object({
  productId: prefixedId.optional(),
  status: z
    .string()
    .transform((value) => value.split(",").filter((item) => item !== ""))
    .pipe(z.array(z.enum(CUSTOMER_STATUSES)))
    .optional(),
  hosting: z.enum(HOSTING_MODES).optional(),
  q: z.string().max(100).optional(),
});

export const PageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().max(512).optional(),
});

const email = z.email().max(254);
const password = z.string().min(PASSWORD_MIN_LENGTH).max(256);

export const LoginInput = z.strictObject({ email, password: z.string().min(1).max(256) });
export const AdminInput = z.strictObject({ email, role: z.enum(ADMIN_ROLES), password });
export const AdminPatch = z
  .strictObject({ role: z.enum(ADMIN_ROLES), password, disabled: z.boolean() })
  .partial()
  .refine(nonEmpty, NON_EMPTY);

export const DatabaseInput = z.strictObject({
  engine: z.enum(DATABASE_ENGINES),
  connectionString: z.string().min(1).max(4096),
});
