import { describe, expect, it } from "vitest";

import { createPlatformClient, normalizeHost, type PlatformClientOptions } from "./client";
import { PlatformError } from "./errors";
import type { Resolution, RuntimeConnection } from "./types";

const resolution = (
  id: string,
  status: Resolution["customer"]["status"] = "active",
): Resolution => ({
  customer: { id, name: id, status, hosting: "shared" },
  brand: { id, company: { name: id } } as unknown as Resolution["brand"],
  modules: ["kitchen"],
  plan: { id: "pln_1", limits: { branches: 3 } },
});
const connection = (version: number): RuntimeConnection => ({
  engine: "postgres",
  connectionString: `postgres://bk_acme_app:secret-${version}@db/bk_acme`,
  connectionVersion: version,
});

type Answer = Response | Error | (() => Response | Error);
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
const problem = (status: number, code: string, headers: Record<string, string> = {}) =>
  json(status, { code, detail: `failed with ${code}` }, headers);

/** A client whose fetch answers from a queue and records every request. */
function setup(options: Partial<PlatformClientOptions> = {}) {
  let clock = 1_000_000;
  const answers: Answer[] = [];
  const requests: {
    url: string;
    method: string;
    headers: Record<string, string>;
    body: string | null;
  }[] = [];
  const client = createPlatformClient({
    url: "https://cp.example.com/",
    token: "bkst_tok_x_y",
    now: () => clock,
    fetch: (input, init) => {
      const headers = Object.fromEntries(
        Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [
          k.toLowerCase(),
          v,
        ]),
      );
      requests.push({
        url: String(input),
        method: init?.method ?? "GET",
        headers,
        body: typeof init?.body === "string" ? init.body : null,
      });
      const next = answers.shift();
      const answer = typeof next === "function" ? next() : next;
      if (answer === undefined) return Promise.reject(new Error("no answer queued"));
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
    },
    ...options,
  });
  return {
    client,
    answers,
    requests,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

describe("normalizeHost", () => {
  it("lowercases and drops the port and trailing dot", () => {
    expect(normalizeHost(" Pos.Acme.COM.:8443 ")).toBe("pos.acme.com");
  });
});

describe("resolveHost", () => {
  it("asks once, then serves the answer for 30 s", async () => {
    const { client, answers, requests, advance } = setup();
    answers.push(json(200, resolution("acme"), { etag: '"e1"' }));
    expect(await client.resolveHost("POS.acme.com:443")).toEqual(resolution("acme"));
    advance(29_999);
    expect(await client.resolveHost("pos.acme.com")).toEqual(resolution("acme"));
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      url: "https://cp.example.com/v1/runtime/resolve?host=pos.acme.com",
      headers: { authorization: "Bearer bkst_tok_x_y", accept: "application/json" },
    });
  });

  it("revalidates with If-None-Match and keeps the answer on 304", async () => {
    const { client, answers, requests, advance } = setup();
    answers.push(
      json(200, resolution("acme"), { etag: '"e1"' }),
      new Response(null, { status: 304 }),
    );
    await client.resolveHost("pos.acme.com");
    advance(30_000);
    expect(await client.resolveHost("pos.acme.com")).toEqual(resolution("acme"));
    expect(requests[1]?.headers["if-none-match"]).toBe('"e1"');
    // Fresh again after the 304.
    advance(10_000);
    await client.resolveHost("pos.acme.com");
    expect(requests).toHaveLength(2);
  });

  it("caches unknown hosts as null and answers empty hosts without a request", async () => {
    const { client, answers, requests } = setup();
    answers.push(problem(404, "BK_P_CUSTOMER_NOT_FOUND"));
    expect(await client.resolveHost("nobody.example.com")).toBeNull();
    expect(await client.resolveHost("nobody.example.com")).toBeNull();
    expect(await client.resolveHost("  ")).toBeNull();
    expect(requests).toHaveLength(1);
  });

  it("serves the last answer for 10 minutes while the control plane fails", async () => {
    const { client, answers, advance } = setup();
    answers.push(json(200, resolution("acme"), { etag: '"e1"' }));
    await client.resolveHost("pos.acme.com");
    advance(30_000);
    answers.push(problem(500, "BK_P_INTERNAL"));
    expect(await client.resolveHost("pos.acme.com")).toEqual(resolution("acme"));
    advance(60_000);
    answers.push(new TypeError("fetch failed"));
    expect(await client.resolveHost("pos.acme.com")).toEqual(resolution("acme"));
    advance(10 * 60_000);
    answers.push(problem(503, "BK_P_INTERNAL", { "retry-after": "7" }));
    const error = await client.resolveHost("pos.acme.com").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(PlatformError);
    expect(error).toMatchObject({ status: 503, code: "BK_P_INTERNAL", retryAfter: 7 });
    expect((error as Error).message).toBe(
      "/v1/runtime/resolve answered 503: failed with BK_P_INTERNAL",
    );
  });

  it("reports an unreachable control plane without a cached answer", async () => {
    const { client, answers } = setup();
    answers.push(new TypeError("fetch failed"));
    await expect(client.resolveHost("pos.acme.com")).rejects.toMatchObject({
      name: "PlatformError",
      status: 0,
      code: undefined,
      message: "The control plane could not be reached (/v1/runtime/resolve).",
    });
  });

  it("never hides 401 or 403 behind the cache", async () => {
    const { client, answers, advance } = setup();
    answers.push(json(200, resolution("acme")));
    await client.resolveHost("pos.acme.com");
    advance(30_000);
    answers.push(problem(401, "BK_P_UNAUTHENTICATED"));
    await expect(client.resolveHost("pos.acme.com")).rejects.toMatchObject({
      status: 401,
      code: "BK_P_UNAUTHENTICATED",
    });
  });

  it("shares one request between concurrent calls", async () => {
    const { client, answers, requests } = setup();
    answers.push(json(200, resolution("acme")));
    const [a, b] = await Promise.all([
      client.resolveHost("pos.acme.com"),
      client.resolveHost("POS.acme.com"),
    ]);
    expect(a).toEqual(b);
    expect(requests).toHaveLength(1);
  });

  it("fills the by-ID entry, so getCustomer costs no request", async () => {
    const { client, answers, requests } = setup();
    answers.push(json(200, resolution("acme")));
    await client.resolveHost("pos.acme.com");
    expect(await client.getCustomer("acme")).toEqual(resolution("acme"));
    expect(requests).toHaveLength(1);
  });

  it("keeps at most maxEntries answers", async () => {
    const { client, answers, requests } = setup({ maxEntries: 2 });
    answers.push(problem(404, "BK_P_CUSTOMER_NOT_FOUND"), problem(404, "BK_P_CUSTOMER_NOT_FOUND"));
    answers.push(problem(404, "BK_P_CUSTOMER_NOT_FOUND"), problem(404, "BK_P_CUSTOMER_NOT_FOUND"));
    await client.resolveHost("a.example.com");
    await client.resolveHost("b.example.com");
    await client.resolveHost("c.example.com");
    await client.resolveHost("a.example.com"); // evicted: asked again
    expect(requests).toHaveLength(4);
  });

  it("handles errors that are not problem documents", async () => {
    const { client, answers } = setup();
    answers.push(new Response("<html>bad gateway</html>", { status: 502 }));
    await expect(client.resolveHost("pos.acme.com")).rejects.toMatchObject({
      status: 502,
      code: undefined,
      retryAfter: undefined,
      message: "/v1/runtime/resolve answered 502",
    });
  });
});

