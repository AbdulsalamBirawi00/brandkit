import { BrandCard } from "@brandkit/ui";

import { getBrand } from "@/brand/resolver";
import { getCopy } from "@/lib/copy";
import { MONTHLY_SPENDING, SPENDING_BY_CATEGORY } from "@/lib/data";
import { getFormatters } from "@/lib/format";
import { requireModule } from "@/lib/modules";

export async function generateMetadata() {
  return { title: getCopy((await getBrand()).locale?.lang).analytics };
}

/** Analytics module (feature `analytics`). UI only: the analytics API enforces the plan. */
export default async function AnalyticsPage() {
  const brand = await requireModule("analytics");
  const copy = getCopy(brand.locale?.lang);
  const f = getFormatters(brand);
  const max = Math.max(...MONTHLY_SPENDING.map((point) => point.amount));
  const total = SPENDING_BY_CATEGORY.reduce((sum, row) => sum + row.amount, 0);
  return (
    <>
      <h1 className="m-0 text-3xl font-semibold">{copy.analytics}</h1>
      <BrandCard as="section" heading={copy.monthlySpending}>
        {/* Bars use the tenant's primary color; the table below carries the same numbers. */}
        <div aria-hidden className="flex h-48 items-end gap-3">
          {MONTHLY_SPENDING.map((point, index) => (
            <div
              key={point.month}
              className="flex h-full flex-1 flex-col items-center justify-end gap-2"
            >
              <div
                className={`w-full rounded-t-md ${index === MONTHLY_SPENDING.length - 1 ? "bg-primary" : "bg-primary/40"}`}
                style={{ blockSize: `${Math.round((point.amount / max) * 100)}%` }}
              />
              <span className="text-muted-foreground text-xs">{f.month(point.month)}</span>
            </div>
          ))}
        </div>
        <table className="sr-only">
          <caption>{copy.monthlySpending}</caption>
          <thead>
            <tr>
              <th scope="col">{copy.month}</th>
              <th scope="col">{copy.amount}</th>
            </tr>
          </thead>
          <tbody>
            {MONTHLY_SPENDING.map((point) => (
              <tr key={point.month}>
                <td>{f.month(point.month)}</td>
                <td>{f.money(point.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </BrandCard>
      <BrandCard as="section" heading={copy.byCategory}>
        <ul className="m-0 grid list-none gap-3 p-0">
          {SPENDING_BY_CATEGORY.map((row) => (
            <li key={row.category} className="grid gap-1">
              <div className="flex justify-between text-sm">
                <span>{copy.categories[row.category]}</span>
                <span className="tabular-nums">
                  {f.compact(row.amount)} · {f.percent(row.amount / total)}
                </span>
              </div>
              <div aria-hidden className="bg-muted h-2 overflow-hidden rounded-full">
                <div
                  className="bg-secondary h-full rounded-full"
                  style={{ inlineSize: `${Math.round((row.amount / total) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      </BrandCard>
    </>
  );
}
