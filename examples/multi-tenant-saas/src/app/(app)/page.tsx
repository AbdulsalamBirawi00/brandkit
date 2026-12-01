import { Feature } from "@brandkit/react";
import { BrandCard } from "@brandkit/ui";
import Link from "next/link";

import { getBrand } from "@/brand/resolver";
import { getCopy } from "@/lib/copy";
import {
  ACCOUNTS,
  MONTH_INCOME,
  MONTH_SPENDING,
  MONTHLY_SPENDING,
  TOTAL_BALANCE,
  TRANSACTIONS,
} from "@/lib/data";
import { getFormatters } from "@/lib/format";

export async function generateMetadata() {
  return { title: getCopy((await getBrand()).locale?.lang).overview };
}

/** Overview. A Server Component: Tailwind utilities and @brandkit/ui, no client JavaScript. */
export default async function OverviewPage() {
  const brand = await getBrand();
  const copy = getCopy(brand.locale?.lang);
  const f = getFormatters(brand);
  const last = MONTHLY_SPENDING.at(-1)?.amount ?? 0;
  const previous = MONTHLY_SPENDING.at(-2)?.amount ?? last;

  const stats = [
    { label: copy.totalBalance, value: f.money(TOTAL_BALANCE) },
    { label: copy.income, value: f.money(MONTH_INCOME) },
    { label: copy.spending, value: f.money(MONTH_SPENDING) },
  ];

  return (
    <>
      <div>
        <h1 className="m-0 text-3xl font-semibold">{copy.overview}</h1>
        <p className="text-muted-foreground m-0 mt-1">{copy.welcome}</p>
      </div>

      <section aria-label={copy.totalBalance} className="grid gap-4 sm:grid-cols-3">
        {stats.map((stat, index) => (
          <div
            key={stat.label}
            className={`rounded-lg p-5 shadow-card ${index === 0 ? "bg-primary text-on-primary" : "border-border bg-surface text-surface-foreground border"}`}
          >
            <p className={`m-0 text-sm ${index === 0 ? "" : "text-muted-foreground"}`}>
              {stat.label}
            </p>
            <p className="m-0 mt-2 text-2xl font-semibold tabular-nums">{stat.value}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <BrandCard as="section" heading={copy.recent} className="lg:col-span-2">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-muted-foreground text-start">
                <th scope="col" className="pb-2 text-start font-medium">
                  {copy.date}
                </th>
                <th scope="col" className="pb-2 text-start font-medium">
                  {copy.description}
                </th>
                <th scope="col" className="pb-2 text-start font-medium">
                  {copy.category}
                </th>
                <th scope="col" className="pb-2 text-end font-medium">
                  {copy.amount}
                </th>
              </tr>
            </thead>
            <tbody>
              {TRANSACTIONS.map((tx) => (
                <tr key={tx.id} className="border-border border-t">
                  <td className="py-2.5 whitespace-nowrap">{f.date(tx.date)}</td>
                  <td className="py-2.5" dir="auto">
                    {tx.merchant}
                  </td>
                  <td className="text-muted-foreground py-2.5">{copy.categories[tx.category]}</td>
                  <td
                    className={`py-2.5 text-end font-medium whitespace-nowrap tabular-nums ${tx.amount > 0 ? "text-success" : ""}`}
                  >
                    {f.signed(tx.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </BrandCard>

        <BrandCard as="section" heading={copy.accounts}>
          <ul className="m-0 grid list-none gap-3 p-0">
            {ACCOUNTS.map((account) => (
              <li key={account.id} className="flex items-baseline justify-between gap-3">
                <span>
                  {account.name}{" "}
                  <span className="text-muted-foreground text-sm" dir="ltr">
                    {account.number}
                  </span>
                </span>
                <span className="font-medium tabular-nums">{f.money(account.balance)}</span>
              </li>
            ))}
          </ul>
        </BrandCard>
      </div>

      <section aria-labelledby="modules-heading" className="grid gap-4">
        <h2 id="modules-heading" className="m-0 text-xl font-semibold">
          {copy.modules}
        </h2>
        {/*
          Each tile shows only when the tenant has the feature. UI only: the backend still
          checks the tenant's plan on every payments, cards and analytics request.
        */}
        <div className="grid gap-4 md:grid-cols-3">
          <Feature name="payments">
            <BrandCard as="article" heading={copy.payments} headingAs="h3">
              <p className="text-muted-foreground m-0">{copy.paymentsBlurb}</p>
              <ModuleLink href="/payments" label={copy.sendMoney} />
            </BrandCard>
          </Feature>
          <Feature name="cards">
            <BrandCard as="article" heading={copy.cards} headingAs="h3">
              <p className="text-muted-foreground m-0">{copy.cardsBlurb}</p>
              <ModuleLink href="/cards" label={`${copy.open}: ${copy.cards}`} />
            </BrandCard>
          </Feature>
          <Feature name="analytics">
            <BrandCard as="article" heading={copy.analytics} headingAs="h3">
              <p className="text-muted-foreground m-0">{copy.analyticsBlurb}</p>
              <p className="m-0 text-2xl font-semibold tabular-nums">
                {f.percent((last - previous) / previous)}
              </p>
              <ModuleLink href="/analytics" label={`${copy.open}: ${copy.analytics}`} />
            </BrandCard>
          </Feature>
        </div>
      </section>
    </>
  );
}

/** A link styled as a BrandButton: @brandkit/ui's classes work on any element. */
function ModuleLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="bk-button mt-auto self-start"
      data-variant="secondary"
      data-size="sm"
    >
      {label}
    </Link>
  );
}
