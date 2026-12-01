"use client";

import type { ColorModePreference } from "@brandkit/core";
import { useBrand, useBrandFeatures, useBrandLayout } from "@brandkit/react";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";

export interface DevtoolsTenant {
  /** Subdomain label, e.g. `nova` for nova.localhost. */
  label: string;
  name: string;
}

const SWATCHES = [
  "primary",
  "secondary",
  "background",
  "surface",
  "muted",
  "border",
  "success",
  "danger",
] as const;
const MODES: ColorModePreference[] = ["light", "dark", "system"];

/** The same path on another tenant's hostname: acme.localhost:3150/cards → nova.localhost:3150/cards. */
function tenantUrl(label: string, pathname: string): string {
  const { protocol, port } = window.location;
  return `${protocol}//${label}.localhost${port === "" ? "" : `:${port}`}${pathname}`;
}

/**
 * Dev brand switcher (P5-05, A-12). Example-only: the root layout renders it in development and
 * never in a production build. Tenants are chosen by hostname, so switching tenant is a
 * navigation to the same path on the other host; switching mode uses BrandKit's own `setMode`.
 */
export function BrandKitDevtools({ tenants }: { tenants: DevtoolsTenant[] }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const pathname = usePathname();
  const { brand, mode, resolvedMode, setMode, supportsDarkMode } = useBrand();
  const { features } = useBrandFeatures();
  const layout = useBrandLayout();

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const facts: [string, string][] = [
    ["Brand", brand.id],
    ["Language", `${brand.locale?.lang ?? "—"} (${brand.locale?.dir ?? "ltr"})`],
    ["Mode", `${mode} → ${resolvedMode}`],
    ["Layout", layout.sidebar.enabled ? `sidebar ${layout.sidebar.position}` : "top navigation"],
  ];

  return (
    <div
      lang="en"
      dir="ltr"
      className="fixed end-4 bottom-4 z-50 grid justify-items-end gap-2 font-sans text-sm"
    >
      {open && (
        <section
          id={panelId}
          aria-label="BrandKit devtools"
          className="w-80 rounded-lg border border-zinc-300 bg-white p-4 text-zinc-900 shadow-xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
        >
          <h2 className="m-0 mb-3 font-sans text-base font-semibold">BrandKit devtools</h2>

          <nav aria-label="Switch tenant" className="mb-3">
            <ul className="m-0 grid list-none gap-1 p-0">
              {tenants.map((tenant) => {
                const current = tenant.label === brand.id;
                return (
                  <li key={tenant.label}>
                    <a
                      href={tenantUrl(tenant.label, pathname)}
                      aria-current={current ? "page" : undefined}
                      className="flex justify-between rounded-md px-2 py-1.5 text-inherit no-underline hover:bg-zinc-100 aria-[current=page]:bg-zinc-900 aria-[current=page]:text-white dark:hover:bg-zinc-800 dark:aria-[current=page]:bg-zinc-100 dark:aria-[current=page]:text-zinc-900"
                    >
                      <span>{tenant.name}</span>
                      <span className="opacity-75">{tenant.label}.localhost</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div role="group" aria-label="Color mode" className="mb-3 flex gap-1">
            {MODES.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={value === mode}
                disabled={!supportsDarkMode && value === "dark"}
                onClick={() => setMode(value)}
                className="flex-1 rounded-md border border-zinc-300 px-2 py-1 disabled:opacity-50 aria-pressed:border-zinc-900 aria-pressed:bg-zinc-900 aria-pressed:text-white dark:border-zinc-700 dark:aria-pressed:border-zinc-100 dark:aria-pressed:bg-zinc-100 dark:aria-pressed:text-zinc-900"
              >
                {value}
              </button>
            ))}
          </div>

          <dl className="m-0 mb-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            {facts.map(([term, value]) => (
              <div key={term} className="contents">
                <dt className="text-zinc-600 dark:text-zinc-400">{term}</dt>
                <dd className="m-0 font-mono text-xs leading-5">{value}</dd>
              </div>
            ))}
            <dt className="text-zinc-600 dark:text-zinc-400">Features</dt>
            <dd className="m-0 font-mono text-xs leading-5">
              {Object.entries(features)
                .map(([key, on]) => `${on ? "✓" : "✗"} ${key}`)
                .join("  ")}
            </dd>
          </dl>

          <ul aria-label="Color tokens" className="m-0 grid list-none grid-cols-4 gap-2 p-0">
            {SWATCHES.map((name) => (
              <li key={name} className="grid justify-items-center gap-1 text-xs">
                <span
                  aria-hidden
                  className="size-8 rounded-md border border-zinc-300 dark:border-zinc-700"
                  style={{ background: `var(--bk-color-${name})` }}
                />
                {name}
              </li>
            ))}
          </ul>
        </section>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(!open)}
        className="rounded-full bg-zinc-900 px-4 py-2 font-semibold text-white shadow-lg hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
      >
        BrandKit
      </button>
    </div>
  );
}
