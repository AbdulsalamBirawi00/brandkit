import { resolveBrand } from "@brandkit/core";
import { fixtureRegistry } from "@brandkit/core/fixtures";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BrandLogin } from "./login";
import { renderWithBrand } from "./testing";

const brand = (id: string) => resolveBrand(fixtureRegistry, id);

const Form = () => (
  <form aria-label="Sign in">
    <input aria-label="Email" />
  </form>
);

describe("BrandLogin (P3-08)", () => {
  it("split: media, logo, title, subtitle, host form and links", () => {
    renderWithBrand(
      <BrandLogin data-testid="login">
        <Form />
      </BrandLogin>,
      { brand: brand("acme") },
    );
    const region = screen.getByRole("region", { name: "Sign in to Acme" });
    expect(region.getAttribute("data-bk-login")).toBe("split");
    const images = [...region.querySelectorAll("img")];
    expect(images.map((img) => [img.getAttribute("src"), img.getAttribute("alt")])).toEqual([
      ["/brands/acme/login.jpg", ""],
      ["/brands/acme/logo.svg", "Acme Finance"],
    ]);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sign in to Acme");
    expect(screen.getByText("Banking for growing teams")).toBeTruthy();
    expect(screen.getByRole("form", { name: "Sign in" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Need help?" }).getAttribute("href")).toBe(
      "mailto:support@acme.example",
    );
  });

  it("centered: falls back to the brand logo and company name", () => {
    renderWithBrand(<BrandLogin titleAs="h2" />, { brand: brand("nova") });
    const region = screen.getByRole("region", { name: "Nova Pay" });
    expect(region.getAttribute("data-bk-login")).toBe("centered");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Nova Pay");
    expect(region.querySelector("img")?.getAttribute("src")).toBe("/brands/nova/logo.svg");
    expect(region.querySelector("ul")).toBeNull();
  });

  it("minimal: title and form only", () => {
    renderWithBrand(
      <BrandLogin>
        <Form />
      </BrandLogin>,
      {
        brand: {
          ...brand("orbit"),
          login: { title: "تسجيل الدخول", subtitle: "x", layout: "minimal" },
        },
      },
    );
    const region = screen.getByRole("region", { name: "تسجيل الدخول" });
    expect(region.getAttribute("data-bk-login")).toBe("minimal");
    expect(region.querySelector("img")).toBeNull();
    expect(screen.queryByText("x")).toBeNull();
  });

  it("split without a background image and a brand without any logo", () => {
    renderWithBrand(<BrandLogin />, {
      brand: { ...brand("acme"), assets: undefined, login: { layout: "split" } },
    });
    expect(screen.getByRole("region").querySelector("img")).toBeNull();
  });
});
