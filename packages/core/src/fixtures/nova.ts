import { defineBrand } from "../registry";

/** Nova Pay: violet, top navigation only (no sidebar), no dark theme, centered login. */
export const nova = defineBrand({
  id: "nova",
  company: { name: "Nova Pay", website: "https://nova.example" },
  locale: { lang: "en-GB" },
  assets: { logo: "/brands/nova/logo.svg", favicon: "/brands/nova/favicon.png" },
  theme: {
    modes: {
      light: {
        colors: {
          primary: "oklch(0.55 0.22 295)",
          background: "#fcfbff",
          foreground: "#1e1b2e",
          border: "#e4e0f5",
        },
        font: {
          family: "'Plus Jakarta Sans', sans-serif",
          headingFamily: "'Clash Display', sans-serif",
        },
        radius: { md: "999px" },
      },
    },
  },
  layout: {
    variant: "topbar",
    header: { enabled: true, showLogo: true },
    sidebar: { enabled: false },
    footer: { enabled: false },
    navigation: [
      { id: "home", label: "Home", href: "/" },
      { id: "payments", label: "Pay", href: "/pay", feature: "payments" },
      { id: "cards", label: "Cards", href: "/cards", feature: "cards" },
    ],
  },
  login: { layout: "centered" },
  head: { titleTemplate: "Nova Pay — %s" },
  features: { payments: true },
});
