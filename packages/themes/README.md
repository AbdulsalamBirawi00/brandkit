# @brandkit/themes

Three ready-made BrandKit themes, each with light and dark modes: `corporateTheme`,
`modernTheme` and `minimalTheme`. They set every standard color token plus `font`, `radius`
(`sm md lg`), `space` (`sm md lg xl`) and `shadow.card`, the tokens `@brandkit/ui` reads.

```sh
pnpm add @brandkit/core @brandkit/themes
```

```ts
import { defineBrand } from "@brandkit/core";
import { corporateTheme, modernTheme, withColors } from "@brandkit/themes";

export const acme = defineBrand({ id: "acme", company: { name: "Acme" }, theme: corporateTheme });

// A preset in your own primary color; every other token stays the preset's.
export const nova = defineBrand({
  id: "nova",
  company: { name: "Nova" },
  theme: withColors(modernTheme, { light: { primary: "#0e7490" }, dark: { primary: "#67e8f9" } }),
});
```

- Every text/background pair, and `primary` on `background`, passes WCAG AA (4.5:1) in both modes.
  When you change colors with `withColors`, BrandKit warns in development if a pair drops below.
- Fonts are system stacks: nothing is downloaded.
- The presets are frozen. Use `withColors`, or spread them, to make a variant.

## Tailwind CSS v4

`@brandkit/themes/tailwind.css` maps BrandKit tokens to Tailwind theme variables, so utilities
follow the active brand at runtime. It works with any brand, preset or not.

```css
/* app/globals.css */
@import "tailwindcss";
@import "@brandkit/themes/tailwind.css";
```

| Utilities                                                                                               | BrandKit token                                        |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `bg-primary`, `text-on-primary`, `bg-surface`, `text-muted-foreground`, `border-border`, `bg-danger`, … | `--bk-color-*`                                        |
| `font-sans`, `font-heading`, `font-mono`                                                                | `--bk-font-family`, `-heading-family`, `-mono-family` |
| `rounded-sm`, `rounded-md`, `rounded-lg`                                                                | `--bk-radius-*`                                       |
| `shadow-card`                                                                                           | `--bk-shadow-card`                                    |
| `dark:`                                                                                                 | the brand's mode (`data-bk-mode="dark"` on `<html>`)  |

It uses `@theme inline`, so each utility reads the `--bk-*` variable itself: one CSS build
serves every tenant and both modes. Spacing is not mapped, because Tailwind v4 has a single
`--spacing` scale; use `p-(--bk-space-md)` for a brand's spacing token. With `@brandkit/ui`,
import its stylesheet into a layer so utilities still win:
`@import "@brandkit/ui/styles.css" layer(components);`.
