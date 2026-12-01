import { getBrand } from "@/brand/resolver";
import { CardControls } from "@/components/shell";
import { getCopy } from "@/lib/copy";
import { CARDS } from "@/lib/data";
import { getFormatters } from "@/lib/format";
import { requireModule } from "@/lib/modules";

export async function generateMetadata() {
  return { title: getCopy((await getBrand()).locale?.lang).cards };
}

/** Cards module (feature `cards`). UI only: the cards API enforces the plan. */
export default async function CardsPage() {
  const brand = await requireModule("cards");
  const copy = getCopy(brand.locale?.lang);
  const f = getFormatters(brand);
  return (
    <>
      <h1 className="m-0 text-3xl font-semibold">{copy.cards}</h1>
      <ul className="m-0 grid list-none gap-6 p-0 md:grid-cols-2">
        {CARDS.map((card) => (
          <li
            key={card.id}
            className="border-border bg-surface text-surface-foreground grid gap-4 rounded-lg border p-5 shadow-card"
          >
            {/* The card face: a gradient between the tenant's primary and secondary colors. */}
            <div className="from-primary to-secondary text-on-primary grid aspect-[1.586] content-between rounded-lg bg-linear-to-br p-5 rtl:bg-linear-to-bl">
              <div className="flex items-start justify-between">
                <h2 className="m-0 text-lg font-semibold">{card.label}</h2>
                <span className="text-sm font-semibold tracking-wide">{brand.company.name}</span>
              </div>
              <div dir="ltr" className="grid gap-1 text-start rtl:text-end">
                <span className="font-mono text-lg tracking-widest">
                  •••• •••• •••• {card.last4}
                </span>
                <span className="text-sm tracking-wider">{card.holder}</span>
              </div>
            </div>
            <div className="grid gap-2">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{copy.limit}</span>
                <span className="tabular-nums">
                  {f.money(card.used)} / {f.money(card.limit)}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={`${copy.limit}: ${card.label}`}
                aria-valuemin={0}
                aria-valuemax={card.limit}
                aria-valuenow={card.used}
                className="bg-muted h-2 overflow-hidden rounded-full"
              >
                <div
                  className="bg-primary h-full rounded-full"
                  style={{ inlineSize: `${Math.round((card.used / card.limit) * 100)}%` }}
                />
              </div>
            </div>
            <CardControls initiallyFrozen={card.frozen} label={card.label} />
          </li>
        ))}
      </ul>
    </>
  );
}
