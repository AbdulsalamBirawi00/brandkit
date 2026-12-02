import { describe, expect, it } from "vitest";

import { loadConfig } from "./config";

const KEYS = `k1=${Buffer.alloc(32, 1).toString("base64")}`;
const base = { DATABASE_URL: "postgres://u:p@localhost:5440/cp", BRANDKIT_SECRET_KEYS: KEYS };

describe("loadConfig", () => {
  it("applies defaults and parses the secret keys", () => {
    const config = loadConfig(base);
    expect(config).toMatchObject({
      DATABASE_URL: "postgres://u:p@localhost:5440/cp",
      HOST: "127.0.0.1",
      PORT: 4100,
    });
    expect(config.BRANDKIT_SECRET_KEYS.map((key) => key.id)).toEqual(["k1"]);
    expect(config.TRUSTED_PROXY_HEADER).toBeUndefined();
    expect(config.ALLOW_PRIVATE_WEBHOOKS).toBe(false);
  });

  it("reads HOST, PORT and the trusted proxy header", () => {
    expect(
      loadConfig({
        ...base,
        DATABASE_URL: "postgresql://x/y",
        HOST: "0.0.0.0",
        PORT: "8080",
        TRUSTED_PROXY_HEADER: "x-forwarded-for",
        ALLOW_PRIVATE_WEBHOOKS: "true",
      }),
    ).toMatchObject({
      HOST: "0.0.0.0",
      PORT: 8080,
      TRUSTED_PROXY_HEADER: "x-forwarded-for",
      ALLOW_PRIVATE_WEBHOOKS: true,
    });
    expect(() => loadConfig({ ...base, ALLOW_PRIVATE_WEBHOOKS: "yes" })).toThrow(
      /ALLOW_PRIVATE_WEBHOOKS/,
    );
  });

  it("lists every problem in one error", () => {
    expect(() => loadConfig({ DATABASE_URL: "mysql://x", PORT: "99999" })).toThrow(
      /DATABASE_URL: must be a postgres[\s\S]*PORT:[\s\S]*BRANDKIT_SECRET_KEYS/,
    );
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });

  it("explains bad secret keys without echoing them", () => {
    expect(() => loadConfig({ ...base, BRANDKIT_SECRET_KEYS: "k1=c2hvcnQ=" })).toThrow(
      /BRANDKIT_SECRET_KEYS: key "k1" must be 32 bytes/,
    );
    expect(() => loadConfig({ ...base, TRUSTED_PROXY_HEADER: "bad header" })).toThrow(
      /TRUSTED_PROXY_HEADER/,
    );
  });
});
