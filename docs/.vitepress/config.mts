import { defineConfig } from "vitepress";

/**
 * BrandKit docs (P6-01). Built by `pnpm --filter @brandkit/docs build` (part of `pnpm check`,
 * which also fails on dead links) and deployed to GitHub Pages by .github/workflows/docs.yml.
 */
export default defineConfig({
  title: "BrandKit",
  description: "One codebase. Unlimited brands. White-label engine for React and Next.js.",
  // Project site: https://abdulsalambirawi00.github.io/brandkit/
  base: "/brandkit/",
  cleanUrls: true,
  lastUpdated: true,
  // The plan and tracker are not part of the site.
  srcExclude: ["planning/**", "**/README.md"],
  head: [["meta", { name: "theme-color", content: "#1d4ed8" }]],
  themeConfig: {
    nav: [
      { text: "Guide", link: "/guide/getting-started" },
      { text: "Reference", link: "/reference/errors" },
    ],
    sidebar: [
      {
        text: "Guide",
        items: [
          { text: "Getting started", link: "/guide/getting-started" },
          { text: "Deployment", link: "/deployment" },
          { text: "Any stack (platform)", link: "/guide/any-stack" },
        ],
      },
      {
        text: "Reference",
        items: [
          { text: "Theme tokens", link: "/tokens" },
          { text: "Error codes", link: "/reference/errors" },
        ],
      },
    ],
    socialLinks: [{ icon: "github", link: "https://github.com/AbdulsalamBirawi00/brandkit" }],
    editLink: {
      pattern: "https://github.com/AbdulsalamBirawi00/brandkit/edit/main/docs/:path",
    },
    search: { provider: "local" },
    footer: { message: "Released under the MIT License." },
  },
});
