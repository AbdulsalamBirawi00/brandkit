import { defineBrand } from "@brandkit/core";
import { minimalTheme, withColors } from "@brandkit/themes";

const ARABIC_FONT = "'IBM Plex Sans Arabic', 'Noto Sans Arabic', 'Segoe UI', Tahoma, sans-serif";
const green = withColors(minimalTheme, {
  light: { primary: "#047857", secondary: "#0f766e", surface: "#f6faf8", muted: "#ecf5f0" },
  dark: { primary: "#34d399", secondary: "#5eead4", surface: "#0c1a14", muted: "#12261d" },
});

/**
 * Orbit Bank: Arabic and right-to-left (A-01), minimal preset in green with an Arabic font,
 * sidebar at the end (the left edge in RTL), minimal login. Payments and analytics; no cards.
 */
export const orbit = defineBrand({
  id: "orbit",
  company: { name: "بنك أوربت", legalName: "Orbit Bank", website: "https://orbit.example" },
  locale: { lang: "ar-SA", dir: "rtl" },
  assets: {
    logo: "/brands/orbit/logo.svg",
    logoDark: "/brands/orbit/logo-dark.svg",
    favicon: "/brands/orbit/favicon.png",
  },
  theme: {
    ...green,
    modes: {
      ...green.modes,
      light: {
        ...green.modes.light,
        font: { ...green.modes.light.font, family: ARABIC_FONT, headingFamily: ARABIC_FONT },
        radius: { sm: "4px", md: "8px", lg: "12px" },
      },
    },
  },
  layout: {
    header: { enabled: true, showLogo: true, sticky: true },
    sidebar: { enabled: true, position: "end", collapsible: true },
    footer: { enabled: true, text: "© بنك أوربت. جميع الحقوق محفوظة." },
    navigation: [
      { id: "overview", label: "نظرة عامة", href: "/" },
      { id: "payments", label: "المدفوعات", href: "/payments", feature: "payments" },
      { id: "cards", label: "البطاقات", href: "/cards", feature: "cards" },
      { id: "analytics", label: "التحليلات", href: "/analytics", feature: "analytics" },
      { id: "settings", label: "الإعدادات", href: "/settings" },
    ],
  },
  login: { layout: "minimal", title: "تسجيل الدخول", subtitle: "مرحبًا بعودتك إلى بنك أوربت." },
  head: { titleTemplate: "%s · بنك أوربت" },
  features: { payments: true, cards: false, analytics: true },
  metadata: { currency: "SAR", plan: "Business" },
});
