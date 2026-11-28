/**
 * Brand definition and registry checks (P1-13, P1-14; G-09, G-22, A-07).
 *
 * `defineBrand` is typing help only. `defineBrandRegistry` checks the structure every resolver
 * relies on: record keys equal brand IDs, the default brand exists, every parent exists, no
 * inheritance loops, and no chain deeper than {@link MAX_INHERITANCE_DEPTH}.
 */
import {
  BrandKitError,
  BrandKitErrorCode,
  BrandNotFoundError,
  CircularInheritanceError,
} from "./errors";
import { isValidBrandId } from "./policy";
import type { BrandConfigInput, BrandRegistry } from "./types";

/** Most `extends` hops allowed from a brand to its root ancestor (plan §8 rule 8). */
export const MAX_INHERITANCE_DEPTH = 8;

/**
 * Declares one brand with full type checking and literal types kept (`id: "acme"`, not
 * `string`). Returns the brand unchanged; structural checks happen in `defineBrandRegistry`.
 */
export function defineBrand<const T extends BrandConfigInput>(brand: T): T {
  return brand;
}

/** Brand map where every key equals its brand's `id`, checked at compile time. */
export type BrandMap<B> = { [K in keyof B]: BrandConfigInput & { id: K } };

/**
 * Declares the registry. At compile time, `defaultBrand` must be one of the keys and every
 * brand's `id` must equal its key. At runtime, it also checks parents, loops and depth.
 *
 * @throws {BrandKitError} `BK_E_INVALID_BRAND_ID`, `BK_E_ID_MISMATCH`, `BK_E_BRAND_NOT_FOUND`,
 * `BK_E_PARENT_NOT_FOUND` or `BK_E_INHERITANCE_TOO_DEEP`.
 * @throws {CircularInheritanceError} `BK_E_CIRCULAR_INHERITANCE`.
 */
export function defineBrandRegistry<
  const B extends BrandMap<B>,
  const D extends keyof B & string,
>(registry: { defaultBrand: D; brands: B }): { defaultBrand: D; brands: B } {
  assertRegistry(registry as unknown as BrandRegistry);
  return registry;
}

/** IDs of every brand in a registry, e.g. `"acme" | "acme-premium"`. */
export type BrandIdOf<R extends BrandRegistry> = keyof R["brands"] & string;

type FeaturesOf<T> = T extends { features?: infer F } ? keyof NonNullable<F> : never;

/** Every feature key used by any brand in a registry, e.g. `"payments" | "cards"`. */
export type FeatureKeyOf<R extends BrandRegistry> = {
  [K in keyof R["brands"]]: FeaturesOf<R["brands"][K]>;
}[keyof R["brands"]] &
  string;

function hasBrand(registry: BrandRegistry, id: string): boolean {
  return Object.hasOwn(registry.brands, id);
}

/**
 * Brand IDs from the root ancestor down to `id`, e.g. `["acme", "acme-premium"]`.
 *
 * @throws the same errors as {@link defineBrandRegistry} for the chain it walks.
 */
export function getLineage(registry: BrandRegistry, id: string): string[] {
  if (!hasBrand(registry, id)) throw new BrandNotFoundError(id);
  const chain: string[] = [id];
  let current = registry.brands[id];
  while (current?.extends !== undefined) {
    const parent = current.extends;
    const previous = chain[chain.length - 1] ?? id;
    if (chain.includes(parent)) {
      const start = chain.indexOf(parent);
      throw new CircularInheritanceError([...chain.slice(start), parent]);
    }
    if (!hasBrand(registry, parent)) {
      throw new BrandKitError(
        BrandKitErrorCode.ParentNotFound,
        `Brand "${previous}" extends "${parent}", which is not in the registry.`,
      );
    }
    chain.push(parent);
    if (chain.length - 1 > MAX_INHERITANCE_DEPTH) {
      throw new BrandKitError(
        BrandKitErrorCode.InheritanceTooDeep,
        `Brand "${id}" inherits through more than ${MAX_INHERITANCE_DEPTH} levels: ${chain.join(" → ")}.`,
      );
    }
    current = registry.brands[parent];
  }
  return chain.reverse();
}

/** Runtime structural checks shared by `defineBrandRegistry` and the resolver. */
export function assertRegistry(registry: BrandRegistry): void {
  for (const [key, brand] of Object.entries(registry.brands)) {
    if (!isValidBrandId(key)) {
      throw new BrandKitError(
        BrandKitErrorCode.InvalidBrandId,
        `Registry key "${key}" is not a valid brand ID (^[a-z0-9][a-z0-9-]{0,62}$).`,
      );
    }
    if (brand.id !== key) {
      throw new BrandKitError(
        BrandKitErrorCode.IdMismatch,
        `Registry key "${key}" holds a brand with id "${brand.id}". They must be equal.`,
      );
    }
  }
  if (!hasBrand(registry, registry.defaultBrand)) {
    throw new BrandKitError(
      BrandKitErrorCode.BrandNotFound,
      `defaultBrand "${registry.defaultBrand}" is not in the registry.`,
    );
  }
  for (const key of Object.keys(registry.brands)) {
    getLineage(registry, key);
  }
}
