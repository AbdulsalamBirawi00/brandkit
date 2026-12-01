import { getBrandLayout } from "@brandkit/core";
import { BrandLayout, BrandLogo, BrandSidebarToggle } from "@brandkit/react";
import type { ReactNode } from "react";

import { getBrand } from "@/brand/resolver";
import { Controls, Navigation } from "@/components/client";
import { TenantLinks } from "@/components/tenant-links";

/** App shell. The server already knows the tenant's layout, so the HTML is final on arrival. */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const layout = getBrandLayout(await getBrand());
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
          <div className="controls">
            <TenantLinks />
            <Controls loginLink />
          </div>
        </>
      }
      sidebar={<Navigation />}
    >
      {children}
    </BrandLayout>
  );
}
