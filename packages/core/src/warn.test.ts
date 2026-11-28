import { afterEach, describe, expect, it, vi } from "vitest";

import { isDevelopment, warn } from "./warn";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("warn", () => {
  it("prints with a prefix outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    const spy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(isDevelopment()).toBe(true);
    warn("hello");
    expect(spy).toHaveBeenCalledWith("[BrandKit] hello");
  });

  it("is silent in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    const spy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(isDevelopment()).toBe(false);
    warn("hello");
    expect(spy).not.toHaveBeenCalled();
  });

  it("treats a missing process as production", () => {
    vi.stubGlobal("process", undefined);
    expect(isDevelopment()).toBe(false);
  });

  it("does not throw when console is missing", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubGlobal("console", undefined);
    expect(() => warn("hello")).not.toThrow();
  });
});
