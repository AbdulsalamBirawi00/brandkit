import { describe, expect, it } from "vitest";

import * as client from "./client";
import * as server from "./server";

describe("entries", () => {
  it("exports the server API", () => {
    expect(Object.keys(server).sort()).toEqual([
      "BRAND_HEADER",
      "BrandModeScript",
      "BrandStyles",
      "createBrandResolver",
      "getBrandMetadata",
      "getBrandViewport",
      "hostnameMap",
      "normalizeHostname",
      "readHostname",
    ]);
  });

  it("re-exports the client components", () => {
    expect(Object.keys(client).sort()).toEqual(["BrandProvider", "BrandScope"]);
  });
});
