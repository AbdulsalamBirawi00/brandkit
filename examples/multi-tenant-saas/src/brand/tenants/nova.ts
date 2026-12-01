import { defineBrand } from "@brandkit/core";
import { modernTheme, withColors } from "@brandkit/themes";

/**
 * Nova Pay: modern preset in magenta, top navigation (no sidebar, no footer), centered login,
 * dark by default. Payments and cards; no analytics module.
 */
export const nova = defineBrand({
  id: "nova",
  company: { name: "Nova Pay", website: "https://nova.example" },
  locale: { lang: "en-GB", dir: "ltr" },
  assets: {
    logo: "/brands/nova/logo.svg",
    logoDark: "/brands/nova/logo-dark.svg",
    favicon: "/brands/nova/favicon.png",
  },
  theme: {
    ...withColors(modernTheme, {
      light: { primary: "#be185d", secondary: "#6d28d9" },
      dark: { primary: "#f9a8d4", secondary: "#c4b5fd" },
    }),
    defaultMode: "dark",
  },
  layout: {
    variant: "topbar",
    header: { enabled: true, showLogo: true, sticky: false },
    sidebar: { enabled: false },
    footer: { enabled: false },
    navigation: [
      { id: "overview", label: "Home", href: "/" },
      { id: "payments", label: "Pay", href: "/payments", feature: "payments" },
      { id: "cards", label: "Cards", href: "/cards", feature: "cards" },
      { id: "analytics", label: "Insights", href: "/analytics", feature: "analytics" },
      { id: "settings", label: "Account", href: "/settings" },
    ],
  },
  login: {
    layout: "centered",
    // BrandLogin shows one logo in both modes, so the login uses the mark, which reads on both.
    logo: "/brands/nova/mark.svg",
    subtitle: "Money that moves at your speed.",
  },
  head: { titleTemplate: "Nova Pay — %s" },
  features: { payments: true, cards: true, analytics: false },
  metadata: { currency: "GBP", plan: "Growth" },
});
