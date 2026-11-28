import { defineBrand } from "../registry";

/** Orbit Bank: Arabic, right-to-left (A-01), green, sidebar at the end, minimal login. */
export const orbit = defineBrand({
  id: "orbit",
  company: { name: "بنك أوربت", legalName: "Orbit Bank", website: "https://orbit.example" },
  locale: { lang: "ar-SA", dir: "rtl" },
  assets: { logo: "/brands/orbit/logo.svg", favicon: "/brands/orbit/favicon.png" },
  theme: {
    defaultMode: "light",
    modes: {
      light: {
        colors: { primary: "#047857", background: "#ffffff", foreground: "#052e16" },
        font: { family: "'IBM Plex Sans Arabic', 'Noto Sans Arabic', sans-serif" },
        radius: { md: "6px" },
      },
      dark: {
        colors: { primary: "#34d399", background: "#02140d", foreground: "#d1fae5" },
      },
    },
  },
  layout: {
    sidebar: { enabled: true, position: "end", collapsible: true, defaultCollapsed: false },
    footer: { enabled: true, text: "© بنك أوربت" },
    navigation: [
      { id: "home", label: "الرئيسية", href: "/" },
      { id: "payments", label: "المدفوعات", href: "/payments", feature: "payments" },
      { id: "cards", label: "البطاقات", href: "/cards", feature: "cards" },
      { id: "analytics", label: "التحليلات", href: "/analytics", feature: "analytics" },
    ],
  },
  login: { title: "تسجيل الدخول", layout: "minimal" },
  head: { titleTemplate: "%s · بنك أوربت" },
  features: { payments: true, cards: true, analytics: true },
});
