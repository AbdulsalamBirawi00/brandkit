/**
 * Headless login page (P3-08). BrandKit only presents the brand around the login form; the
 * form and the sign-in logic come from the host app as children.
 */
import { getBrandLogin } from "@brandkit/core";
import type { ResolvedBrandLogin } from "@brandkit/core";
import { createElement, useId, useMemo } from "react";
import type { HTMLAttributes, ReactNode } from "react";

import { BrandLogo } from "./components";
import { useBrandContext } from "./context";
import { BrandLinkList } from "./links";

/** Login presentation with fallbacks: logo → `assets.logo`, title → `company.name`. */
export function useBrandLogin(): ResolvedBrandLogin {
  const { brand } = useBrandContext("useBrandLogin");
  return useMemo(() => getBrandLogin(brand), [brand]);
}

export interface BrandLoginProps extends HTMLAttributes<HTMLElement> {
  /** The host's sign-in form. */
  children?: ReactNode;
  /** Heading element for the title. Default `"h1"`. */
  titleAs?: "h1" | "h2" | "h3";
}

/**
 * Brand frame for a login page, laid out per `login.layout`:
 * - `centered`: logo, title, subtitle, form, links;
 * - `split`: the same next to the brand's background image (decorative);
 * - `minimal`: title, form and links only.
 *
 * The root is a `<section>` named by the title, with `data-bk-login` set to the layout.
 *
 * The logo is `login.logo` in both color modes when the brand sets one. Otherwise it is the
 * brand's logo as `BrandLogo` renders it: `assets.logoDark` in dark mode, and a `<picture>` for
 * the `"system"` preference, so a dark login never shows a logo drawn for light backgrounds.
 */
export function BrandLogin({ children, titleAs = "h1", ...rest }: BrandLoginProps) {
  const { brand } = useBrandContext("BrandLogin");
  const login = useBrandLogin();
  const titleId = useId();
  const minimal = login.layout === "minimal";
  return (
    <section {...rest} aria-labelledby={titleId} data-bk-login={login.layout}>
      {login.layout === "split" && login.backgroundImage !== undefined && (
        <div data-bk-login-media="">
          <img src={login.backgroundImage} alt="" />
        </div>
      )}
      <div data-bk-login-panel="">
        {!minimal &&
          login.logo !== undefined &&
          (brand.login?.logo === undefined ? (
            <BrandLogo data-bk-login-logo="" />
          ) : (
            <img data-bk-login-logo="" src={login.logo} alt={brand.company.name} />
          ))}
        {createElement(titleAs, { id: titleId }, login.title)}
        {!minimal && login.subtitle !== undefined && <p>{login.subtitle}</p>}
        {children}
        <BrandLinkList links={login.links} />
      </div>
    </section>
  );
}
