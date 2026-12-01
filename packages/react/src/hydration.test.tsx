/**
 * Server render → client hydration under the "system" preference (D-76). The server cannot
 * know the OS mode, so hydration must reproduce the server HTML exactly, while the page itself
 * shows the real mode from the first paint.
 */
import { fixtureRegistry } from "@brandkit/core/fixtures";
import { act } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BrandProvider } from "./BrandProvider";
import type { BrandProviderProps } from "./BrandProvider";
import { BrandLogo } from "./components";
import { useBrand } from "./hooks";
import { BrandScope } from "./scope";

function stubOs(mode: "light" | "dark") {
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query,
    matches: mode === "dark",
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

function Probe() {
  const { resolvedMode } = useBrand();
  return <p data-testid="probe">{resolvedMode}</p>;
}

/** Renders on the "server" (no matchMedia), then hydrates on a dark-OS "client". */
async function serverThenClient(ui: ReactNode, props: Partial<BrandProviderProps> = {}) {
  const tree = (
    <BrandProvider registry={fixtureRegistry} defaultBrandId="acme" defaultMode="system" {...props}>
      {ui}
    </BrandProvider>
  );
  vi.stubGlobal("matchMedia", undefined);
  const html = renderToString(tree);

  stubOs("dark");
  // What the no-flash script does before React loads.
  document.documentElement.setAttribute("data-bk-mode", "dark");
  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.appendChild(container);

  const written: (string | null)[] = [];
  const observer = new MutationObserver(() =>
    written.push(document.documentElement.getAttribute("data-bk-mode")),
  );
  observer.observe(document.documentElement, { attributeFilter: ["data-bk-mode"] });
  const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);

  await act(async () => {
    hydrateRoot(container, tree);
  });
  await act(async () => Promise.resolve());
  observer.disconnect();
  return { html, container, written, errors };
}

beforeEach(() => {
  document.cookie = "bk-mode=; max-age=0; path=/";
  document.documentElement.removeAttribute("data-bk-mode");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("hydration under the system preference (D-76)", () => {
  it("matches the server HTML, then follows the OS without a flash", async () => {
    const { html, container, written, errors } = await serverThenClient(<Probe />);
    expect(html).toContain(">light</p>");
    expect(errors).not.toHaveBeenCalled();
    // The page never went light: <html> keeps the script's "dark" throughout.
    expect(written.every((value) => value === "dark")).toBe(true);
    expect(document.documentElement.getAttribute("data-bk-mode")).toBe("dark");
    // Mode-dependent output catches up right after hydration.
    expect(container.textContent).toBe("dark");
  });

  it("renders the server's resolved mode when it knew it (client hint)", async () => {
    const { html, container, errors } = await serverThenClient(<Probe />, {
      initialResolvedMode: "dark",
    });
    expect(html).toContain(">dark</p>");
    expect(errors).not.toHaveBeenCalled();
    expect(container.textContent).toBe("dark");
  });

  it("keeps BrandScope and BrandLogo markup identical on server and client", async () => {
    const { html, container, errors } = await serverThenClient(
      <BrandProvider
        registry={fixtureRegistry}
        defaultBrandId="nova"
        defaultMode="system"
        scope="none"
      >
        <BrandScope>
          <BrandLogo />
        </BrandScope>
      </BrandProvider>,
    );
    expect(html).toContain('data-bk-mode="system"');
    expect(errors).not.toHaveBeenCalled();
    expect(container.querySelector("[data-bk-scope]")?.getAttribute("data-bk-mode")).toBe("system");
  });

  it("uses explicit modes as they are", async () => {
    const { html, errors } = await serverThenClient(<Probe />, { defaultMode: "dark" });
    expect(html).toContain(">dark</p>");
    expect(errors).not.toHaveBeenCalled();
    expect(document.documentElement.getAttribute("data-bk-mode")).toBe("dark");
  });
});
