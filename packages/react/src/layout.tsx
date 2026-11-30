/**
 * Headless app shell (P3-04, P3-10; G-01, A-01). Landmarks in a fixed DOM order (header,
 * sidebar, main, footer) whatever side the sidebar is on; the host's CSS places them using the
 * `data-bk-*` attributes. No styles are applied.
 */
import { BrandKitError, BrandKitErrorCode, getBrandLayout } from "@brandkit/core";
import type { ResolvedBrandLayout } from "@brandkit/core";
import { createContext, useCallback, useContext, useId, useMemo, useState } from "react";
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";

import { useBrandContext } from "./context";
import { BrandLinkList } from "./links";

/** The brand's layout with defaults applied (header on, sidebar at `start`, footer when it has content). */
export function useBrandLayout(): ResolvedBrandLayout {
  const { brand } = useBrandContext("useBrandLayout");
  return useMemo(() => getBrandLayout(brand), [brand]);
}

export interface BrandSidebarState {
  /** `id` of the sidebar element, for `aria-controls`. */
  id: string;
  position: "start" | "end";
  collapsible: boolean;
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  toggle: () => void;
}

const SidebarContext = createContext<BrandSidebarState | null>(null);
SidebarContext.displayName = "BrandKitSidebar";

/** Moves focus to the sidebar's toggle when it is inside the sidebar about to hide (P3-10). */
function rescueFocus(sidebarId: string): void {
  if (typeof document === "undefined") return;
  const sidebar = document.getElementById(sidebarId);
  const active = document.activeElement;
  if (sidebar === null || active === null || !sidebar.contains(active)) return;
  const toggle = [...document.querySelectorAll<HTMLElement>("[data-bk-sidebar-toggle]")].find(
    (element) => element.getAttribute("data-bk-sidebar-toggle") === sidebarId,
  );
  toggle?.focus();
}

function useSidebarState(layout: ResolvedBrandLayout): BrandSidebarState {
  const id = useId();
  const { collapsible, defaultCollapsed, position } = layout.sidebar;
  const [collapsedState, setCollapsedState] = useState(defaultCollapsed);
  const collapsed = collapsible && collapsedState;

  const setCollapsed = useCallback(
    (next: boolean) => {
      if (!collapsible) return;
      if (next) rescueFocus(id);
      setCollapsedState(next);
    },
    [collapsible, id],
  );
  const toggle = useCallback(() => setCollapsed(!collapsed), [setCollapsed, collapsed]);

  return useMemo(
    () => ({ id, position, collapsible, collapsed, setCollapsed, toggle }),
    [id, position, collapsible, collapsed, setCollapsed, toggle],
  );
}

function useSidebarContext(name: string): BrandSidebarState {
  const value = useContext(SidebarContext);
  if (value === null) {
    throw new BrandKitError(
      BrandKitErrorCode.MissingProvider,
      `${name} must be used inside <BrandLayout>.`,
    );
  }
  return value;
}

/** Sidebar collapse state inside `<BrandLayout>`, e.g. for a custom toggle. */
export function useBrandSidebar(): BrandSidebarState {
  return useSidebarContext("useBrandSidebar");
}

export interface BrandLayoutProps extends HTMLAttributes<HTMLDivElement> {
  /** Content of the `<header>` landmark. */
  header?: ReactNode;
  /** Content of the sidebar `<aside>`, e.g. `<BrandNavigation />`. */
  sidebar?: ReactNode;
  /** Content of the `<footer>`. Default: the brand's footer text and links. */
  footer?: ReactNode;
  /** Accessible name of the sidebar, e.g. `"Sidebar"` in the page's language. */
  sidebarLabel?: string;
  /** When set, renders a "skip to content" link with this text before everything else. */
  skipLinkLabel?: string;
  /** Main content. */
  children?: ReactNode;
}

