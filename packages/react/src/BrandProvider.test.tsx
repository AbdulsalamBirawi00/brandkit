import { BrandKitErrorCode, resolveBrand, toClientBrand } from "@brandkit/core";
import { fixtureRegistry } from "@brandkit/core/fixtures";
import { act, render, renderHook, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BrandProvider } from "./BrandProvider";
import type { BrandProviderProps } from "./BrandProvider";
import { useBrand } from "./hooks";

/** Fake `matchMedia` whose dark preference can be flipped from the test. */
function stubSystemMode(initial: "light" | "dark") {
  let dark = initial === "dark";
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query,
    get matches() {
      return dark;
    },
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }));
  return {
    listeners,
    set(mode: "light" | "dark") {
      dark = mode === "dark";
      act(() => {
        for (const listener of listeners) listener();
      });
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function setup(props: Omit<BrandProviderProps, "children"> = { registry: fixtureRegistry }) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <BrandProvider {...props}>{children}</BrandProvider>
  );
  return renderHook(() => useBrand(), { wrapper });
}

describe("BrandProvider: brand", () => {
  it("starts with the registry's default brand", () => {
    const { result } = setup();
    expect(result.current.brandId).toBe("acme");
    expect(result.current.brand).toBe(resolveBrand(fixtureRegistry, "acme"));
  });

  it("starts with defaultBrandId when given", () => {
    const { result } = setup({ registry: fixtureRegistry, defaultBrandId: "nova" });
    expect(result.current.brandId).toBe("nova");
  });

  it("uses initialBrand without a registry", () => {
    const initialBrand = toClientBrand(resolveBrand(fixtureRegistry, "orbit"));
    const { result } = setup({ initialBrand });
    expect(result.current.brand).toBe(initialBrand);
    expect(result.current.brand.metadata).toBeUndefined();
  });

  it("prefers initialBrand over the registry for the same ID", () => {
    const initialBrand = toClientBrand(resolveBrand(fixtureRegistry, "acme"));
    const { result } = setup({ registry: fixtureRegistry, initialBrand });
    expect(result.current.brand).toBe(initialBrand);
    act(() => result.current.setBrand("nova"));
    expect(result.current.brand).toBe(resolveBrand(fixtureRegistry, "nova"));
  });

  it("throws without a registry, initialBrand or brandId", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => setup({})).toThrow(
      expect.objectContaining({ code: BrandKitErrorCode.InvalidValue }),
    );
  });

  it("throws when a controlled brandId has no source", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => setup({ brandId: "acme" })).toThrow(
      expect.objectContaining({ code: BrandKitErrorCode.BrandNotFound }),
    );
  });

  it("switches brands when uncontrolled and reports the change", () => {
    const onBrandChange = vi.fn();
    const { result } = setup({ registry: fixtureRegistry, onBrandChange });
    act(() => result.current.setBrand("orbit"));
    expect(result.current.brandId).toBe("orbit");
    expect(onBrandChange).toHaveBeenCalledWith("orbit");
  });

  it("does nothing when switching to the current brand", () => {
    const onBrandChange = vi.fn();
    const { result } = setup({ registry: fixtureRegistry, onBrandChange });
    const before = result.current;
    act(() => result.current.setBrand("acme"));
    expect(onBrandChange).not.toHaveBeenCalled();
    expect(result.current).toBe(before);
  });

  it("only reports the change when controlled", () => {
    const onBrandChange = vi.fn();
    const { result, rerender } = setup({
      registry: fixtureRegistry,
      brandId: "acme",
      onBrandChange,
    });
    act(() => result.current.setBrand("nova"));
    expect(onBrandChange).toHaveBeenCalledWith("nova");
    expect(result.current.brandId).toBe("acme");
    rerender();
    expect(result.current.brandId).toBe("acme");
  });

  it("follows a controlled brandId", () => {
    function App({ id }: { id: string }) {
      return (
        <BrandProvider registry={fixtureRegistry} brandId={id}>
          <Name />
        </BrandProvider>
      );
    }
    function Name() {
      return <p>{useBrand().brand.company.name}</p>;
    }
    const { rerender } = render(<App id="acme" />);
    expect(screen.getByText(resolveBrand(fixtureRegistry, "acme").company.name)).toBeTruthy();
    rerender(<App id="nova" />);
    expect(screen.getByText(resolveBrand(fixtureRegistry, "nova").company.name)).toBeTruthy();
  });

  it("throws on an unknown brand ID in development", () => {
    const { result } = setup();
    expect(() => result.current.setBrand("missing")).toThrow(
      expect.objectContaining({ code: BrandKitErrorCode.BrandNotFound }),
    );
  });

  it("logs and ignores an unknown brand ID in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { result } = setup();
    act(() => result.current.setBrand("missing"));
    expect(result.current.brandId).toBe("acme");
    expect(error).toHaveBeenCalledWith(expect.stringContaining('"missing"'));
  });

  it("rejects switching away from initialBrand without a registry", () => {
    const initialBrand = resolveBrand(fixtureRegistry, "acme");
    const { result } = setup({ initialBrand });
    expect(() => result.current.setBrand("nova")).toThrow(
      expect.objectContaining({ code: BrandKitErrorCode.BrandNotFound }),
    );
  });

  it("keeps the context value when the parent rerenders with new callbacks", () => {
    function App({ tick }: { tick: number }) {
      return (
        <BrandProvider
          registry={fixtureRegistry}
          onBrandChange={() => tick}
          onModeChange={() => tick}
        >
          <Probe />
        </BrandProvider>
      );
    }
    const seen: unknown[] = [];
    function Probe() {
      seen.push(useBrand());
      return null;
    }
    const { rerender } = render(<App tick={1} />);
    rerender(<App tick={2} />);
    expect(seen).toHaveLength(2);
    expect(seen[1]).toBe(seen[0]);
  });
});

