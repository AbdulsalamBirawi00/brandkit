import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { createThemeCss, getModeScript, MODE_COOKIE } from "./css";
import { BrandKitError } from "./errors";
import { fixtureRegistry } from "./fixtures";
import { resolveBrand } from "./resolve";
import type { BrandTheme } from "./types";

const docExampleTheme: BrandTheme = {
  modes: {
    light: {
      colors: { primary: "#0b5fff", background: "#ffffff" },
      font: { family: "Inter, sans-serif" },
      radius: { md: "8px" },
    },
    dark: {
      colors: { background: "#0b0d12" },
    },
  },
};

describe("createThemeCss (P1-20, P1-21)", () => {
  it("reproduces the worked example in docs/tokens.md byte for byte", () => {
    const doc = readFileSync(new URL("../../../docs/tokens.md", import.meta.url), "utf8");
    const example = /Output for brand `acme`[^\n]*\n\n```css\n([\s\S]*?)```/.exec(doc)?.[1];
    expect(example).toBeDefined();
    expect(createThemeCss({ id: "acme", theme: docExampleTheme })).toBe(example);
  });

  it("uses container selectors for container scope", () => {
    const css = createThemeCss({ id: "acme", theme: docExampleTheme }, { scope: "container" });
    expect(css).toContain('[data-bk-scope][data-bk-brand="acme"] {\n  color-scheme: light;');
    expect(css).toContain(
      '[data-bk-scope][data-bk-brand="acme"][data-bk-mode="dark"] {\n  color-scheme: dark;',
    );
    expect(css).not.toContain(":root");
  });

  it("adds a prefers-color-scheme rule for container scopes under the system preference (D-76)", () => {
    const css = createThemeCss({ id: "acme", theme: docExampleTheme }, { scope: "container" });
    const dark = /\[data-bk-mode="dark"\] \{\n([\s\S]*?)\}/.exec(css)?.[1] ?? "";
    const system =
      /@media \(prefers-color-scheme: dark\) \{\n {2}\[data-bk-scope\]\[data-bk-brand="acme"\]\[data-bk-mode="system"\] \{\n([\s\S]*?) {2}\}\n\}\n$/.exec(
        css,
      )?.[1];
    expect(system).toBeDefined();
    // Same declarations as the dark rule, indented one level deeper.
    expect(system?.replace(/^ {2}/gm, "")).toBe(dark);

    const nova = resolveBrand(fixtureRegistry, "nova");
    expect(createThemeCss(nova, { scope: "container" })).not.toContain("@media");
    expect(createThemeCss({ id: "acme", theme: docExampleTheme })).not.toContain("@media");
  });

  it("writes a single block for a single mode", () => {
    const dark = createThemeCss({ id: "acme", theme: docExampleTheme }, { modes: "dark" });
    expect(dark.startsWith(':root[data-bk-brand="acme"] {\n  color-scheme: dark;')).toBe(true);
    expect(dark).toContain("--bk-color-background: #0b0d12;");
    expect(dark).not.toContain("data-bk-mode");
    expect(dark.match(/\{/g)).toHaveLength(1);
  });

  it("omits the dark rule for a brand without a dark theme (G-02)", () => {
    const nova = resolveBrand(fixtureRegistry, "nova");
    const css = createThemeCss(nova);
    expect(css).not.toContain("data-bk-mode");
    expect(css).toContain("color-scheme: light;");
  });

  it("is byte-identical across calls and stable for every fixture", () => {
    for (const id of Object.keys(fixtureRegistry.brands)) {
      const brand = resolveBrand(fixtureRegistry, id);
      expect(createThemeCss(brand)).toBe(createThemeCss(brand));
      expect(createThemeCss(brand)).toMatchSnapshot(id);
    }
  });

  it("refuses a brand id that could break the selector", () => {
    expect(() => createThemeCss({ id: 'acme"]{}*{color:red', theme: docExampleTheme })).toThrow(
      BrandKitError,
    );
  });

  it("refuses unsafe token values (G-06)", () => {
    const theme: BrandTheme = {
      modes: { light: { colors: { primary: "#fff;}body{display:none" } } },
    };
    expect(() => createThemeCss({ id: "evil", theme })).toThrow(/unsafe in CSS/);
  });
});

/** Runs the mode script against a fake document and returns the attribute it set. */
function runModeScript(
  script: string,
  cookie: string,
  prefersDark = false,
  initial?: string,
): string | undefined {
  const attributes: Record<string, string> =
    initial === undefined ? {} : { "data-bk-mode": initial };
  const document = {
    cookie,
    documentElement: {
      setAttribute: (name: string, value: string) => {
        attributes[name] = value;
      },
    },
  };
  const window = {
    matchMedia: (query: string) => ({ matches: prefersDark && query.includes("dark") }),
  };
  new Function("document", "window", script)(document, window);
  return attributes["data-bk-mode"];
}

describe("getModeScript (A-03)", () => {
  it("uses the cookie's light or dark preference", () => {
    const script = getModeScript();
    expect(runModeScript(script, "bk-mode=dark")).toBe("dark");
    expect(runModeScript(script, "a=1; bk-mode=light; b=2", true)).toBe("light");
  });

  it("follows prefers-color-scheme for system", () => {
    const script = getModeScript();
    expect(runModeScript(script, "bk-mode=system", true)).toBe("dark");
    expect(runModeScript(script, "bk-mode=system", false)).toBe("light");
  });

  it("keeps the server-rendered attribute without a cookie or default", () => {
    expect(runModeScript(getModeScript(), "", true, "light")).toBe("light");
    expect(runModeScript(getModeScript(), "bk-mode=purple", true, "light")).toBe("light");
  });

  it("uses defaultMode when the cookie is missing or invalid", () => {
    expect(runModeScript(getModeScript({ defaultMode: "dark" }), "")).toBe("dark");
    expect(runModeScript(getModeScript({ defaultMode: "system" }), "bk-mode=nope", true)).toBe(
      "dark",
    );
  });

  it("supports a custom cookie name and does not match cookies that only end with it", () => {
    const script = getModeScript({ cookieName: "theme_pref" });
    expect(runModeScript(script, "theme_pref=dark")).toBe("dark");
    expect(runModeScript(script, "xtheme_pref=dark", false, "light")).toBe("light");
  });

  it("never throws in the browser", () => {
    expect(() =>
      new Function("document", "window", getModeScript())(undefined, undefined),
    ).not.toThrow();
  });

  it("rejects unsafe options", () => {
    expect(() => getModeScript({ cookieName: "a=1;alert(1)//" })).toThrow(BrandKitError);
    expect(() => getModeScript({ cookieName: "" })).toThrow(BrandKitError);
    expect(() => getModeScript({ defaultMode: "sepia" as never })).toThrow(BrandKitError);
  });

  it("contains no closing script tag and uses the default cookie name", () => {
    const script = getModeScript();
    expect(script).not.toMatch(/<\/script/i);
    expect(script).toContain(MODE_COOKIE);
  });
});
