import { BrandCard } from "@brandkit/ui";

import { getBrand } from "@/brand/resolver";
import { PaymentForm } from "@/components/shell";
import { getCopy } from "@/lib/copy";
import { SCHEDULED } from "@/lib/data";
import { getFormatters } from "@/lib/format";
import { requireModule } from "@/lib/modules";

export async function generateMetadata() {
  return { title: getCopy((await getBrand()).locale?.lang).payments };
}

/** Payments module (feature `payments`). UI only: the payments API enforces the plan. */
export default async function PaymentsPage() {
  const brand = await requireModule("payments");
  const copy = getCopy(brand.locale?.lang);
  const f = getFormatters(brand);
  return (
    <>
      <h1 className="m-0 text-3xl font-semibold">{copy.payments}</h1>
      <div className="grid gap-6 lg:grid-cols-2">
        <BrandCard as="section" heading={copy.sendMoney}>
          <PaymentForm currency={f.currency} />
        </BrandCard>
        <BrandCard as="section" heading={copy.scheduled}>
          <ul className="m-0 grid list-none gap-3 p-0">
            {SCHEDULED.map((payment) => (
              <li
                key={payment.id}
                className="border-border flex items-center justify-between gap-3 border-b pb-3 last:border-b-0"
              >
                <span>
                  <span className="block font-medium" dir="auto">
                    {payment.payee}
                  </span>
                  <span className="text-muted-foreground text-sm">{f.date(payment.date)}</span>
                </span>
                <span className="font-medium tabular-nums">{f.money(payment.amount)}</span>
              </li>
            ))}
          </ul>
        </BrandCard>
      </div>
    </>
  );
}
