/**
 * Brand resolution (P1-16, P1-17; G-12, G-17, A-09).
 *
 * `resolveBrand` walks the `extends` chain, merges from the root ancestor down, and returns a
 * deeply frozen {@link ResolvedBrand}. Results are memoized per registry object and brand ID:
 * pure data, never keyed by request or hostname, so they are safe to share across requests.
 */
import { BrandKitErrorCode, BrandKitValidationError } from "./errors";
import type { BrandKitIssue } from "./errors";
import { mergeBrandConfig, mergeDeep } from "./merge";
import { getLineage } from "./registry";
import type { BrandConfigInput, BrandRegistry, ResolvedBrand } from "./types";

const cache = new WeakMap<BrandRegistry, Map<string, ResolvedBrand>>();

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

/** Inheritance rule 10: the merged result must be a complete brand. */
function checkComplete(id: string, brand: BrandConfigInput): void {
  const issues: BrandKitIssue[] = [];
  const base = ["brands", id];
  if (typeof brand.company?.name !== "string") {
    issues.push({
      code: BrandKitErrorCode.InvalidType,
      path: [...base, "company", "name"],
      message: "Required: no brand in this inheritance chain sets company.name.",
    });
  }
  if (brand.theme?.modes?.light === undefined) {
    issues.push({
      code: BrandKitErrorCode.InvalidType,
      path: [...base, "theme", "modes", "light"],
      message: "Required: no brand in this inheritance chain sets theme.modes.light.",
    });
  }
  if (issues.length > 0) throw new BrandKitValidationError(issues);
}

function build(registry: BrandRegistry, id: string): ResolvedBrand {
  const lineage = getLineage(registry, id);
  const [rootId = id, ...descendants] = lineage;
  // Copy the root so the result shares nothing with the registry (merge copies the rest).
  let merged = mergeDeep(registry.brands[rootId], undefined) as BrandConfigInput;
  for (const brandId of descendants) {
    merged = mergeBrandConfig(merged, registry.brands[brandId] as BrandConfigInput);
  }
  checkComplete(id, merged);

  const { extends: _parent, ...rest } = merged;
  return deepFreeze({ ...rest, id, lineage } as ResolvedBrand);
}

/**
 * Resolves a brand by ID: applies its `extends` chain (plan §8 rules), strips `extends`, adds
 * `lineage`, checks the result is complete, and deep-freezes it. Repeated calls with the same
 * registry object and ID return the same object.
 *
 * Resolution trusts the registry's shape. Validate configs from JSON, a database or an API with
 * `validateRegistry` from `@brandkit/core/validate` first.
 *
 * @throws {BrandNotFoundError} `BK_E_BRAND_NOT_FOUND` when `id` is not in the registry.
 * @throws {BrandKitValidationError} when the merged brand lacks `company.name` or `theme.modes.light`.
 */
export function resolveBrand(registry: BrandRegistry, id: string): ResolvedBrand {
  let byId = cache.get(registry);
  if (byId === undefined) {
    byId = new Map();
    cache.set(registry, byId);
  }
  const cached = byId.get(id);
  if (cached !== undefined) return cached;

  const resolved = build(registry, id);
  byId.set(id, resolved);
  return resolved;
}

/** Resolves the registry's `defaultBrand`. */
export function getDefaultBrand(registry: BrandRegistry): ResolvedBrand {
  return resolveBrand(registry, registry.defaultBrand);
}
