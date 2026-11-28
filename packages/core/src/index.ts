/**
 * @brandkit/core — framework-free entry (no Zod; see plan G-11).
 * Registry, inheritance, resolution, tokens and CSS land here from P1-13 on.
 */

export type * from "./types";

/** Version of the brand configuration schema this build understands (plan A-05). */
export const BRAND_SCHEMA_VERSION = 1 as const;
