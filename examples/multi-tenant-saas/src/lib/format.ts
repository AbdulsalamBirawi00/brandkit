import type { ResolvedBrand } from "@brandkit/core";

/**
 * Number and date formatting from the brand's language and its `metadata.currency`. Called from
 * Server Components only, so the server's output is final and cannot differ on hydration.
 */
export function getFormatters(brand: Pick<ResolvedBrand, "locale" | "metadata">) {
  const lang = brand.locale?.lang ?? "en";
  const currency = typeof brand.metadata?.currency === "string" ? brand.metadata.currency : "USD";
  const money = new Intl.NumberFormat(lang, { style: "currency", currency });
  const signed = new Intl.NumberFormat(lang, {
    style: "currency",
    currency,
    signDisplay: "always",
  });
  const compact = new Intl.NumberFormat(lang, {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const date = new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", timeZone: "UTC" });
  const month = new Intl.DateTimeFormat(lang, { month: "short", timeZone: "UTC" });
  const percent = new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 0 });
  return {
    currency,
    money: (value: number) => money.format(value),
    signed: (value: number) => signed.format(value),
    compact: (value: number) => compact.format(value),
    date: (iso: string) => date.format(new Date(iso)),
    month: (iso: string) => month.format(new Date(iso)),
    percent: (value: number) => percent.format(value),
  };
}
