# Error codes

Every error BrandKit throws is a `BrandKitError` with a stable `code`. A code never changes
meaning between versions, so you can branch on it:

```ts
import { BrandKitError, BrandKitErrorCode } from "@brandkit/core";

try {
  brandResolver.fromHeaders(await headers());
} catch (error) {
  if (error instanceof BrandKitError && error.code === BrandKitErrorCode.BrandNotFound) {
    // …
  }
  throw error;
}
```

Validation failures throw `BrandKitValidationError`, whose `issues` list **every** problem, not
just the first. Each issue has a `code`, a `path` into the config and a `message`, printed like
this:

```text
BrandKit validation error [BK_E_INVALID_COLOR]
brands.acme.theme.modes.light.colors.primary
Expected a valid color value. Received: "blue;}body{display:none"
```

`safeValidateBrand` and `safeValidateRegistry` (from `@brandkit/core/validate`) return the same
issues instead of throwing.

## Validation

Thrown by `validateBrand` / `validateRegistry` (`@brandkit/core/validate`), and by
`createBrandResolver` when `loadBrand` returns an invalid config.

### `BK_E_INVALID_TYPE`

A value has the wrong type, or a required field is missing: `company.name` must be a string,
`theme.modes.light` must exist, `features` values must be booleans. `resolveBrand` throws it too
when no brand in an `extends` chain sets `company.name` or `theme.modes.light`. **Fix:** compare the value at `path`
with the [configuration types](https://github.com/AbdulsalamBirawi00/brandkit/blob/main/packages/core/src/types.ts).

### `BK_E_INVALID_VALUE`

A value is not one of the allowed options, e.g. `login.layout: "wide"` (allowed: `centered`,
`split`, `minimal`) or `sidebar.position: "left"` (use `start` or `end`). Outside validation it
also marks invalid arguments:

- `createBrandResolver` without `registry` or `loadBrand`, or `onUnknownTenant: "default"`
  without a registry;
- `hostnameMap` with an invalid or duplicate hostname key, or an invalid `subdomainOf`;
- `getModeScript` / `BrandModeScript` with a cookie name other than letters, digits, `_` and
  `-`, or a `defaultMode` other than `light`, `dark` or `system`;
- `BrandProvider` with none of `registry`, `initialBrand` or `brandId`.

### `BK_E_UNKNOWN_KEY`

An object has a key BrandKit does not know, usually a typo (`compnay`, `colours`). Unknown keys
are errors rather than silently ignored, so a misspelled setting never just does nothing.
**Fix:** correct the key. Put your own data in `metadata` (`string`, `number`, `boolean` or
`null` values) or, for images, under any name in `assets`.

### `BK_E_RESERVED_KEY`

`__proto__`, `constructor` or `prototype` used as a key anywhere in the config. These are always
rejected to prevent prototype pollution, typically from configs loaded from a database or an API.

### `BK_E_INVALID_BRAND_ID`

A brand ID does not match `^[a-z0-9][a-z0-9-]{0,62}$`: lowercase letters, digits and `-`,
starting with a letter or digit, at most 63 characters. IDs end up in CSS selectors and cookies,
so `Acme`, `acme_premium` or `acme.com` are refused. Also thrown when `extends` names an invalid
ID, and by `createThemeCss` for a brand object that bypassed validation.

### `BK_E_INVALID_COLOR`

A color is outside the color policy. Allowed: hex (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`),
`rgb()`, `rgba()`, `hsl()`, `hsla()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`, `color()`,
`color-mix()`, CSS named colors, `transparent`, `currentColor`, and `var(--name)` or
`var(--name, <color>)`.

### `BK_E_INVALID_ASSET_URL`

An asset URL is outside the asset policy. Allowed by default: root-relative `/…`, `./…`, `../…`,
`https://…`, and `data:image/(png|jpeg|webp|gif|avif)` up to 64 kB. Always refused:
`javascript:`, `vbscript:`, `file:`, `blob:`, protocol-relative `//host`, whitespace and control
characters. **Opt in** to more with validation options:

```ts
validateBrand(config, {
  assets: { allowHttp: true, allowSvgData: true, allowedHosts: ["cdn.example.com"] },
});
```

`allowSvgData` is off by default because SVG can carry scripts. `allowedHosts` restricts
`https://` (and `http://`) assets to the hosts you list.

### `BK_E_INVALID_HREF`

A link `href` (navigation, footer or login links) is outside the link policy. Allowed: relative
URLs (`/x`, `./x`, `x`, `#x`, `?x`) and `https:`, `http:`, `mailto:` and `tel:`. Never
`javascript:` or any other scheme, never protocol-relative `//host`.

### `BK_E_INVALID_TOKEN_KEY`

A theme token key (in `colors`, `font`, `radius`, `space` or `shadow`) does not match
`^[a-zA-Z][a-zA-Z0-9]*$`. Keys become CSS variable names (`surfaceForeground` →
`--bk-color-surface-foreground`), so use camelCase: `cardBorder`, not `card-border`.

### `BK_E_UNSAFE_TOKEN`

A token value could break out of a CSS declaration: longer than 128 characters, or containing
`;`, `{`, `}`, `<`, `>`, `\`, `"`, a newline or other control character, `url(`, `expression(`
or `/*`. Fonts with spaces work in single quotes: `'Plus Jakarta Sans', sans-serif`. Also
thrown by `createThemeTokens` / `createThemeCss` as a last check for brands that skipped
validation.

### `BK_E_VALIDATION`

Any other validation failure, e.g. a string longer than its limit. The `message` says what was
expected.

## Registry and resolution

### `BK_E_BRAND_NOT_FOUND`

No brand with the requested ID exists: `resolveBrand(registry, "nope")`, a registry whose
`defaultBrand` is not one of its brands, a `BrandProvider` asked for a brand its registry does
not contain, or a resolver with
`onUnknownTenant: "throw"` for a hostname that maps to no brand. The error is a
`BrandNotFoundError` with the `brandId`. **Fix:** check the ID, or use
`onUnknownTenant: "notFound"` (a 404) for requests from unknown hosts.

### `BK_E_ID_MISMATCH`

A registry key differs from the brand's own `id` (`brands: { acme: { id: "acme-finance", … } }`),
or `loadBrand("acme")` returned a brand whose `id` is not `"acme"`. Keys and IDs must be equal,
so one tenant's request can never load another tenant's brand.

### `BK_E_PARENT_NOT_FOUND`

`extends` names a brand that is not in the registry. **Fix:** add the parent brand, or correct
the ID. With `loadBrand`, parents must be in the static `registry`.

### `BK_E_CIRCULAR_INHERITANCE`

An `extends` chain loops back on itself (`a → b → a`). The error is a
`CircularInheritanceError` whose `chain` shows the loop.

### `BK_E_INHERITANCE_TOO_DEEP`

An `extends` chain is deeper than 8 levels (`MAX_INHERITANCE_DEPTH`). Flatten the chain:
shared settings usually belong in one base brand.

## React

### `BK_E_MISSING_PROVIDER`

A BrandKit hook or component (`useBrand`, `BrandLogo`, `BrandLayout`, …) was rendered outside
`<BrandProvider>`. The message names the hook or component. **Fix:** wrap the tree in
`BrandProvider` (React) or render it inside the root layout's provider (Next.js). In tests, use
`renderWithBrand` from `@brandkit/react/testing`.
