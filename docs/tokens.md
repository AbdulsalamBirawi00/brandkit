# Token & CSS contract

> **Frozen at `0.1.0`.** Renaming or removing a variable after release is a breaking change and needs a major version.
> Source: plan §10, decisions D-06 (naming) and D-04 (mode selectors).

BrandKit turns each brand's theme tokens into CSS custom properties. Your app styles itself only with these variables, so switching brand or mode never touches your components.

## Naming

```text
--bk-{group}-{kebab-key}
```

| Group    | Config path            | Example config key       | CSS variable                    |
| -------- | ---------------------- | ------------------------ | ------------------------------- |
| `color`  | `theme.modes.*.colors` | `primary`                | `--bk-color-primary`            |
| `color`  | `theme.modes.*.colors` | `onPrimary` (or derived) | `--bk-color-on-primary`         |
| `color`  | `theme.modes.*.colors` | `surfaceForeground`      | `--bk-color-surface-foreground` |
| `font`   | `theme.modes.*.font`   | `family`                 | `--bk-font-family`              |
| `font`   | `theme.modes.*.font`   | `headingFamily`          | `--bk-font-heading-family`      |
| `radius` | `theme.modes.*.radius` | `md`                     | `--bk-radius-md`                |
| `space`  | `theme.modes.*.space`  | `md`                     | `--bk-space-md`                 |
| `shadow` | `theme.modes.*.shadow` | `card`                   | `--bk-shadow-card`              |

Rules:

1. **Keys** must match `^[a-zA-Z][a-zA-Z0-9]*$`. Anything else is a validation error.
2. **camelCase → kebab-case:** each uppercase letter becomes `-` plus its lowercase form (`surfaceForeground` → `surface-foreground`, `shadowXl` → `shadow-xl`). Digits stay attached to the letter before them (`space2xl` → `space2xl`).
3. **Group order** in the output is always `color`, `font`, `radius`, `space`, `shadow`.
4. **Key order** inside a group is alphabetical by the config key.
5. **Determinism:** the same resolved brand always produces byte-identical CSS.
6. **Values** are emitted as written after validation, with surrounding whitespace trimmed. A value containing `;`, `{`, `}`, `<`, `>`, `\`, `"`, a newline, `url(`, `expression(` or `/*`, or longer than 128 characters, is rejected (`BK_E_UNSAFE_TOKEN`), never escaped (G-06).

### Standard color tokens

| Config key                  | CSS variable                                       | Notes                                                                |
| --------------------------- | -------------------------------------------------- | -------------------------------------------------------------------- |
| `primary` / `onPrimary`     | `--bk-color-primary` / `--bk-color-on-primary`     | `on*` derived as black or white by WCAG contrast when omitted (A-02) |
| `secondary` / `onSecondary` | `--bk-color-secondary` / `--bk-color-on-secondary` | derived as above                                                     |
| `background`                | `--bk-color-background`                            |                                                                      |
| `foreground`                | `--bk-color-foreground`                            |                                                                      |
| `surface`                   | `--bk-color-surface`                               |                                                                      |
| `surfaceForeground`         | `--bk-color-surface-foreground`                    |                                                                      |
| `border`                    | `--bk-color-border`                                |                                                                      |
| `muted`                     | `--bk-color-muted`                                 |                                                                      |
| `mutedForeground`           | `--bk-color-muted-foreground`                      |                                                                      |
| `danger` / `onDanger`       | `--bk-color-danger` / `--bk-color-on-danger`       | derived as above                                                     |
| `success` / `onSuccess`     | `--bk-color-success` / `--bk-color-on-success`     | derived as above                                                     |
| `warning` / `onWarning`     | `--bk-color-warning` / `--bk-color-on-warning`     | derived as above                                                     |

Custom keys (for example `brandAccent` → `--bk-color-brand-accent`) are allowed in every group.

## Modes

- Light tokens come from `theme.modes.light`.
- Dark tokens are `light` with `dark` merged over it (G-02). A brand without `dark` uses its light values in dark mode, and `supportsDarkMode(brand)` returns `false`.
- Both modes are emitted once, so switching mode only flips an attribute (G-03).
- Each mode block also sets `color-scheme: light` or `color-scheme: dark`.

## Selectors

### Root scope (default)

Attributes on `<html>`: `data-bk-brand`, `data-bk-mode`, `dir`, `lang`.

```css
:root[data-bk-brand="acme"] {
  color-scheme: light;
  /* light tokens */
}
:root[data-bk-brand="acme"][data-bk-mode="dark"] {
  color-scheme: dark;
  /* light merged with dark */
}
```

### Container scope (`<BrandScope>`)

The scope element carries `data-bk-scope`, `data-bk-brand`, `data-bk-mode`, `dir` and `lang`.

```css
[data-bk-scope][data-bk-brand="acme"] {
  color-scheme: light;
  /* light tokens */
}
[data-bk-scope][data-bk-brand="acme"][data-bk-mode="dark"] {
  color-scheme: dark;
  /* light merged with dark */
}
@media (prefers-color-scheme: dark) {
  [data-bk-scope][data-bk-brand="acme"][data-bk-mode="system"] {
    color-scheme: dark;
    /* light merged with dark */
  }
}
```

Under the `system` preference a scope element carries `data-bk-mode="system"` and the media
query picks the mode, so server-rendered and client markup are identical (D-76). Brands without
a dark theme get neither dark rule.

Brand IDs match `^[a-z0-9][a-z0-9-]{0,62}$`, so they are always safe inside these attribute selectors (G-22).

## Example

Config:

```ts
theme: {
  modes: {
    light: {
      colors: { primary: "#0b5fff", background: "#ffffff" },
      font: { family: "Inter, sans-serif" },
      radius: { md: "8px" },
    },
    dark: {
      colors: { background: "#0b0d12" },
    },
  },
}
```

Output for brand `acme` (root scope; `--bk-color-on-primary` derived):

```css
:root[data-bk-brand="acme"] {
  color-scheme: light;
  --bk-color-background: #ffffff;
  --bk-color-on-primary: #ffffff;
  --bk-color-primary: #0b5fff;
  --bk-font-family: Inter, sans-serif;
  --bk-radius-md: 8px;
}
:root[data-bk-brand="acme"][data-bk-mode="dark"] {
  color-scheme: dark;
  --bk-color-background: #0b0d12;
  --bk-color-on-primary: #ffffff;
  --bk-color-primary: #0b5fff;
  --bk-font-family: Inter, sans-serif;
  --bk-radius-md: 8px;
}
```

## Using the variables

```css
.button {
  background: var(--bk-color-primary);
  color: var(--bk-color-on-primary);
  border-radius: var(--bk-radius-md);
  padding-inline: var(--bk-space-md);
}
```
