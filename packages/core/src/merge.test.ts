import { describe, expect, it } from "vitest";

import { isPlainObject, mergeBrandConfig, mergeDeep } from "./merge";
import type { BrandConfigInput } from "./types";

const parent: BrandConfigInput = {
  id: "acme",
  company: { name: "Acme", supportEmail: "help@acme.test" },
  theme: {
    defaultMode: "light",
    modes: {
      light: { colors: { primary: "#0b5fff", background: "#fff" }, radius: { md: "8px" } },
      dark: { colors: { background: "#000" } },
    },
  },
  layout: {
    header: { enabled: true, sticky: true },
    navigation: [
      { id: "home", label: "Home", href: "/" },
      { id: "pay", label: "Payments", href: "/pay" },
    ],
  },
  features: { payments: true, cards: true },
};

describe("mergeBrandConfig — inheritance rules (§8)", () => {
  it("rule 1: merges plain objects recursively", () => {
    const merged = mergeBrandConfig(parent, {
      id: "acme-premium",
      theme: { modes: { light: { colors: { primary: "#111" } } } },
    });
    expect(merged.theme?.modes?.light?.colors).toEqual({ primary: "#111", background: "#fff" });
    expect(merged.theme?.modes?.light?.radius).toEqual({ md: "8px" });
    expect(merged.theme?.modes?.dark).toEqual({ colors: { background: "#000" } });
    expect(merged.company).toEqual({ name: "Acme", supportEmail: "help@acme.test" });
  });

  it("rule 2: arrays replace the parent array", () => {
    const merged = mergeBrandConfig(parent, {
      id: "child",
      layout: { navigation: [{ id: "only", label: "Only" }] },
    });
    expect(merged.layout?.navigation).toEqual([{ id: "only", label: "Only" }]);
    expect(merged.layout?.header).toEqual({ enabled: true, sticky: true });
  });

  it("rule 3: scalars replace parent values, including explicit false, empty string and null", () => {
    const merged = mergeBrandConfig(
      { ...parent, metadata: { tier: "gold" } },
      {
        id: "child",
        company: { name: "" },
        layout: { header: { enabled: false } },
        features: { cards: false },
        metadata: { tier: null },
      },
    );
    expect(merged.id).toBe("child");
    expect(merged.company?.name).toBe("");
    expect(merged.layout?.header).toEqual({ enabled: false, sticky: true });
    expect(merged.features).toEqual({ payments: true, cards: false });
    expect(merged.metadata).toEqual({ tier: null });
  });

  it("rule 4: undefined never erases a parent value", () => {
    const merged = mergeBrandConfig(parent, {
      id: "child",
      company: { name: undefined, supportEmail: undefined },
      layout: undefined,
    });
    expect(merged.company).toEqual(parent.company);
    expect(merged.layout).toEqual(parent.layout);
  });

  it("keeps parent keys the child does not mention and adds new child keys", () => {
    const merged = mergeBrandConfig(parent, { id: "child", head: { titleTemplate: "%s · Child" } });
    expect(merged.head).toEqual({ titleTemplate: "%s · Child" });
    expect(merged.features).toEqual(parent.features);
  });
});

describe("mergeBrandConfig — isolation", () => {
  it("does not modify either input", () => {
    const parentSnapshot = structuredClone(parent);
    const child: BrandConfigInput = {
      id: "child",
      theme: { modes: { light: { colors: { primary: "#111" } } } },
    };
    const childSnapshot = structuredClone(child);
    mergeBrandConfig(parent, child);
    expect(parent).toEqual(parentSnapshot);
    expect(child).toEqual(childSnapshot);
  });

  it("shares no objects or arrays with the inputs", () => {
    const child: BrandConfigInput = {
      id: "child",
      layout: { navigation: [{ id: "a", label: "A" }] },
    };
    const merged = mergeBrandConfig(parent, child);
    expect(merged.company).not.toBe(parent.company);
    expect(merged.theme?.modes?.dark).not.toBe(parent.theme?.modes?.dark);
    expect(merged.layout?.navigation).not.toBe(child.layout?.navigation);
    expect(merged.layout?.navigation?.[0]).not.toBe(child.layout?.navigation?.[0]);
    expect(merged.features).not.toBe(parent.features);
  });
});

describe("mergeBrandConfig — prototype pollution (rule 9, G-21)", () => {
  it("ignores a __proto__ payload from untrusted JSON", () => {
    const evil = JSON.parse(
      '{"id":"evil","__proto__":{"polluted":true},"company":{"__proto__":{"polluted":true}}}',
    ) as BrandConfigInput;
    const merged = mergeBrandConfig(parent, evil);

    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(merged)).toBe(Object.prototype);
    expect(Object.hasOwn(merged, "__proto__")).toBe(false);
    expect((merged as Record<string, unknown>).polluted).toBeUndefined();
    expect((merged.company as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("ignores constructor and prototype keys at any depth", () => {
    const evil = JSON.parse(
      '{"id":"evil","constructor":{"prototype":{"polluted":true}},"theme":{"prototype":{"x":1},"modes":{"light":{"constructor":{"y":2}}}}}',
    ) as BrandConfigInput;
    const merged = mergeBrandConfig(parent, evil) as Record<string, unknown>;

    expect(Object.hasOwn(merged, "constructor")).toBe(false);
    expect(Object.hasOwn(merged.theme as object, "prototype")).toBe(false);
    const light = (merged.theme as { modes: { light: object } }).modes.light;
    expect(Object.hasOwn(light, "constructor")).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("drops unsafe keys that come from the parent side too", () => {
    const evilParent = JSON.parse('{"id":"p","__proto__":{"polluted":true},"features":{"a":true}}');
    const merged = mergeBrandConfig(evilParent as BrandConfigInput, { id: "c" });
    expect(Object.hasOwn(merged, "__proto__")).toBe(false);
    expect(merged.features).toEqual({ a: true });
  });

  it("does not treat inherited Object.prototype members as existing keys", () => {
    const merged = mergeDeep({ a: 1 }, { toString: { x: 1 } }) as Record<string, unknown>;
    expect(merged.toString).toEqual({ x: 1 });
  });
});

describe("mergeDeep — non-plain values", () => {
  it("treats class instances and arrays as values, not objects to merge", () => {
    const date = new Date(0);
    expect(mergeDeep({ a: { b: 1 } }, { a: date })).toEqual({ a: date });
    expect(mergeDeep({ a: [1, 2] }, { a: { b: 1 } })).toEqual({ a: { b: 1 } });
    expect(mergeDeep({ a: { b: 1 } }, { a: [3] })).toEqual({ a: [3] });
  });

  it("returns a copy of the base when the override is undefined", () => {
    const base = { a: { b: 1 } };
    const merged = mergeDeep(base, undefined);
    expect(merged).toEqual(base);
    expect(merged).not.toBe(base);
  });

  it("returns scalars as they are", () => {
    expect(mergeDeep("a", "b")).toBe("b");
    expect(mergeDeep({ a: 1 }, 5)).toBe(5);
  });
});

describe("isPlainObject", () => {
  it("accepts object literals and null-prototype objects only", () => {
    expect(isPlainObject({})).toBe(true);
    expect(isPlainObject(Object.create(null))).toBe(true);
    expect(isPlainObject([])).toBe(false);
    expect(isPlainObject(null)).toBe(false);
    expect(isPlainObject("x")).toBe(false);
    expect(isPlainObject(new Date())).toBe(false);
    expect(
      isPlainObject(
        new (class Point {
          x = 1;
        })(),
      ),
    ).toBe(false);
  });
});
