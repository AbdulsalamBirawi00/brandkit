import { BrandKitErrorCode, resolveBrand } from "@brandkit/core";
import { fixtureRegistry } from "@brandkit/core/fixtures";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BrandImage, BrandLogo, BrandText, Feature } from "./components";
import { renderWithBrand } from "./testing";

const acme = resolveBrand(fixtureRegistry, "acme");
const nova = resolveBrand(fixtureRegistry, "nova");

describe("BrandLogo (P3-01)", () => {
  it("renders the logo with the company name as alt", () => {
    renderWithBrand(<BrandLogo className="logo" width={32} />, { brand: acme });
    const img = screen.getByRole("img");
    expect(img.getAttribute("src")).toBe("/brands/acme/logo.svg");
    expect(img.getAttribute("alt")).toBe("Acme Finance");
    expect(img.className).toBe("logo");
    expect(img.getAttribute("width")).toBe("32");
  });

  it("switches to the dark logo in dark mode and back", () => {
    renderWithBrand(<BrandLogo />, { brand: acme, mode: "dark" });
    expect(screen.getByRole("img").getAttribute("src")).toBe("/brands/acme/logo-dark.svg");
  });

  it("lets the browser pick the logo under the system preference (same markup on server and client)", () => {
    renderWithBrand(<BrandLogo className="logo" />, { brand: acme, mode: "system" });
    const img = screen.getByRole("img");
    expect(img.getAttribute("src")).toBe("/brands/acme/logo.svg");
    expect(img.className).toBe("logo");
    const source = img.parentElement?.querySelector("source");
    expect(img.parentElement?.tagName).toBe("PICTURE");
    expect(source?.getAttribute("srcset")).toBe("/brands/acme/logo-dark.svg");
    expect(source?.getAttribute("media")).toBe("(prefers-color-scheme: dark)");
  });

  it("uses a plain img under system when there is no dark logo or no dark theme", () => {
    const { unmount } = renderWithBrand(<BrandLogo />, { brand: nova, mode: "system" });
    expect(document.querySelector("picture")).toBeNull();
    unmount();
    const lightOnly = { ...acme, theme: { modes: { light: acme.theme.modes.light } } };
    renderWithBrand(<BrandLogo />, { brand: lightOnly, mode: "system" });
    expect(document.querySelector("picture")).toBeNull();
    expect(screen.getByRole("img").getAttribute("src")).toBe("/brands/acme/logo.svg");
  });

  it("forces a variant and falls back to the main logo", () => {
    const { unmount } = renderWithBrand(
      <>
        <BrandLogo variant="dark" />
        <BrandLogo variant="compact" />
        <BrandLogo variant="default" alt="" />
      </>,
      { brand: acme, mode: "dark" },
    );
    const sources = [...document.querySelectorAll("img")].map((img) => img.getAttribute("src"));
    expect(sources).toEqual([
      "/brands/acme/logo-dark.svg",
      "/brands/acme/mark.svg",
      "/brands/acme/logo.svg",
    ]);
    unmount();
    renderWithBrand(<BrandLogo variant="compact" />, { brand: nova, mode: "dark" });
    expect(screen.getByRole("img").getAttribute("src")).toBe("/brands/nova/logo.svg");
  });

  it("renders the fallback without any logo", () => {
    renderWithBrand(<BrandLogo fallback={<b>Bare</b>} />, {
      brand: { ...nova, assets: undefined },
    });
    expect(screen.getByText("Bare")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("needs a provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(<BrandLogo />)).toThrow(
      expect.objectContaining({ code: BrandKitErrorCode.MissingProvider }),
    );
    vi.restoreAllMocks();
  });
});

describe("BrandImage (P3-02)", () => {
  it("renders a named asset", () => {
    renderWithBrand(<BrandImage name="favicon" alt="" data-testid="icon" />, { brand: acme });
    expect(screen.getByTestId("icon").getAttribute("src")).toBe("/brands/acme/favicon.png");
  });

  it("renders the fallback for a missing asset, never an inherited property", () => {
    renderWithBrand(
      <>
        <BrandImage name="loginHero" alt="Hero" fallback={<i>no hero</i>} />
        <BrandImage name="toString" alt="x" />
      </>,
      { brand: acme },
    );
    expect(screen.getByText("no hero")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    renderWithBrand(<BrandImage name="logo" alt="x" fallback="none" />, {
      brand: { ...acme, assets: undefined },
    });
    expect(screen.getByText("none")).toBeTruthy();
  });
});

describe("BrandText (P3-03)", () => {
  it("renders a text value in the chosen element", () => {
    renderWithBrand(
      <>
        <BrandText path="company.name" as="h1" className="title" />
        <BrandText path="schemaVersion" />
      </>,
      { brand: acme },
    );
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toBe("Acme Finance");
    expect(heading.className).toBe("title");
    expect(screen.getByText("1").tagName).toBe("SPAN");
  });

  it("renders the fallback for missing or non-text values", () => {
    renderWithBrand(
      <>
        <BrandText path="company.description" fallback={<p>no description</p>} />
        <BrandText path="company" fallback={<p>not text</p>} />
      </>,
      { brand: acme },
    );
    expect(screen.getByText("no description")).toBeTruthy();
    expect(screen.getByText("not text")).toBeTruthy();
  });
});

describe("Feature (P3-07)", () => {
  it("shows children only for features set to true", () => {
    renderWithBrand(
      <>
        <Feature name="payments">
          <p>payments</p>
        </Feature>
        <Feature name="analytics" fallback={<p>analytics off</p>}>
          <p>analytics</p>
        </Feature>
        <Feature name="unknown">
          <p>unknown</p>
        </Feature>
      </>,
      { brand: acme },
    );
    expect(screen.getByText("payments")).toBeTruthy();
    expect(screen.getByText("analytics off")).toBeTruthy();
    expect(screen.queryByText("unknown")).toBeNull();
  });
});
