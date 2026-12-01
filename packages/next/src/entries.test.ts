import { describe, expect, it } from "vitest";

import * as client from "./client";
import * as server from "./server";

describe("entries", () => {
  it("exports the server API", () => {
    expect(Object.keys(server).sort()).toEqual([
      "BRAND_HEADER",
      "BrandModeScript",
      "BrandStyles",
      "COLOR_SCHEME_HINT",
      "MODE_COOKIE",
      "createBrandProxy",
      "createBrandResolver",
      "getBrandHtmlProps",
      "getBrandMetadata",
      "getBrandViewport",
      "getInitialMode",
      "hostnameMap",
      "normalizeHostname",
      "readHostname",
    ]);
  });

  it("re-exports the client components", () => {
    expect(Object.keys(client).sort()).toEqual(["BrandProvider", "BrandScope"]);
  });
});
