/**
 * Fictional data for the demo. Every tenant sees the same numbers in its own currency, language
 * and number format; a real app would load them from its API.
 */
export type CategoryKey = "salary" | "software" | "travel" | "office" | "payroll" | "marketing";

export interface Transaction {
  id: string;
  date: string;
  merchant: string;
  category: CategoryKey;
  amount: number;
}

export const ACCOUNTS = [
  { id: "operating", name: "Operating", number: "•• 4821", balance: 182_450.32 },
  { id: "reserve", name: "Reserve", number: "•• 1190", balance: 64_000 },
  { id: "payroll", name: "Payroll", number: "•• 7734", balance: 38_215.9 },
] as const;

export const TOTAL_BALANCE = ACCOUNTS.reduce((sum, account) => sum + account.balance, 0);
export const MONTH_INCOME = 96_400;
export const MONTH_SPENDING = 71_385.45;

export const TRANSACTIONS: Transaction[] = [
  { id: "t1", date: "2026-11-28", merchant: "Northwind Ltd", category: "salary", amount: 48_200 },
  { id: "t2", date: "2026-11-27", merchant: "Cloudly", category: "software", amount: -1_249.99 },
  { id: "t3", date: "2026-11-26", merchant: "SkyRoute Air", category: "travel", amount: -3_812.4 },
  { id: "t4", date: "2026-11-25", merchant: "Team payroll", category: "payroll", amount: -52_300 },
  { id: "t5", date: "2026-11-24", merchant: "Paper & Co", category: "office", amount: -286.15 },
  { id: "t6", date: "2026-11-22", merchant: "AdSpark", category: "marketing", amount: -4_500 },
];

export const SCHEDULED = [
  { id: "s1", date: "2026-12-05", payee: "Harbor Rent LLC", amount: 8_500 },
  { id: "s2", date: "2026-12-10", payee: "Cloudly", amount: 1_249.99 },
  { id: "s3", date: "2026-12-25", payee: "Team payroll", amount: 52_300 },
] as const;

export const CARDS = [
  {
    id: "c1",
    label: "Operations",
    last4: "4821",
    holder: "SAM RIVERA",
    limit: 20_000,
    used: 12_640,
    frozen: false,
  },
  {
    id: "c2",
    label: "Travel",
    last4: "9902",
    holder: "SAM RIVERA",
    limit: 8_000,
    used: 3_812.4,
    frozen: true,
  },
] as const;

/** Spending per month, oldest first (months as ISO dates, formatted per locale). */
export const MONTHLY_SPENDING = [
  { month: "2026-06-01", amount: 58_200 },
  { month: "2026-07-01", amount: 61_950 },
  { month: "2026-08-01", amount: 55_400 },
  { month: "2026-09-01", amount: 66_780 },
  { month: "2026-10-01", amount: 68_640 },
  { month: "2026-11-01", amount: 71_385 },
] as const;

export const SPENDING_BY_CATEGORY: { category: CategoryKey; amount: number }[] = [
  { category: "payroll", amount: 52_300 },
  { category: "marketing", amount: 8_100 },
  { category: "travel", amount: 5_450 },
  { category: "software", amount: 3_900 },
  { category: "office", amount: 1_635 },
];
