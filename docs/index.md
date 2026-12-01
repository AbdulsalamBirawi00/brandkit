---
layout: home

hero:
  name: BrandKit
  text: One codebase. Unlimited brands.
  tagline: A white-label engine for React and Next.js. Each tenant gets its own name, logos, colors, fonts, light and dark themes, text direction, layout, navigation and login page, from config alone.
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: GitHub
      link: https://github.com/AbdulsalamBirawi00/brandkit

features:
  - title: Config, not forks
    details: A brand is a validated config object. Brands can extend each other, so a premium tier is a few lines on top of its parent.
  - title: No flash, no hydration warnings
    details: In Next.js the server resolves the tenant per request and sends the right CSS, lang, dir and color mode in the first HTML.
  - title: Tenant isolation
    details: Unknown hosts get a 404, never another tenant's brand. Configs are checked for unsafe colors, URLs and CSS before they reach the page.
  - title: Any styling
    details: Every brand becomes --bk-* CSS variables. Use them in plain CSS, CSS Modules or Tailwind CSS v4 through one import.
  - title: Right-to-left ready
    details: A brand sets lang and dir; the components use logical properties, so an Arabic tenant needs no extra CSS.
  - title: Small
    details: Under 6 kB gzip for the core and 5 kB for React. Zod-based validation is a separate entry you load only where configs come in.
---
