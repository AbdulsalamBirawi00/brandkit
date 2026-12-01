# Deploying multi-tenant BrandKit apps

`@brandkit/next` picks a brand from the request's hostname. This guide covers getting the right
hostname to your app in development and production, and the settings that keep one tenant from
ever seeing another's brand.

## How the hostname is read

```ts
createBrandResolver({ registry, resolveTenant: hostnameMap(…), trustProxy: false });
```

- By default only the `Host` header is read. Every HTTP/1.1 client must send it, and the platforms
  below set it to the domain the visitor typed.
- `trustProxy: true` reads the first entry of `X-Forwarded-Host` instead. Turn it on **only** when a
  proxy you control always overwrites that header. Otherwise a client can send its own
  `X-Forwarded-Host` and choose a tenant.
- Hostnames are normalized (lowercase, no port, no trailing dot, IDN → punycode). Values with
  `@`, `/`, `\`, `?`, `#`, `%`, commas or spaces are rejected and count as an unknown tenant.
- Unknown hosts follow `onUnknownTenant`: `"notFound"` (default, a 404), `"default"` (the
  registry's default brand) or `"throw"`.

## Development: `*.localhost`

Browsers resolve every `*.localhost` name to your machine, so tenants need no `/etc/hosts` entries:

```ts
hostnameMap({ localhost: "acme", acme: "acme", nova: "nova" }, { subdomainOf: "localhost" });
```

Open `http://acme.localhost:3000`, `http://nova.localhost:3000`, … Next.js 15+ warns about dev
requests from other origins; allow them in `next.config.ts`:

```ts
const config: NextConfig = { allowedDevOrigins: ["*.localhost"] };
```

Command-line tools such as `curl` may not resolve `*.localhost`; send the header instead:
`curl -H "Host: nova.localhost" http://127.0.0.1:3000/`.

## Production hostnames

Two patterns, which can be mixed in one map:

```ts
hostnameMap(
  {
    acme: "acme", // acme.example.com
    nova: "nova", // nova.example.com
    "pay.novabank.com": "nova", // a tenant's custom domain
  },
  { subdomainOf: "example.com" },
);
```

- **Subdomains:** a host exactly one label below `subdomainOf` is looked up by that label.
  `a.acme.example.com` does not match.
- **Custom domains:** list the full hostname. Point the domain at your deployment (CNAME or A
  record) and add it to your platform so it gets a TLS certificate.
- Tenants loaded from a database: write `resolveTenant` yourself (look up the hostname in a
  `domains` table) and pass `loadBrand`. Return `null` for unknown hosts.

## Vercel

- Add a wildcard domain (`*.example.com`) to the project; it needs Vercel's nameservers. Add each
  custom domain under **Domains**.
- Vercel sets `Host` to the visitor's domain, so keep `trustProxy: false`.
- Preview deployments use `*.vercel.app` hosts that match no tenant. Map them explicitly, or use
  `onUnknownTenant: "default"` only in preview builds (for example, based on `VERCEL_ENV`).

## Nginx (or another reverse proxy)

Forward the original host:

```nginx
server {
  listen 443 ssl;
  server_name .example.com pay.novabank.com;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;   # overwrites anything the client sent
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

With `proxy_set_header Host $host` you can keep `trustProxy: false`. Use `trustProxy: true` only if
the proxy must rewrite `Host` (some load balancers do) and it always overwrites `X-Forwarded-Host`.
Make sure the app port is not reachable without the proxy.

## Resolving once in the proxy (middleware)

```ts
// src/proxy.ts (middleware.ts before Next 16)
export const proxy = createBrandProxy(brandResolver);
```

- Next.js does not allow `notFound()` in a root layout, so the proxy is where unknown hosts get
  their 404. Without a proxy, use `onUnknownTenant: "throw"` or `"default"` for root layouts, or
  call the resolver in a nested layout.
- The proxy always removes an incoming `x-brandkit-brand` header and then sets it to the tenant
  it resolved. Set `trustBrandHeader: true` on the resolver only if the proxy's `matcher` covers
  every route that renders a brand; otherwise leave it off and every layout resolves from the
  hostname itself.

## Caching and isolation checklist

- Create the resolver once in a `server-only` module. It holds configuration, never request data.
- Wrap `fromHeaders` in React `cache()` so one request resolves once; never cache by hostname
  across requests in a module variable.
- Pages that depend on the brand are dynamic (they read `headers()`). Do not mark them static or
  put them behind a CDN cache that ignores `Host`. If a CDN caches HTML, include the host in the
  cache key.
- Keep server-only fields in `metadata` keys starting with `_`; `toClientBrand` strips them before
  the brand reaches the browser.
