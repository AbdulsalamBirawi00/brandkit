import { defineBrand } from "../registry";

/** Acme Premium: inherits Acme, dark by default, gold accent, analytics on. */
export const acmePremium = defineBrand({
  id: "acme-premium",
  extends: "acme",
  company: { name: "Acme Premium" },
  theme: {
    defaultMode: "dark",
    modes: {
      light: { colors: { primary: "#a16207", accent: "#ca8a04" } },
      dark: { colors: { primary: "#facc15", accent: "#fde047" } },
    },
  },
  head: { titleTemplate: "%s · Acme Premium" },
  features: { analytics: true },
  metadata: { plan: "premium" },
});
