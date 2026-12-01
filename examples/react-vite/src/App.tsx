import type { ColorModePreference } from "@brandkit/core";
import {
  BrandLayout,
  BrandLogo,
  BrandNavigation,
  BrandProvider,
  BrandScope,
  BrandSidebarToggle,
  Feature,
  useBrand,
  useBrandFeatures,
  useBrandHead,
  useBrandLayout,
  useBrandLogin,
  useBrandValue,
} from "@brandkit/react";
import { BrandButton, BrandCard, BrandLoginShell } from "@brandkit/ui";
import { useState } from "react";

import { getPageFromUrl, registry, setPageInUrl } from "./registry";
import type { Page } from "./registry";

const MODES: ColorModePreference[] = ["light", "dark", "system"];
const BRAND_IDS = Object.keys(registry.brands) as (keyof typeof registry.brands)[];

function BrandSwitcher() {
  const { brandId, setBrand } = useBrand();
  return (
    <div className="segmented" role="group" aria-label="Brand">
      {BRAND_IDS.map((id) => (
        <button key={id} type="button" aria-pressed={id === brandId} onClick={() => setBrand(id)}>
          {id}
        </button>
      ))}
    </div>
  );
}

function ModeToggle() {
  const { mode, setMode, supportsDarkMode } = useBrand();
  return (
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
  );
}

function Controls({ page, onPage }: { page: Page; onPage: (page: Page) => void }) {
  return (
    <div className="controls">
      <BrandSwitcher />
      <ModeToggle />
      <button
        type="button"
        className="link"
        onClick={() => onPage(page === "app" ? "login" : "app")}
      >
        {page === "app" ? "Login page" : "Back to app"}
      </button>
    </div>
  );
}

function Navigation() {
  return (
    <BrandNavigation
      aria-label="Main"
      currentPath="/"
      // A client-side router would render its own link here.
      renderLink={(props) => <a {...props} onClick={(event) => event.preventDefault()} />}
    />
  );
}

/** What makes this tenant different, read straight from its config. */
function TenantFacts() {
  const { brand, resolvedMode } = useBrand();
  const layout = useBrandLayout();
  const login = useBrandLogin();
  const facts: [string, string][] = [
    ["Direction", brand.locale?.dir ?? "ltr"],
    ["Language", brand.locale?.lang ?? "—"],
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

function Features() {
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

/** Every brand side by side in container scope (G-16), sharing the page's mode. */
function Previews() {
  const { mode } = useBrand();
  return (
    <div className="previews">
      {BRAND_IDS.map((id) => (
        <BrandProvider key={id} registry={registry} defaultBrandId={id} mode={mode} scope="none">
          <BrandScope className="preview">
            <BrandLogo className="preview-logo" />
            <BrandButton size="sm">Pay now</BrandButton>
          </BrandScope>
        </BrandProvider>
      ))}
    </div>
  );
}

function AppPage({ onPage }: { onPage: (page: Page) => void }) {
  const layout = useBrandLayout();
  useBrandHead("Home");
  return (
    <BrandLayout
      className="shell"
      sidebarLabel="Sidebar"
      skipLinkLabel="Skip to content"
      header={
        <>
          <BrandSidebarToggle className="icon-button" aria-label="Toggle sidebar">
            ☰
          </BrandSidebarToggle>
          {layout.header.showLogo && <BrandLogo className="logo" />}
          {!layout.sidebar.enabled && <Navigation />}
          <span className="spacer" />
          <Controls page="app" onPage={onPage} />
        </>
      }
      sidebar={<Navigation />}
    >
      <BrandCard as="section" heading="This tenant">
        <TenantFacts />
      </BrandCard>
      <BrandCard as="section" heading="Feature flags">
        <p>Presentation only. The server still checks every permission.</p>
        <Features />
      </BrandCard>
      <Feature name="cards">
        <BrandCard as="section" heading="Cards">
          <p>Shown only to brands with the cards feature.</p>
        </BrandCard>
      </Feature>
      <BrandCard
        as="section"
        heading="@brandkit/ui"
        footer={<BrandButton variant="ghost">Cancel</BrandButton>}
      >
        <p>BrandButton and BrandCard, styled only with the brand's tokens.</p>
        <div className="row">
          <BrandButton>Primary</BrandButton>
          <BrandButton variant="secondary">Secondary</BrandButton>
          <BrandButton variant="outline">Outline</BrandButton>
          <BrandButton variant="danger">Danger</BrandButton>
        </div>
      </BrandCard>
      <BrandCard as="section" heading="All brands (container scope)">
        <Previews />
      </BrandCard>
    </BrandLayout>
  );
}

function LoginPage({ onPage }: { onPage: (page: Page) => void }) {
  const name = useBrandValue("company.name");
  useBrandHead("Sign in");
  return (
    <div className="login-page">
      <Controls page="login" onPage={onPage} />
      <BrandLoginShell>
        {/* The sign-in form and its logic belong to the host app. */}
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
      </BrandLoginShell>
    </div>
  );
}

export function App() {
  const [page, setPage] = useState<Page>(getPageFromUrl);
  const go = (next: Page) => {
    setPage(next);
    setPageInUrl(next);
  };
  return page === "login" ? <LoginPage onPage={go} /> : <AppPage onPage={go} />;
}
