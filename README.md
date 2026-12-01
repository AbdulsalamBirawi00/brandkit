# BrandKit

> One codebase. Unlimited brands.

White-label engine for React and Next.js: one app serves many tenants, each with its own name, logos, colors, fonts, light/dark themes, text direction, layout, navigation and login page. Work in progress; first release `0.1.0` targeted for January 2027.

Documentation: https://abdulsalambirawi00.github.io/brandkit/ (sources in [`docs/`](docs), start with
[Getting started](docs/guide/getting-started.md)). The plan and tracker live in [`docs/planning/PROJECT_PLAN.md`](docs/planning/PROJECT_PLAN.md).

## Development

Requires Node 26 (see `.nvmrc`) and pnpm (version pinned in `package.json`).

```bash
pnpm install
pnpm build
pnpm test
pnpm --filter @brandkit/docs dev   # docs site at http://localhost:5173/brandkit/
```

## License

MIT
