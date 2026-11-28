import type { ColorModePreference } from "@brandkit/core";
import {
  BrandProvider,
  BrandScope,
  useBrand,
  useBrandFeatures,
  useBrandNavigation,
  useBrandValue,
} from "@brandkit/react";
import type { ReactNode } from "react";

import { registry } from "./registry";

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
  const { mode, resolvedMode, setMode, supportsDarkMode } = useBrand();
  return (
    <div className="mode">
      <div className="segmented" role="group" aria-label="Color mode">
        {MODES.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === mode}
            onClick={() => setMode(value)}
          >
            {value}
          </button>
        ))}
      </div>
      <small>
        showing {resolvedMode}
        {supportsDarkMode ? "" : " (this brand has no dark theme, so it stays light)"}
      </small>
    </div>
  );
}

function Header() {
  const name = useBrandValue("company.name");
  return (
    <header className="header">
      <span className="logo" aria-hidden="true">
        {name.slice(0, 1)}
      </span>
      <strong>{name}</strong>
      <span className="spacer" />
      <BrandSwitcher />
      <ModeToggle />
    </header>
  );
}

function Navigation() {
  const items = useBrandNavigation();
  return (
    <nav aria-label="Main">
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <a href={item.href ?? "#"} onClick={(event) => event.preventDefault()}>
              {item.label}
            </a>
            {item.children && (
              <ul>
                {item.children.map((child) => (
                  <li key={child.id}>
                    <a href={child.href ?? "#"} onClick={(event) => event.preventDefault()}>
                      {child.label}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </nav>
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

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      {children}
    </section>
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
            <PreviewBody />
          </BrandScope>
        </BrandProvider>
      ))}
    </div>
  );
}

function PreviewBody() {
  const name = useBrandValue("company.name");
  return (
    <>
      <strong>{name}</strong>
      <button type="button" className="primary">
        Pay now
      </button>
    </>
  );
}

export function App() {
  const { brand } = useBrand();
  const sidebar = brand.layout?.sidebar;
  const hasSidebar = sidebar?.enabled !== false;
  return (
    <div className="shell" data-sidebar={hasSidebar ? (sidebar?.position ?? "start") : "none"}>
      <Header />
      {hasSidebar ? (
        <aside className="sidebar">
          <Navigation />
        </aside>
      ) : (
        <div className="topnav">
          <Navigation />
        </div>
      )}
      <main className="main">
        <Card title="Feature flags">
          <p>Presentation only. The server still checks every permission.</p>
          <Features />
        </Card>
        <Card title="Buttons from tokens">
          <div className="row">
            <button type="button" className="primary">
              Primary
            </button>
            <button type="button" className="secondary">
              Secondary
            </button>
          </div>
        </Card>
        <Card title="All brands (container scope)">
          <Previews />
        </Card>
      </main>
      {brand.layout?.footer?.enabled !== false && (
        <footer className="footer">{brand.layout?.footer?.text ?? brand.company.name}</footer>
      )}
    </div>
  );
}
