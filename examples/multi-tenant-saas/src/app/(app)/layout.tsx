import { getBrandLayout } from "@brandkit/core";
import { BrandLayout, BrandLogo, BrandSidebarToggle } from "@brandkit/react";
import Link from "next/link";
import type { ReactNode } from "react";

import { getBrand } from "@/brand/resolver";
import { ModeSwitch, Navigation } from "@/components/shell";
import { getCopy } from "@/lib/copy";

/**
 * The dashboard shell. One component for every tenant: the sidebar's side, the sticky header,
 * the footer and the navigation all come from the tenant's config, on the server.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const brand = await getBrand();
  const layout = getBrandLayout(brand);
  const copy = getCopy(brand.locale?.lang);
  return (
    <BrandLayout
      sidebarLabel={copy.sidebar}
      skipLinkLabel={copy.skipToContent}
      header={
        <>
          {layout.sidebar.enabled && (
            <BrandSidebarToggle
              aria-label={copy.toggleSidebar}
              className="border-border hover:bg-muted rounded-md border px-2.5 py-1"
            >
              ☰
            </BrandSidebarToggle>
          )}
          {layout.header.showLogo && (
            <Link href="/" className="flex items-center">
              <BrandLogo className="h-8 w-auto" />
            </Link>
          )}
          {!layout.sidebar.enabled && <Navigation />}
          <span className="flex-1" />
          <ModeSwitch />
          <Link href="/login" className="text-primary text-sm font-medium underline">
            {copy.signOut}
          </Link>
        </>
      }
      sidebar={<Navigation />}
    >
      {children}
    </BrandLayout>
  );
}
