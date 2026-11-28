/** Typed dot paths into a resolved brand, for `useBrandValue` (P2-08). */
import type { ResolvedBrand } from "@brandkit/core";

type Leaf = string | number | boolean | null | undefined | readonly unknown[];
type Depth = [never, 0, 1, 2, 3, 4];

/** Every dot path into `T`, e.g. `"company.name"` or `"theme.modes.light.colors.primary"`. */
export type BrandPath<T = ResolvedBrand, D extends number = 5> = [D] extends [never]
  ? never
  : {
      [K in keyof T & string]: NonNullable<T[K]> extends Leaf
        ? K
        : K | `${K}.${BrandPath<NonNullable<T[K]>, Depth[D]>}`;
    }[keyof T & string];

/** The value type at a dot path; `undefined` is added when any step on the way is optional. */
export type BrandPathValue<T, P extends string> = P extends `${infer Head}.${infer Rest}`
  ? Head extends keyof T
    ? BrandPathValue<NonNullable<T[Head]>, Rest> | (undefined extends T[Head] ? undefined : never)
    : undefined
  : P extends keyof T
    ? T[P]
    : undefined;

/** Reads a dot path using own properties only (no prototype lookups). */
export function getAtPath(source: unknown, path: string): unknown {
  let current: unknown = source;
  for (const key of path.split(".")) {
    if (current === null || typeof current !== "object" || !Object.hasOwn(current, key)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}
