"use client";

import type { ColorModePreference } from "@brandkit/core";
import {
  BrandNavigation,
  useBrand,
  useBrandFeatures,
  useBrandLayout,
  useBrandLogin,
  useBrandValue,
} from "@brandkit/react";
import { BrandButton } from "@brandkit/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";

const MODES: ColorModePreference[] = ["light", "dark", "system"];

export function Controls({ loginLink, backLink }: { loginLink?: boolean; backLink?: boolean }) {
  const { mode, setMode, supportsDarkMode } = useBrand();
  return (
    <>
      <div className="segmented" role="group" aria-label="Color mode">
        {MODES.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === mode}
            disabled={!supportsDarkMode && value === "dark"}
            title={supportsDarkMode ? undefined : "This brand has no dark theme"}
            onClick={() => setMode(value)}
          >
            {value}
          </button>
        ))}
      </div>
      {loginLink && (
        <Link className="link" href="/login">
          Login page
        </Link>
      )}
      {backLink && (
        <Link className="link" href="/">
          Back to app
        </Link>
      )}
    </>
  );
}

/** Brand navigation rendered with Next's `<Link>`; the active item follows the route. */
export function Navigation() {
  const pathname = usePathname();
  return (
    <BrandNavigation
      aria-label="Main"
      currentPath={pathname}
      renderLink={({ href, ...props }) => <Link href={href} {...props} />}
    />
  );
}

/** What makes this tenant different, read straight from its config. */
export function TenantFacts() {
  const { brand, mode, resolvedMode } = useBrand();
  const layout = useBrandLayout();
  const login = useBrandLogin();
  const facts: [string, string][] = [
    ["Brand", brand.id],
    ["Direction", brand.locale?.dir ?? "ltr"],
    ["Language", brand.locale?.lang ?? "—"],
    ["Mode preference", mode],
    ["Mode shown", resolvedMode],
    ["Sidebar", layout.sidebar.enabled ? layout.sidebar.position : "none (top navigation)"],
    ["Header", layout.header.sticky ? "sticky" : "static"],
    ["Footer", layout.footer.enabled ? "on" : "off"],
    ["Login layout", login.layout],
    ["Inherits from", brand.lineage.length > 1 ? brand.lineage.slice(0, -1).join(" → ") : "—"],
  ];
  return (
    <dl className="facts">
      {facts.map(([term, value]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Features() {
  const { features } = useBrandFeatures();
  return (
    <ul className="features">
      {Object.entries(features).map(([key, enabled]) => (
        <li key={key} data-enabled={enabled}>
          {key}: {enabled ? "on" : "off"}
        </li>
      ))}
    </ul>
  );
}

export function LoginForm() {
  const name = useBrandValue("company.name");
  return (
    <form
      className="login-form"
      aria-label={`Sign in to ${name}`}
      onSubmit={(event) => event.preventDefault()}
    >
      <label>
        Email
        <input type="email" autoComplete="username" />
      </label>
      <label>
        Password
        <input type="password" autoComplete="current-password" />
      </label>
      <BrandButton type="submit" fullWidth>
        Sign in
      </BrandButton>
    </form>
  );
}
