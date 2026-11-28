import { resolveBrand } from "@brandkit/core";
import { fixtureRegistry } from "@brandkit/core/fixtures";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useBrand } from "./hooks";
import { renderWithBrand } from "./testing";

function Probe() {
  const { brandId, mode } = useBrand();
  return (
    <p>
      {brandId}/{mode}
    </p>
  );
}

describe("renderWithBrand (P2-16)", () => {
  it("renders with a brand ID from a registry, in light mode by default", () => {
    renderWithBrand(<Probe />, { registry: fixtureRegistry, brand: "nova" });
    expect(screen.getByText("nova/light")).toBeTruthy();
    expect(document.cookie).toBe("");
  });

  it("renders with the registry default and a given mode", () => {
    renderWithBrand(<Probe />, { registry: fixtureRegistry, mode: "dark" });
    expect(screen.getByText("acme/dark")).toBeTruthy();
  });

  it("renders with a resolved brand and no registry", () => {
    renderWithBrand(<Probe />, { brand: resolveBrand(fixtureRegistry, "orbit") });
    expect(screen.getByText("orbit/light")).toBeTruthy();
  });

  it("passes extra provider props", () => {
    renderWithBrand(<Probe />, { registry: fixtureRegistry, providerProps: { scope: "none" } });
    expect(document.head.querySelector("style[data-bk]")).toBeNull();
  });
});
