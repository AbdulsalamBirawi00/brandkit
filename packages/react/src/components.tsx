/**
 * Headless brand components (P3-01, P3-02, P3-03, P3-07). They render plain elements with no
 * styles, so the host app styles them however it likes.
 */
import { isFeatureEnabled, supportsDarkMode } from "@brandkit/core";
import { createElement } from "react";
import type { HTMLAttributes, ImgHTMLAttributes, JSX, ReactNode } from "react";

import { useBrandContext, useModeContext } from "./context";
import { getAtPath } from "./path";
import type { BrandPath } from "./path";
import type { RegisteredFeatureKey } from "./register";

type ImgProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src">;

export interface BrandLogoProps extends ImgProps {
  /**
   * `"auto"` (default) uses `logoDark` in dark mode when the brand has one; `"default"` and
   * `"dark"` force a variant; `"compact"` uses `logoCompact`. Missing variants fall back to `logo`.
   */
  variant?: "auto" | "default" | "dark" | "compact";
  /** Rendered when the brand has no logo at all. Default: nothing. */
  fallback?: ReactNode;
}

/**
 * The brand's logo as an `<img>`. `alt` defaults to the company name.
 *
 * With `variant="auto"` and the `"system"` preference, it renders a `<picture>` whose dark
 * source uses `prefers-color-scheme`. The server cannot know the system mode, so this keeps the
 * server HTML and hydration identical while the browser still shows the right logo from first paint.
 */
export function BrandLogo({ variant = "auto", fallback = null, alt, ...rest }: BrandLogoProps) {
  const { brand } = useBrandContext("BrandLogo");
  const { mode, resolvedMode } = useModeContext("BrandLogo");
  const assets = brand.assets ?? {};
  const logoAlt = alt ?? brand.company.name;

  if (
    variant === "auto" &&
    mode === "system" &&
    assets.logo !== undefined &&
    assets.logoDark !== undefined &&
    supportsDarkMode(brand)
  ) {
    return (
      <picture>
        <source srcSet={assets.logoDark} media="(prefers-color-scheme: dark)" />
        <img {...rest} src={assets.logo} alt={logoAlt} />
      </picture>
    );
  }

  const wanted =
    variant === "compact"
      ? assets.logoCompact
      : variant === "dark" || (variant === "auto" && resolvedMode === "dark")
        ? assets.logoDark
        : undefined;
  const src = wanted ?? assets.logo;
  if (src === undefined) return fallback;
  return <img {...rest} src={src} alt={logoAlt} />;
}

export interface BrandImageProps extends Omit<ImgProps, "alt"> {
  /** Asset name in `brand.assets`, e.g. `"loginHero"`. */
  name: string;
  /** Required: describe the image, or pass `""` when it is decorative. */
  alt: string;
  /** Rendered when the brand has no such asset. Default: nothing. */
  fallback?: ReactNode;
}

/** A named brand asset as an `<img>`. */
export function BrandImage({ name, fallback = null, alt, ...rest }: BrandImageProps) {
  const { brand } = useBrandContext("BrandImage");
  const src =
    brand.assets !== undefined && Object.hasOwn(brand.assets, name)
      ? brand.assets[name]
      : undefined;
  if (src === undefined) return fallback;
  return <img {...rest} src={src} alt={alt} />;
}

export interface BrandTextProps extends HTMLAttributes<HTMLElement> {
  /** Dot path to a text value, e.g. `"company.name"` or `"login.subtitle"`. */
  path: BrandPath;
  /** Element to render. Default `"span"`. */
  as?: keyof JSX.IntrinsicElements;
  /** Rendered when the value is missing or not text. Default: nothing. */
  fallback?: ReactNode;
}

/** A text value from the brand, e.g. `<BrandText path="company.name" as="h1" />`. */
export function BrandText({ path, as = "span", fallback = null, ...rest }: BrandTextProps) {
  const { brand } = useBrandContext("BrandText");
  const value = getAtPath(brand, path);
  if (typeof value !== "string" && typeof value !== "number") return fallback;
  return createElement(as, rest, value);
}

export interface FeatureProps {
  /** Feature key that must be `true` in the brand's `features`. */
  name: RegisteredFeatureKey;
  children?: ReactNode;
  /** Rendered when the feature is off. Default: nothing. */
  fallback?: ReactNode;
}

/**
 * Shows `children` only when the brand turns the feature on (G-08). Presentation only: never
 * use it as an access check (plan §21 rule 5).
 */
export function Feature({ name, children, fallback = null }: FeatureProps) {
  const { brand } = useBrandContext("Feature");
  return isFeatureEnabled(brand, name) ? children : fallback;
}
