import { getBrandLayout, isFeatureEnabled } from "@brandkit/core";
import { BrandCard } from "@brandkit/ui";

import type { ModuleKey } from "@/brand/registry";
import { getBrand } from "@/brand/resolver";
import { getCopy } from "@/lib/copy";
import { getFormatters } from "@/lib/format";

export async function generateMetadata() {
  return { title: getCopy((await getBrand()).locale?.lang).settings };
}

const MODULES: ModuleKey[] = ["payments", "cards", "analytics"];

/** Workspace settings: what this tenant's config says, read on the server. */
export default async function SettingsPage() {
  const brand = await getBrand();
  const copy = getCopy(brand.locale?.lang);
  const f = getFormatters(brand);
  const layout = getBrandLayout(brand);
  const facts: [string, string][] = [
    [copy.company, brand.company.legalName ?? brand.company.name],
    [copy.plan, String(brand.metadata?.plan ?? "—")],
    [copy.currency, f.currency],
    [copy.language, brand.locale?.lang ?? "—"],
    [copy.direction, brand.locale?.dir ?? "ltr"],
    [copy.sidebar, layout.sidebar.enabled ? layout.sidebar.position : "—"],
  ];
  return (
    <>
      <h1 className="m-0 text-3xl font-semibold">{copy.settings}</h1>
      <div className="grid gap-6 lg:grid-cols-2">
        <BrandCard as="section" heading={copy.workspace}>
          <dl className="m-0 grid gap-2">
            {facts.map(([term, value]) => (
              <div key={term} className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{term}</dt>
                <dd className="m-0 font-medium" dir="auto">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </BrandCard>
        <BrandCard as="section" heading={copy.modules}>
          <ul className="m-0 grid list-none gap-2 p-0">
            {MODULES.map((key) => {
              const on = isFeatureEnabled(brand, key);
              return (
                <li key={key} className="flex items-center justify-between gap-4">
                  <span>{copy[key]}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-sm font-medium ${on ? "bg-success text-on-success" : "bg-muted text-muted-foreground"}`}
                  >
                    {on ? copy.enabled : copy.disabled}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="text-muted-foreground m-0 text-sm">{copy.notInPlan}</p>
        </BrandCard>
      </div>
    </>
  );
}