describe("getCustomer", () => {
  it("encodes the ID and returns null when out of reach", async () => {
    const { client, answers, requests } = setup();
    answers.push(problem(404, "BK_P_CUSTOMER_NOT_FOUND"));
    expect(await client.getCustomer("a/b")).toBeNull();
    expect(requests[0]?.url).toBe("https://cp.example.com/v1/runtime/customers/a%2Fb");
  });
});

describe("getConnection", () => {
  it("reuses the connection for 5 minutes, then asks again", async () => {
    const { client, answers, requests, advance } = setup();
    answers.push(json(200, connection(1)), json(200, connection(2)));
    expect(await client.getConnection("acme")).toEqual(connection(1));
    advance(5 * 60_000 - 1);
    expect(await client.getConnection("acme")).toEqual(connection(1));
    advance(1);
    expect(await client.getConnection("acme")).toEqual(connection(2));
    expect(requests.map((request) => request.url)).toEqual([
      "https://cp.example.com/v1/runtime/customers/acme/connection",
      "https://cp.example.com/v1/runtime/customers/acme/connection",
    ]);
  });

  it("keeps the last connection while the control plane is down or busy", async () => {
    const { client, answers, advance } = setup();
    answers.push(json(200, connection(1)));
    await client.getConnection("acme");
    advance(5 * 60_000);
    answers.push(problem(429, "BK_P_RATE_LIMITED", { "retry-after": "2" }));
    expect(await client.getConnection("acme")).toEqual(connection(1));
    answers.push(new TypeError("fetch failed"));
    expect(await client.getConnection("acme")).toEqual(connection(1));
    advance(10 * 60_000);
    answers.push(new TypeError("fetch failed"));
    await expect(client.getConnection("acme")).rejects.toMatchObject({ status: 0 });
  });

  it("drops the connection when the customer is no longer active", async () => {
    const { client, answers, advance } = setup();
    answers.push(json(200, connection(1)));
    await client.getConnection("acme");
    advance(5 * 60_000);
    answers.push(problem(409, "BK_P_CUSTOMER_NOT_ACTIVE"));
    const error = await client.getConnection("acme").catch((caught: unknown) => caught);
    expect(error).toMatchObject({ status: 409, code: "BK_P_CUSTOMER_NOT_ACTIVE" });
    // The message never carries the secret.
    expect(String((error as Error).message)).not.toContain("secret");
    answers.push(new TypeError("fetch failed"));
    await expect(client.getConnection("acme")).rejects.toMatchObject({ status: 0 });
  });
});

describe("heartbeat", () => {
  it("posts the release and health", async () => {
    const { client, answers, requests } = setup();
    answers.push(new Response(null, { status: 204 }));
    await client.heartbeat({ release: "1.4.0", health: "ok" });
    expect(requests[0]).toMatchObject({
      url: "https://cp.example.com/v1/runtime/heartbeat",
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"release":"1.4.0","health":"ok"}',
    });
    answers.push(problem(422, "BK_P_VALIDATION"));
    await expect(client.heartbeat({ release: "", health: "ok" })).rejects.toMatchObject({
      status: 422,
      code: "BK_P_VALIDATION",
    });
  });
});

describe("invalidate", () => {
  it("forgets one customer's answers, or all", async () => {
    const { client, answers, requests } = setup();
    answers.push(json(200, resolution("acme")), json(200, connection(1)));
    answers.push(json(200, resolution("other")));
    await client.resolveHost("pos.acme.com");
    await client.getConnection("acme");
    await client.getCustomer("other");
    client.invalidate("acme");
    answers.push(json(200, resolution("acme")), json(200, connection(1)));
    await client.resolveHost("pos.acme.com");
    await client.getConnection("acme");
    await client.getCustomer("other"); // still cached
    expect(requests).toHaveLength(5);
    client.invalidate();
    answers.push(json(200, resolution("other")));
    await client.getCustomer("other");
    expect(requests).toHaveLength(6);
  });
});
