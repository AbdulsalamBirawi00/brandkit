import { createElement, useId } from "react";
import type { HTMLAttributes, ReactNode } from "react";

import { cx } from "./class-name";

export interface BrandCardProps extends HTMLAttributes<HTMLElement> {
  /** Element for the card. Default `"div"`; use `"section"` or `"article"` for landmarks. */
  as?: "div" | "section" | "article";
  /** Card title. On a `section` or `article`, it also names the landmark. */
  heading?: ReactNode;
  /** Heading level for `heading`. Default `"h2"`. */
  headingAs?: "h2" | "h3" | "h4";
  /** Content under a divider at the end, e.g. buttons. */
  footer?: ReactNode;
}

/** A surface card in the brand's surface color, border, radius and shadow. */
export function BrandCard({
  as = "div",
  heading,
  headingAs = "h2",
  footer,
  className,
  children,
  ...rest
}: BrandCardProps) {
  const headingId = useId();
  const labelled = heading !== undefined && as !== "div" && rest["aria-label"] === undefined;
  return createElement(
    as,
    {
      ...rest,
      className: cx("bk-card", className),
      "aria-labelledby": labelled ? headingId : rest["aria-labelledby"],
    },
    heading !== undefined &&
      createElement(headingAs, { id: headingId, className: "bk-card-heading" }, heading),
    children,
    footer !== undefined && <div className="bk-card-footer">{footer}</div>,
  );
}
