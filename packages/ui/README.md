# @brandkit/ui

Three small components styled only with BrandKit tokens (`--bk-*`) and CSS logical properties,
so they follow the active brand, its dark mode and right-to-left layouts:

- `BrandButton`: `variant` `primary` · `secondary` · `outline` · `ghost` · `danger`, `size`
  `sm` · `md` · `lg`, `fullWidth`. `type` defaults to `"button"`.
- `BrandCard`: surface card with optional `heading` (names a `section`/`article` landmark) and `footer`.
- `BrandLoginShell`: a full-page login screen around `BrandLogin` from `@brandkit/react`; pass your
  sign-in form as children.

```sh
pnpm add @brandkit/core @brandkit/react @brandkit/ui
```

```tsx
import "@brandkit/ui/styles.css"; // once, e.g. in your root layout
import { BrandButton, BrandCard } from "@brandkit/ui";

<BrandCard
  as="section"
  heading="Balance"
  footer={<BrandButton variant="ghost">Details</BrandButton>}
>
  <p>1,204.50</p>
</BrandCard>;
```

- Every rule is wrapped in `:where()`, so it has zero specificity: any rule in your own CSS wins.
- `BrandButton` and `BrandCard` render in React Server Components. `BrandLoginShell` renders
  `BrandLogin`, which needs `BrandProvider` above it.
- The tokens they read: colors (`primary`, `secondary`, `danger` and their `on*`, `background`,
  `foreground`, `surface`, `surfaceForeground`, `border`, `muted`, `mutedForeground`), `font.family`,
  `font.headingFamily`, `radius.sm/md/lg`, `space.sm/md/lg` and `shadow.card`. Each has a fallback;
  the `@brandkit/themes` presets set them all.
