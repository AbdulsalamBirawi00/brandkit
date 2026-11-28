/**
 * Rerender counts per hook (P2-12). Each probe is created once outside the provider, so it
 * only rerenders when a context it reads changes.
 */
import { fixtureRegistry } from "@brandkit/core/fixtures";
import { act, render } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { BrandProvider } from "./BrandProvider";
import {
  useBrand,
  useBrandAssets,
  useBrandFeatures,
  useBrandNavigation,
  useBrandTheme,
  useBrandValue,
  useFeature,
} from "./hooks";
import type { UseBrandResult } from "./hooks";
import { useBrandScopeProps } from "./scope";

const HOOKS = {
  useBrand: () => useBrand(),
  useBrandTheme: () => useBrandTheme(),
  useBrandValue: () => useBrandValue("company.name"),
  useBrandAssets: () => useBrandAssets(),
  useBrandFeatures: () => useBrandFeatures(),
  useFeature: () => useFeature("payments"),
  useBrandNavigation: () => useBrandNavigation(),
  useBrandScopeProps: () => useBrandScopeProps(),
} satisfies Record<string, () => unknown>;

type HookName = keyof typeof HOOKS;

function setup() {
  const counts = Object.fromEntries(Object.keys(HOOKS).map((name) => [name, 0])) as Record<
    HookName,
    number
  >;
  const probes = (Object.keys(HOOKS) as HookName[]).map((name) => {
    function Probe() {
      HOOKS[name]();
      counts[name] += 1;
      return null;
    }
    return <Probe key={name} />;
  });
  let api: UseBrandResult | undefined;
  let rerenderParent: (() => void) | undefined;
  function Capture() {
    api = useBrand();
    return null;
  }
  const capture = <Capture />;
  function App() {
    const [tick, setTick] = useState(0);
    rerenderParent = () => setTick(tick + 1);
    return (
      <BrandProvider
        registry={fixtureRegistry}
        defaultMode="light"
        persistMode={false}
        onBrandChange={() => tick}
      >
        {probes}
        {capture}
      </BrandProvider>
    );
  }
  render(<App />);
  const reset = () => {
    for (const name of Object.keys(counts) as HookName[]) counts[name] = 0;
  };
  reset();
  return {
    counts,
    reset,
    api: () => api as UseBrandResult,
    rerenderParent: () => rerenderParent?.(),
  };
}

const MODE_READERS: HookName[] = ["useBrand", "useBrandTheme", "useBrandScopeProps"];

describe("rerender counts (P2-12)", () => {
  it("a parent rerender with new callbacks rerenders no hook", () => {
    const { counts, rerenderParent } = setup();
    act(() => rerenderParent());
    expect(Object.values(counts).every((count) => count === 0)).toBe(true);
  });

  it("a mode change rerenders only hooks that read the mode, once", () => {
    const { counts, api } = setup();
    act(() => api().setMode("dark"));
    for (const name of Object.keys(counts) as HookName[]) {
      expect([name, counts[name]]).toEqual([name, MODE_READERS.includes(name) ? 1 : 0]);
    }
  });

  it("a brand switch rerenders every hook once", () => {
    const { counts, api } = setup();
    act(() => api().setBrand("nova"));
    for (const name of Object.keys(counts) as HookName[]) {
      expect([name, counts[name]]).toEqual([name, 1]);
    }
  });

  it("setting the current brand or mode again rerenders nothing", () => {
    const { counts, api } = setup();
    act(() => api().setBrand("acme"));
    act(() => api().setMode("light"));
    expect(Object.values(counts).every((count) => count === 0)).toBe(true);
  });
});
