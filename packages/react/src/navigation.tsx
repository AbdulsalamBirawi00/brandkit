/**
 * Headless navigation tree (P3-05, P3-06; G-08). Renders `<nav><ul><li>` with the brand's
 * visible items. Links, icons and item content can be replaced, so it works with any router
 * and any styling.
 */
import type { BrandNavigationItem } from "@brandkit/core";
import type { ComponentType, HTMLAttributes, ReactNode } from "react";

import { useBrandNavigation } from "./hooks";

/** Props for the link element; spread them on your router's link component. */
export interface BrandNavigationLinkProps {
  href: string;
  children: ReactNode;
  "aria-current"?: "page";
  target?: "_blank";
  rel?: "noopener noreferrer";
}

/** Icon components by the `icon` key used in brand navigation, e.g. `{ home: HomeIcon }`. */
export type BrandIconMap = Readonly<Record<string, ComponentType<{ "aria-hidden": true }>>>;

export interface BrandNavigationItemState {
  /** This item's `href` is the current page. */
  active: boolean;
  /** This item or one of its descendants is the current page. */
  activeTrail: boolean;
  /** 0 for top-level items. */
  depth: number;
  /** What BrandNavigation would render inside the `<li>` (link or label, then children). */
  defaultContent: ReactNode;
}

export interface BrandNavigationProps extends HTMLAttributes<HTMLElement> {
  /** Path of the current page; the item with this `href` gets `aria-current="page"`. */
  currentPath?: string;
  /** Custom active check; overrides `currentPath`. */
  isActive?: (item: BrandNavigationItem) => boolean;
  /** Icon components for the items' `icon` keys (P3-06). Unknown keys render no icon. */
  icons?: BrandIconMap;
  /** Renders a link, e.g. `(props) => <Link {...props} />` for a client-side router. */
  renderLink?: (props: BrandNavigationLinkProps, item: BrandNavigationItem) => ReactNode;
  /** Replaces the content of each `<li>`. */
  renderItem?: (item: BrandNavigationItem, state: BrandNavigationItemState) => ReactNode;
}

const defaultLink = (props: BrandNavigationLinkProps): ReactNode => <a {...props} />;

/**
 * The active brand's navigation with hidden items removed (G-08). Visibility here is
 * presentation only, never authorization (plan §21 rule 5).
 */
export function BrandNavigation({
  currentPath,
  isActive,
  icons,
  renderLink = defaultLink,
  renderItem,
  ...rest
}: BrandNavigationProps) {
  const items = useBrandNavigation();
  const checkActive =
    isActive ??
    ((item: BrandNavigationItem) => item.href !== undefined && item.href === currentPath);

  const isOnTrail = (item: BrandNavigationItem): boolean =>
    checkActive(item) || (item.children ?? []).some(isOnTrail);

  const renderList = (list: BrandNavigationItem[], depth: number): ReactNode => (
    <ul>
      {list.map((item) => {
        const active = checkActive(item);
        const activeTrail = isOnTrail(item);
        const Icon =
          item.icon !== undefined && icons !== undefined && Object.hasOwn(icons, item.icon)
            ? icons[item.icon]
            : undefined;
        const label = (
          <>
            {Icon !== undefined && <Icon aria-hidden />}
            {item.label}
          </>
        );
        const linkProps: BrandNavigationLinkProps = { href: item.href ?? "", children: label };
        if (active) linkProps["aria-current"] = "page";
        if (item.external === true) {
          linkProps.target = "_blank";
          linkProps.rel = "noopener noreferrer";
        }
        const defaultContent = (
          <>
            {item.href === undefined ? <span>{label}</span> : renderLink(linkProps, item)}
            {item.children !== undefined && renderList(item.children, depth + 1)}
          </>
        );
        return (
          <li key={item.id} data-bk-active={activeTrail ? "" : undefined}>
            {renderItem === undefined
              ? defaultContent
              : renderItem(item, { active, activeTrail, depth, defaultContent })}
          </li>
        );
      })}
    </ul>
  );

  return <nav {...rest}>{renderList(items, 0)}</nav>;
}