/**
 * The brand's app shell. Disabled parts (per `brand.layout`) are not rendered. The root carries
 * `data-bk-layout` (variant), `data-bk-sidebar` (`start`, `end` or `none`) and
 * `data-bk-sidebar-collapsed` for the host's CSS.
 */
export function BrandLayout({
  header,
  sidebar,
  footer,
  sidebarLabel,
  skipLinkLabel,
  children,
  ...rest
}: BrandLayoutProps) {
  const layout = useBrandLayout();
  const state = useSidebarState(layout);
  const mainId = useId();
  return (
    <SidebarContext.Provider value={state}>
      <div
        {...rest}
        data-bk-layout={layout.variant ?? ""}
        data-bk-sidebar={layout.sidebar.enabled ? layout.sidebar.position : "none"}
        data-bk-sidebar-collapsed={state.collapsed ? "" : undefined}
      >
        {skipLinkLabel !== undefined && (
          <a href={`#${mainId}`} data-bk-skip-link="">
            {skipLinkLabel}
          </a>
        )}
        <BrandHeader>{header}</BrandHeader>
        <BrandSidebar aria-label={sidebarLabel}>{sidebar}</BrandSidebar>
        <main id={mainId} tabIndex={-1}>
          {children}
        </main>
        <BrandFooter>{footer}</BrandFooter>
      </div>
    </SidebarContext.Provider>
  );
}

/** `<header>` when the brand's header is enabled; `data-bk-sticky` when it should stick. */
export function BrandHeader({ children, ...rest }: HTMLAttributes<HTMLElement>) {
  const { header } = useBrandLayout();
  if (!header.enabled) return null;
  return (
    <header {...rest} data-bk-sticky={header.sticky ? "" : undefined}>
      {children}
    </header>
  );
}

export interface BrandSidebarProps extends HTMLAttributes<HTMLElement> {
  /**
   * Hide the sidebar (`hidden` attribute) while collapsed. Default `true`. Set `false` for an
   * icon rail styled through `data-bk-collapsed`.
   */
  hideWhenCollapsed?: boolean;
}

/** `<aside>` when the brand's sidebar is enabled. Use inside `<BrandLayout>` for collapsing. */
export function BrandSidebar({ hideWhenCollapsed = true, children, ...rest }: BrandSidebarProps) {
  const layout = useBrandLayout();
  const own = useSidebarState(layout);
  const state = useContext(SidebarContext) ?? own;
  if (!layout.sidebar.enabled) return null;
  return (
    <aside
      {...rest}
      id={state.id}
      data-bk-position={state.position}
      data-bk-collapsed={state.collapsed ? "" : undefined}
      hidden={state.collapsed && hideWhenCollapsed}
    >
      {children}
    </aside>
  );
}

/**
 * Button that collapses and expands the sidebar, with `aria-expanded` and `aria-controls`.
 * Renders nothing when the brand's sidebar is disabled or not collapsible. Pass the visible
 * label (or an icon plus `aria-label`) as you would for any button.
 */
export function BrandSidebarToggle({
  onClick,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type">) {
  const layout = useBrandLayout();
  const state = useSidebarContext("BrandSidebarToggle");
  if (!layout.sidebar.enabled || !state.collapsible) return null;
  return (
    <button
      {...rest}
      data-bk-sidebar-toggle={state.id}
      type="button"
      aria-expanded={!state.collapsed}
      aria-controls={state.id}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) state.toggle();
      }}
    />
  );
}

/** `<footer>` when the brand's footer is enabled; without children, the brand's text and links. */
export function BrandFooter({ children, ...rest }: HTMLAttributes<HTMLElement>) {
  const { footer } = useBrandLayout();
  if (!footer.enabled) return null;
  return (
    <footer {...rest}>
      {children ?? (
        <>
          {footer.text !== undefined && <p>{footer.text}</p>}
          <BrandLinkList links={footer.links} />
        </>
      )}
    </footer>
  );
}
