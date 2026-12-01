import { defineBrand } from "@brandkit/core";
import { corporateTheme, withColors } from "@brandkit/themes";

/**
 * Acme Finance: corporate preset in navy, sidebar at the start, sticky header, footer, split
 * login with a photo, every module (payments, cards, analytics). Light by default.
 */
export const acme = defineBrand({
  id: "acme",
  company: {
    name: "Acme Finance",
    legalName: "Acme Finance, Inc.",
    website: "https://acme.example",
    supportEmail: "help@acme.example",
  },
  locale: { lang: "en-US", dir: "ltr" },
  assets: {
    logo: "/brands/acme/logo.svg",
    logoDark: "/brands/acme/logo-dark.svg",
    favicon: "/brands/acme/favicon.png",
  },
  theme: withColors(corporateTheme, {
    light: { primary: "#1e3a8a", secondary: "#0f766e" },
    dark: { primary: "#93c5fd", secondary: "#5eead4" },
  }),
  layout: {
    header: { enabled: true, showLogo: true, sticky: true },
    sidebar: { enabled: true, position: "start", collapsible: true },
    footer: {
      enabled: true,
      text: "© Acme Finance, Inc. Member FDIC (fictional).",
      links: [
        { label: "Privacy", href: "https://acme.example/privacy", external: true },
        { label: "Status", href: "https://status.acme.example", external: true },
      ],
    },
    navigation: [
      { id: "overview", label: "Overview", href: "/", icon: "home" },
      { id: "payments", label: "Payments", href: "/payments", icon: "send", feature: "payments" },
      { id: "cards", label: "Cards", href: "/cards", icon: "card", feature: "cards" },
      {
        id: "analytics",
        label: "Analytics",
        href: "/analytics",
        icon: "chart",
        feature: "analytics",
      },
      { id: "settings", label: "Settings", href: "/settings", icon: "gear" },
    ],
  },
  login: {
    layout: "split",
    // BrandLogin shows one logo in both modes, so the login uses the mark, which reads on both.
    logo: "/brands/acme/mark.svg",
    title: "Sign in to Acme Finance",
    subtitle: "Business banking for growing teams.",
    backgroundImage: "/brands/acme/login.jpg",
    links: [{ label: "Forgot password?", href: "/login" }],
  },
  head: { titleTemplate: "%s · Acme Finance" },
  features: { payments: true, cards: true, analytics: true },
  metadata: { currency: "USD", plan: "Enterprise" },
});
