import { describe, expect, it } from "vitest";

import * as core from "./index";
import * as validate from "./validate";

describe("package entries", () => {
  it("exposes the schema version from the root entry", () => {
    expect(core.BRAND_SCHEMA_VERSION).toBe(1);
  });

  it("re-exports the schema version from the validate entry", () => {
    expect(validate.BRAND_SCHEMA_VERSION).toBe(core.BRAND_SCHEMA_VERSION);
  });
});