describe("BrandProvider: mode", () => {
  it("defaults to system and follows the operating system", () => {
    const system = stubSystemMode("light");
    const { result } = setup({ registry: fixtureRegistry, defaultBrandId: "nova" });
    expect(result.current.mode).toBe("system");
    expect(result.current.resolvedMode).toBe("light");
    system.set("dark");
    expect(result.current.resolvedMode).toBe("dark");
    expect(document.documentElement.getAttribute("data-bk-mode")).toBe("dark");
  });

  it("stops listening when the preference is not system", () => {
    const system = stubSystemMode("dark");
    const { result } = setup({ registry: fixtureRegistry, defaultBrandId: "nova" });
    expect(system.listeners.size).toBe(1);
    act(() => result.current.setMode("light"));
    expect(system.listeners.size).toBe(0);
    expect(result.current.resolvedMode).toBe("light");
  });

  it("falls back to light without matchMedia", () => {
    vi.stubGlobal("matchMedia", undefined);
    const { result } = setup();
    expect(result.current.resolvedMode).toBe("light");
  });

  it("uses defaultMode and reports changes when uncontrolled", () => {
    const onModeChange = vi.fn();
    const { result } = setup({ registry: fixtureRegistry, defaultMode: "dark", onModeChange });
    expect(result.current.resolvedMode).toBe("dark");
    act(() => result.current.setMode("light"));
    expect(result.current.mode).toBe("light");
    expect(onModeChange).toHaveBeenCalledWith("light");
  });

  it("only reports the change when controlled", () => {
    const onModeChange = vi.fn();
    const { result } = setup({ registry: fixtureRegistry, mode: "dark", onModeChange });
    act(() => result.current.setMode("light"));
    expect(onModeChange).toHaveBeenCalledWith("light");
    expect(result.current.mode).toBe("dark");
  });

  it("rejects an unknown mode", () => {
    const { result } = setup({ registry: fixtureRegistry, defaultBrandId: "nova" });
    expect(() => result.current.setMode("sepia" as "light")).toThrow(
      expect.objectContaining({ code: BrandKitErrorCode.InvalidValue }),
    );
    vi.stubEnv("NODE_ENV", "production");
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    act(() => result.current.setMode("sepia" as "light"));
    expect(result.current.mode).toBe("system");
    expect(error).toHaveBeenCalledOnce();
  });

  it("saves the preference in the bk-mode cookie and reads it back (A-03)", () => {
    const first = setup();
    act(() => first.result.current.setMode("dark"));
    expect(document.cookie).toBe("bk-mode=dark");
    first.unmount();
    const second = setup({ registry: fixtureRegistry, defaultMode: "light" });
    expect(second.result.current.mode).toBe("dark");
  });

  it("ignores an invalid or undecodable cookie", () => {
    document.cookie = "other=1; path=/";
    document.cookie = "bk-mode=sepia; path=/";
    expect(setup({ registry: fixtureRegistry, defaultMode: "light" }).result.current.mode).toBe(
      "light",
    );
    document.cookie = "bk-mode=%E0%A4%A; path=/";
    expect(setup({ registry: fixtureRegistry, defaultMode: "light" }).result.current.mode).toBe(
      "light",
    );
    document.cookie = "other=; path=/; max-age=0";
  });

  it("neither reads nor writes the cookie with persistMode={false}", () => {
    document.cookie = "bk-mode=dark; path=/";
    const { result } = setup({
      registry: fixtureRegistry,
      defaultBrandId: "nova",
      persistMode: false,
    });
    expect(result.current.mode).toBe("system");
    act(() => result.current.setMode("light"));
    expect(document.cookie).toBe("bk-mode=dark");
  });

  it("does not write the cookie while mode is controlled", () => {
    const { result } = setup({ registry: fixtureRegistry, mode: "light" });
    act(() => result.current.setMode("dark"));
    expect(document.cookie).toBe("");
  });

  it("follows the brand's default mode until the user picks one", () => {
    const { result } = setup({ registry: fixtureRegistry, defaultBrandId: "acme-premium" });
    expect(result.current.mode).toBe("dark");
    act(() => result.current.setBrand("acme"));
    expect(result.current.mode).toBe("light");
    act(() => result.current.setMode("dark"));
    act(() => result.current.setBrand("nova"));
    expect(result.current.mode).toBe("dark");
  });

  it("prefers the defaultMode prop over the brand default, and the cookie over both", () => {
    expect(setup({ registry: fixtureRegistry, defaultMode: "dark" }).result.current.mode).toBe(
      "dark",
    );
    document.cookie = "bk-mode=system; path=/";
    expect(
      setup({ registry: fixtureRegistry, defaultBrandId: "acme-premium", defaultMode: "light" })
        .result.current.mode,
    ).toBe("system");
  });

  it("reports whether the brand has a dark theme", () => {
    expect(setup().result.current.supportsDarkMode).toBe(true);
    const nova = setup({ registry: fixtureRegistry, defaultBrandId: "nova" });
    expect(nova.result.current.supportsDarkMode).toBe(false);
  });

  it("hydrates with the mode the no-flash script wrote (G-03)", async () => {
    stubSystemMode("dark");
    document.documentElement.setAttribute("data-bk-mode", "dark");
    const container = document.createElement("div");
    container.innerHTML = "<p>dark</p>";
    document.body.appendChild(container);
    const firstRender: string[] = [];
    function Probe() {
      const { resolvedMode } = useBrand();
      firstRender.push(resolvedMode);
      return <p>{resolvedMode}</p>;
    }
    const error = vi.spyOn(console, "error");
    await act(async () => {
      hydrateRoot(
        container,
        <BrandProvider registry={fixtureRegistry} defaultBrandId="nova">
          <Probe />
        </BrandProvider>,
      );
    });
    expect(firstRender[0]).toBe("dark");
    expect(container.textContent).toBe("dark");
    expect(error).not.toHaveBeenCalled();
    container.remove();
  });
});
