import { toClientBrand } from "@brandkit/core";
import {
  BrandModeScript,
  BrandStyles,
  COLOR_SCHEME_HINT,
  getBrandHtmlProps,
  getBrandMetadata,
  getBrandViewport,
  getInitialMode,
  MODE_COOKIE,
} from "@brandkit/next/server";
import { BrandProvider } from "@brandkit/next/client";
import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";

import { registry, TENANT_LABELS } from "@/brand/registry";
import { getBrand } from "@/brand/resolver";
import { BrandKitDevtools } from "@/components/devtools";

import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  return getBrandMetadata(await getBrand());
}

export async function generateViewport(): Promise<Viewport> {
  return getBrandViewport(await getBrand());
}

/** Only names and hostnames reach the browser, never the other tenants' configs. */
const DEVTOOLS_TENANTS = TENANT_LABELS.map((label) => ({
  label,
  name: registry.brands[label].company?.name ?? label,
}));

export default async function RootLayout({ children }: { children: ReactNode }) {
  const brand = await getBrand();
  const mode = getInitialMode(
    brand,
    (await cookies()).get(MODE_COOKIE)?.value,
    (await headers()).get(COLOR_SCHEME_HINT),
  );

  return (
    <html {...getBrandHtmlProps(brand, mode.resolved)}>
      <head>
        <BrandModeScript defaultMode={brand.theme.defaultMode} />
        <BrandStyles brand={brand} />
      </head>
      <body>
        <BrandProvider
          initialBrand={toClientBrand(brand)}
          defaultMode={mode.preference}
          initialResolvedMode={mode.resolved}
        >
          {children}
          {/* Example-only dev tool (A-12): not rendered in production builds. */}
          {process.env.NODE_ENV === "development" && (
            <BrandKitDevtools tenants={DEVTOOLS_TENANTS} />
          )}
        </BrandProvider>
      </body>
    </html>
  );
}
