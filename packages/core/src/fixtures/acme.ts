import { defineBrand } from "../registry";

/** Acme Finance: blue, sidebar at the start, full feature set. Parent of `acme-premium`. */
export const acme = defineBrand({
  schemaVersion: 1,
  id: "acme",
  company: {
    name: "Acme Finance",
    legalName: "Acme Finance Ltd.",
    website: "https://acme.example",
    supportEmail: "support@acme.example",
  },
  locale: { lang: "en", dir: "ltr" },
  assets: {
    logo: "/brands/acme/logo.svg",
    logoDark: "/brands/acme/logo-dark.svg",
    logoCompact: "/brands/acme/mark.svg",
    favicon: "/brands/acme/favicon.png",
  },
  theme: {
    defaultMode: "light",
    modes: {
      light: {
        colors: {
          primary: "#0b5fff",
          secondary: "#0f172a",
          background: "#ffffff",
          foreground: "#0f172a",
          surface: "#f8fafc",
          surfaceForeground: "#0f172a",
          border: "#e2e8f0",
          muted: "#f1f5f9",
          mutedForeground: "#475569",
          danger: "#dc2626",
          success: "#16a34a",
          warning: "#d97706",
        },
        font: { family: "Inter, system-ui, sans-serif", monoFamily: "'JetBrains Mono', monospace" },
        radius: { sm: "4px", md: "8px", lg: "12px" },
        space: { sm: "0.5rem", md: "1rem", lg: "1.5rem" },
        shadow: { card: "0 1px 3px rgb(15 23 42 / 0.12)" },
      },
      dark: {
        colors: {
          primary: "#6ea0ff",
          background: "#0b1120",
          foreground: "#e2e8f0",
          surface: "#111827",
          surfaceForeground: "#e2e8f0",
          border: "#1f2937",
          muted: "#1f2937",
          mutedForeground: "#94a3b8",
        },
        shadow: { card: "0 1px 3px rgb(0 0 0 / 0.5)" },
      },
    },
  },
  layout: {
    variant: "sidebar",
    header: { enabled: true, showLogo: true, sticky: true },
    sidebar: { enabled: true, position: "start", collapsible: true },
    footer: {
      enabled: true,
      text: "© Acme Finance",
      links: [
        { label: "Privacy", href: "/privacy" },
        { label: "Status", href: "https://status.acme.example", external: true },
      ],
    },
    navigation: [
      { id: "home", label: "Home", href: "/", icon: "home" },
      {
        id: "payments",
        label: "Payments",
        icon: "payments",
        feature: "payments",
        children: [
          { id: "send", label: "Send money", href: "/payments/send" },
          { id: "history", label: "History", href: "/payments/history" },
        ],
      },
      { id: "cards", label: "Cards", href: "/cards", icon: "card", feature: "cards" },
      {
        id: "analytics",
        label: "Analytics",
        href: "/analytics",
        icon: "chart",
        feature: "analytics",
      },
    ],
  },
  login: {
    title: "Sign in to Acme",
    subtitle: "Banking for growing teams",
    layout: "split",
    backgroundImage: "/brands/acme/login.jpg",
    links: [{ label: "Need help?", href: "mailto:support@acme.example" }],
  },
  head: { titleTemplate: "%s · Acme Finance" },
  features: { payments: true, cards: true, analytics: false },
  metadata: { plan: "business", region: "eu", _crmId: "ACME-001" },
});
