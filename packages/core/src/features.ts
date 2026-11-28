/**
 * Feature flags and navigation visibility (P1-22, G-08).
 *
 * Presentation only. A hidden menu item or disabled feature flag is never an authorization rule:
 * the host app's backend must still check permissions (plan §21 rule 5).
 */
import type { BrandConfig, BrandNavigationItem } from "./types";

type Features = Readonly<Record<string, boolean>> | undefined;

/** True only when the brand sets `features[key]` to `true`. A missing key counts as off (G-08). */
export function isFeatureEnabled(brand: Pick<BrandConfig, "features">, key: string): boolean {
  const features = brand.features;
  return features !== undefined && Object.hasOwn(features, key) && features[key] === true;
}

function isShown(item: BrandNavigationItem, features: Features): boolean {
  if (item.visible === false) return false;
  if (item.feature === undefined) return true;
  return (
    features !== undefined &&
    Object.hasOwn(features, item.feature) &&
    features[item.feature] === true
  );
}

/**
 * Returns the navigation tree with hidden items removed (G-08):
 *
 * - an item shows only if `visible !== false` and its `feature` (if any) is `true`;
 * - a hidden item hides its whole subtree;
 * - an item without `href` whose children are all hidden is hidden too;
 * - an item left with no visible children loses its `children` key.
 *
 * Returns new objects; the input (often a frozen resolved brand) is never modified.
 */
export function filterNavigation(
  items: readonly BrandNavigationItem[] | undefined,
  features: Features,
): BrandNavigationItem[] {
  const out: BrandNavigationItem[] = [];
  for (const item of items ?? []) {
    if (!isShown(item, features)) continue;
    const { children, ...rest } = item;
    if (children === undefined || children.length === 0) {
      out.push({ ...rest });
      continue;
    }
    const visibleChildren = filterNavigation(children, features);
    if (visibleChildren.length > 0) out.push({ ...rest, children: visibleChildren });
    else if (item.href !== undefined) out.push({ ...rest });
  }
  return out;
}
