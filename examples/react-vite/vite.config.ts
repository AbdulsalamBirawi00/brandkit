import { createThemeCss, getModeScript, resolveBrand } from "@brandkit/core";
import { fixtureRegistry } from "@brandkit/core/fixtures";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import type { Plugin } from "vite";

const brandIds = Object.keys(fixtureRegistry.brands);

/**
 * Writes everything the first paint needs into index.html, so a reload never flashes (A-03):
 * - every brand's CSS in `<style data-bk>`; the provider adopts it and keeps only the active brand;
 * - a script that sets `data-bk-brand`, `dir` and `lang` from `?brand=`, and `data-bk-mode` from
 *   the `bk-mode` cookie.
 */
function brandKitHead(): Plugin {
  const brands = brandIds.map((id) => resolveBrand(fixtureRegistry, id));
  const css = brands.map((brand) => createThemeCss(brand)).join("");
  // id → [dir, lang], so RTL brands are laid out right-to-left from the first paint (A-01).
  const locales = Object.fromEntries(
    brands.map((brand) => [brand.id, [brand.locale?.dir ?? "ltr", brand.locale?.lang ?? null]]),
  );
  const brandScript =
    "(function(){try{" +
    `var l=${JSON.stringify(locales)},d=document.documentElement;` +
    'var id=new URLSearchParams(location.search).get("brand");' +
    `if(!Object.prototype.hasOwnProperty.call(l,id))id=${JSON.stringify(fixtureRegistry.defaultBrand)};` +
    'd.setAttribute("data-bk-brand",id);d.setAttribute("dir",l[id][0]);' +
    'if(l[id][1])d.setAttribute("lang",l[id][1]);' +
    "}catch(e){}})();";
  return {
    name: "brandkit-head",
    transformIndexHtml() {
      return [
        { tag: "style", attrs: { "data-bk": "" }, children: css, injectTo: "head-prepend" },
        {
          tag: "script",
          children: brandScript + getModeScript({ defaultMode: "system" }),
          injectTo: "head-prepend",
        },
      ];
    },
  };
}

export default defineConfig({
  plugins: [react(), brandKitHead()],
});
