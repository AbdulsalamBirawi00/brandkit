import { PORT } from "../playwright.config";

export type Module = "payments" | "cards" | "analytics";

export interface Tenant {
  host: string;
  company: string;
  lang: string;
  dir: "ltr" | "rtl";
  /** Mode in the server HTML with no cookie. */
  mode: "light" | "dark";
  /** Light-mode primary color as the browser reports it. */
  primary: string;
  sidebar: "start" | "end" | "none";
  login: "centered" | "split" | "minimal";
  modules: Module[];
  overviewTitle: string;
  /** A currency amount as this tenant formats it (total balance). */
  balance: RegExp;
}

export const MODULES: Module[] = ["payments", "cards", "analytics"];

export const TENANTS: Tenant[] = [
  {
    host: "acme",
    company: "Acme Finance",
    lang: "en-US",
    dir: "ltr",
    mode: "light",
    primary: "rgb(30, 58, 138)",
    sidebar: "start",
    login: "split",
    modules: ["payments", "cards", "analytics"],
    overviewTitle: "Overview · Acme Finance",
    balance: /\$284,666\.22/,
  },
  {
    host: "nova",
    company: "Nova Pay",
    lang: "en-GB",
    dir: "ltr",
    mode: "dark",
    primary: "rgb(190, 24, 93)",
    sidebar: "none",
    login: "centered",
    modules: ["payments", "cards"],
    overviewTitle: "Nova Pay — Overview",
    balance: /£284,666\.22/,
  },
  {
    host: "orbit",
    company: "بنك أوربت",
    lang: "ar-SA",
    dir: "rtl",
    mode: "light",
    primary: "rgb(4, 120, 87)",
    sidebar: "end",
    login: "minimal",
    modules: ["payments", "analytics"],
    overviewTitle: "نظرة عامة · بنك أوربت",
    balance: /٢٨٤٬٦٦٦٫٢٢/,
  },
];

export const urlFor = (host: string, path = "/") => `http://${host}.localhost:${PORT}${path}`;
