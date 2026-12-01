import { PORT } from "../playwright.config";

export interface Tenant {
  host: string;
  brand: string;
  company: string;
  lang: string;
  dir: "ltr" | "rtl";
  /** Mode in the server HTML with no cookie. */
  mode: "light" | "dark";
  title: string;
}

export const TENANTS: Tenant[] = [
  {
    host: "acme",
    brand: "acme",
    company: "Acme Finance",
    lang: "en",
    dir: "ltr",
    mode: "light",
    title: "Home · Acme Finance",
  },
  {
    host: "premium",
    brand: "acme-premium",
    company: "Acme Premium",
    lang: "en",
    dir: "ltr",
    mode: "dark",
    title: "Home · Acme Premium",
  },
  {
    host: "nova",
    brand: "nova",
    company: "Nova Pay",
    lang: "en-GB",
    dir: "ltr",
    mode: "light",
    title: "Nova Pay — Home",
  },
  {
    host: "orbit",
    brand: "orbit",
    company: "بنك أوربت",
    lang: "ar-SA",
    dir: "rtl",
    mode: "light",
    title: "Home · بنك أوربت",
  },
];

export const urlFor = (host: string, path = "/") => `http://${host}.localhost:${PORT}${path}`;
