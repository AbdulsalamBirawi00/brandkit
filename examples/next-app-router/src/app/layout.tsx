import { toClientBrand } from "@brandkit/core";
import {
  BrandModeScript,
  COLOR_SCHEME_HINT,
  BrandStyles,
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

import { getBrand } from "@/brand/resolver";

import "@brandkit/ui/styles.css";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  return getBrandMetadata(await getBrand());
}

export async function generateViewport(): Promise<Viewport> {
  return getBrandViewport(await getBrand());
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const brand = await getBrand();
  const mode = getInitialMode(
    brand,
    (await cookies()).get(MODE_COOKIE)?.value,
    // Chromium sends the OS mode once the proxy asks for it (Accept-CH).
    (await headers()).get(COLOR_SCHEME_HINT),
  );

  return (
    <html {...getBrandHtmlProps(brand, mode.resolved)}>
      <head>
        {/* Corrects data-bk-mode before first paint when the preference is "system". */}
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
        </BrandProvider>
      </body>
    </html>
  );
}
