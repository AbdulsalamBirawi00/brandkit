import "server-only";

import { isFeatureEnabled } from "@brandkit/core";
import { notFound } from "next/navigation";

import type { ModuleKey } from "@/brand/registry";
import { getBrand } from "@/brand/resolver";

/**
 * Page guard for a feature-gated module (P5-06). A tenant without the feature gets a 404 and
 * never sees the module in its navigation.
 *
 * UI only: this hides pages, it does not protect data. Brand features are public presentation
 * config. The backend must check the tenant's plan and the user's permissions on every
 * payments, cards and analytics request, whatever this page shows.
 */
export async function requireModule(key: ModuleKey) {
  const brand = await getBrand();
  if (!isFeatureEnabled(brand, key)) notFound();
  return brand;
}
