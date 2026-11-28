/**
 * Deep merge for brand inheritance (plan §8 rules 1–4 and 9, G-21).
 *
 * 1. Plain objects merge recursively.
 * 2. Arrays replace the parent array.
 * 3. Scalars replace parent values.
 * 4. `undefined` never erases a parent value.
 * 9. `__proto__`, `constructor` and `prototype` keys are ignored, so untrusted JSON cannot
 *    pollute prototypes.
 *
 * The result shares no objects or arrays with either input, so freezing or mutating it can
 * never reach a config another brand (or request) is using.
 */
import type { BrandConfigInput } from "./types";

const UNSAFE_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);

type PlainObject = Record<string, unknown>;

/** True for `{}` literals and `Object.create(null)` objects; false for arrays, class instances, etc. */
export function isPlainObject(value: unknown): value is PlainObject {
  if (value === null || typeof value !== "object") return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function safeKeys(value: PlainObject): string[] {
  return Object.keys(value).filter((key) => !UNSAFE_KEYS.has(key));
}

/** Copies plain objects and arrays recursively, dropping unsafe keys. Other values pass through. */
function clone(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(clone);
  if (!isPlainObject(value)) return value;
  const out: PlainObject = {};
  for (const key of safeKeys(value)) {
    out[key] = clone(value[key]);
  }
  return out;
}

/** Merges `override` over `base` with the rules above. Neither input is modified. */
export function mergeDeep(base: unknown, override: unknown): unknown {
  if (override === undefined) return clone(base);
  if (!isPlainObject(base) || !isPlainObject(override)) return clone(override);

  const out: PlainObject = {};
  for (const key of safeKeys(base)) {
    out[key] = clone(base[key]);
  }
  for (const key of safeKeys(override)) {
    const next = override[key];
    if (next === undefined) continue;
    out[key] = Object.hasOwn(out, key) ? mergeDeep(out[key], next) : clone(next);
  }
  return out;
}

/**
 * Merges a child brand over its parent using the inheritance rules. `id` and `extends` follow
 * the same rules here; `resolveBrand` sets the final `id`, strips `extends` and adds `lineage`.
 *
 * @example
 * mergeBrandConfig(acme, { id: "acme-premium", theme: { modes: { light: { colors: { primary: "#000" } } } } });
 */
export function mergeBrandConfig(
  parent: BrandConfigInput,
  child: BrandConfigInput,
): BrandConfigInput {
  return mergeDeep(parent, child) as BrandConfigInput;
}
