/**
 * Typed brand IDs and feature keys (P2-15, A-07). Register your registry once:
 *
 * ```ts
 * declare module "@brandkit/react" {
 *   interface Register {
 *     registry: typeof registry;
 *   }
 * }
 * ```
 *
 * Then `setBrand("typo")` and `useFeature("paymnts")` are compile errors. Without it, both
 * accept any string.
 */
import type { BrandId, BrandIdOf, BrandRegistry, FeatureKeyOf } from "@brandkit/core";

// Empty on purpose: apps add `registry` to it through declaration merging.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Register {}

type RegisteredRegistry = Register extends { registry: infer R extends BrandRegistry } ? R : never;

/** Brand IDs of the registered registry, or `string` when none is registered. */
export type RegisteredBrandId = [RegisteredRegistry] extends [never]
  ? BrandId
  : BrandIdOf<RegisteredRegistry>;

/** Feature keys of the registered registry, or `string` when none is registered. */
export type RegisteredFeatureKey = [RegisteredRegistry] extends [never]
  ? string
  : FeatureKeyOf<RegisteredRegistry>;
