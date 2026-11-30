import { createThemeCss, getModeScript, resolveBrand } from "@brandkit/core";
import { fixtureRegistry } from "@brandkit/core/fixtures";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import type { Plugin } from "vite";

const brandIds = Object.keys(fixtureRegistry.brands);

/**
 * Writes everything the first paint needs into index.html, so a reload never flashes (A-03):
 * - every brand's CSS in `<style data-bk>`; the provider adopts it and keeps only the active brand;
 * - a script that sets `data-bk-brand`, `dir`, `lang` and the brand's default `data-bk-mode`
 *   from `?brand=`, then `getModeScript()`, which applies a saved `bk-mode` choice.
 */
function brandKitHead(): Plugin {
  const brands = brandIds.map((id) => resolveBrand(fixtureRegistry, id));
  const css = brands.map((brand) => createThemeCss(brand)).join("");
  // id → [dir, lang, default mode], so the first paint already has the brand's direction (A-01)
  // and, until the user picks a mode, the brand's own default mode.
  const locales = Object.fromEntries(
    brands.map((brand) => [
      brand.id,
      [brand.locale?.dir ?? "ltr", brand.locale?.lang ?? null, brand.theme.defaultMode ?? "system"],
    ]),
  );
  const brandScript =
    "(function(){try{" +
    `var l=${JSON.stringify(locales)},d=document.documentElement;` +
    'var id=new URLSearchParams(location.search).get("brand");' +
    `if(!Object.prototype.hasOwnProperty.call(l,id))id=${JSON.stringify(fixtureRegistry.defaultBrand)};` +
    'd.setAttribute("data-bk-brand",id);d.setAttribute("dir",l[id][0]);' +
    'if(l[id][1])d.setAttribute("lang",l[id][1]);' +
    'var m=l[id][2];if(m==="system")m=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";' +
    'd.setAttribute("data-bk-mode",m);' +
    "}catch(e){}})();";
  return {
    name: "brandkit-head",
    transformIndexHtml() {
      return [
        { tag: "style", attrs: { "data-bk": "" }, children: css, injectTo: "head-prepend" },
        {
          tag: "script",
          // Without defaultMode, the mode script only overrides the brand default when the
          // user has saved a choice in the bk-mode cookie.
          children: brandScript + getModeScript(),
          injectTo: "head-prepend",
        },
      ];
    },
  };
}

export default defineConfig({
  plugins: [react(), brandKitHead()],
});
