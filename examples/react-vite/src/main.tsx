import { BrandProvider } from "@brandkit/react";
import "@brandkit/ui/styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App";
import { getBrandFromUrl, registry, setBrandInUrl } from "./registry";
import "./styles.css";

const root = document.getElementById("root");
if (root === null) throw new Error("Missing #root element.");

createRoot(root).render(
  <StrictMode>
    <BrandProvider
      registry={registry}
      defaultBrandId={getBrandFromUrl()}
      onBrandChange={setBrandInUrl}
    >
      <App />
    </BrandProvider>
  </StrictMode>,
);
