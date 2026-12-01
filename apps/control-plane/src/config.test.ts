import { describe, expect, it } from "vitest";

import { loadConfig } from "./config";

describe("loadConfig", () => {
  it("applies defaults", () => {
    expect(loadConfig({ DATABASE_URL: "postgres://u:p@localhost:5440/cp" })).toEqual({
      DATABASE_URL: "postgres://u:p@localhost:5440/cp",
      HOST: "127.0.0.1",
      PORT: 4100,
    });
  });

  it("reads HOST and PORT", () => {
    expect(
      loadConfig({ DATABASE_URL: "postgresql://x/y", HOST: "0.0.0.0", PORT: "8080" }),
    ).toMatchObject({ HOST: "0.0.0.0", PORT: 8080 });
  });

  it("lists every problem in one error", () => {
    expect(() => loadConfig({ DATABASE_URL: "mysql://x", PORT: "99999" })).toThrow(
      /DATABASE_URL: must be a postgres[\s\S]*PORT:/,
    );
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });
});
