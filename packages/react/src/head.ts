/**
 * `useBrandHead` (P3-09, A-13): keeps `document.title`, the favicon and `theme-color` in sync
 * with the active brand in single-page apps. With Next.js, use the server metadata helper
 * instead (P4-08). Previous values are restored on unmount.
 */
import { getBrandHead } from "@brandkit/core";
import type { BrandHeadInfo } from "@brandkit/core";
import { useMemo } from "react";

import { useBrandContext } from "./context";
import { useIsomorphicLayoutEffect } from "./root-scope";

function upsert<T extends HTMLElement>(
  selector: string,
  create: () => T,
): { element: T; created: boolean } {
  const existing = document.head.querySelector<T>(selector);
  if (existing !== null) return { element: existing, created: false };
  const element = create();
  document.head.appendChild(element);
  return { element, created: true };
}

/** Applies the brand's title template, favicon and theme color; returns what it applied. */
export function useBrandHead(pageTitle?: string): BrandHeadInfo {
  const { brand } = useBrandContext("useBrandHead");
  const head = useMemo(() => getBrandHead(brand, pageTitle), [brand, pageTitle]);

  useIsomorphicLayoutEffect(() => {
    const previousTitle = document.title;
    document.title = head.title;
    return () => {
      document.title = previousTitle;
    };
  }, [head.title]);

  useIsomorphicLayoutEffect(() => {
    if (head.favicon === undefined) return;
    const { element, created } = upsert('link[rel="icon"]', () => {
      const link = document.createElement("link");
      link.rel = "icon";
      return link;
    });
    const previous = element.getAttribute("href");
    element.setAttribute("href", head.favicon);
    return () => {
      if (created) element.remove();
      else if (previous === null) element.removeAttribute("href");
      else element.setAttribute("href", previous);
    };
  }, [head.favicon]);

  useIsomorphicLayoutEffect(() => {
    if (head.themeColor === undefined) return;
    const { element, created } = upsert('meta[name="theme-color"]', () => {
      const meta = document.createElement("meta");
      meta.name = "theme-color";
      return meta;
    });
    const previous = element.getAttribute("content");
    element.setAttribute("content", head.themeColor);
    return () => {
      if (created) element.remove();
      else if (previous === null) element.removeAttribute("content");
      else element.setAttribute("content", previous);
    };
  }, [head.themeColor]);

  return head;
}
