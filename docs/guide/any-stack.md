# Any stack

The BrandKit platform sells one product to many customers. Each customer gets its own database,
brand and modules. The platform does not care what your product is written in: the only contract
is an HTTP API described by an OpenAPI 3.1 file. The TypeScript (`@brandkit/platform`) and .NET
(`BrandKit.Platform`) SDKs are conveniences on top of it.

Pick the mode per customer:

|                         | **Dedicated**: no code                 | **Shared**: one deployment, many customers           |
| ----------------------- | -------------------------------------- | ---------------------------------------------------- |
| What your app does      | Reads environment variables at startup | Asks the runtime API which customer a request is for |
| Code needed             | None                                   | A middleware: a generated client or ~40 lines        |
| Brand and module change | On the next deploy with a fresh bundle | Live, within 30 seconds                              |

## Dedicated mode: environment variables only

A dedicated deployment serves one customer. The control panel builds a **deployment bundle** (a
zip) for it, and your pipeline deploys the bundle with your product's image. The app only reads:

| Variable                     | Example                                    | Use it for                                       |
| ---------------------------- | ------------------------------------------ | ------------------------------------------------ |
| `DATABASE_URL`               | `postgres://bk_acme_app:…@db:5432/bk_acme` | The customer's own database (a secret)           |
| `BRANDKIT_CUSTOMER_ID`       | `acme`                                     | Logs, metrics, support                           |
| `BRANDKIT_MODULES`           | `kitchen,delivery`                         | Turning features on and off                      |
| `BRANDKIT_PLAN_LIMITS`       | `{"branches":3}`                           | Plan limits (JSON)                               |
| `BRANDKIT_CONTROL_PLANE_URL` | `https://cp.example.com`                   | Optional: live changes and heartbeats            |
| `BRANDKIT_SERVICE_TOKEN`     | `bkst_…`                                   | Optional: live changes and heartbeats (a secret) |

The bundle also holds `brand.json`, the customer's client-safe brand config (colors, logo, name),
and `compose.yaml` when the product has a compose template.

```python
import json, os

DATABASE_URL = os.environ["DATABASE_URL"]
MODULES = set(filter(None, os.environ.get("BRANDKIT_MODULES", "").split(",")))
LIMITS = json.loads(os.environ.get("BRANDKIT_PLAN_LIMITS", "{}"))

def has_module(key: str) -> bool:
    return key in MODULES
```

When a dedicated customer is provisioned, or moved from shared to dedicated hosting, the platform
sends a signed `deployment.requested` webhook to your pipeline with a one-time link (valid 10
minutes) to the bundle. Your pipeline downloads it and deploys. Later changes to the customer's
plan, modules or brand reach a zero-code deployment when it is redeployed with a fresh bundle,
which the owner downloads from the control panel.

To pick up brand and module changes **without** a redeploy, call
`GET /v1/runtime/customers/{BRANDKIT_CUSTOMER_ID}` as in shared mode below. To let the panel show
the deployment's release and health (and to finish a switch from shared to dedicated hosting),
post a heartbeat every 60 seconds:

```bash
curl -X POST "$BRANDKIT_CONTROL_PLANE_URL/v1/runtime/heartbeat" \
  -H "Authorization: Bearer $BRANDKIT_SERVICE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"release":"1.4.0","health":"ok"}'
```

## Shared mode: the runtime API

A shared deployment serves many customers, told apart by hostname. For each request:

```text
request ─► host = trusted host header
         ─► cached answer, or GET /v1/runtime/resolve?host=…   (fresh 30 s, then If-None-Match)
         ─► 404 → unknown host · status != "active" → 403 or your branded "suspended" page
         ─► pool for customer.id + connectionVersion,
            or GET /v1/runtime/customers/{id}/connection → open a pool   (reuse it for 5 min)
         ─► handle the request; check modules from the cached answer
```

Every call sends `Authorization: Bearer bkst_…`, a service token the owner creates for your
instance in the control panel. Backends need `runtime:resolve` and `runtime:connection`;
frontends get a token with `runtime:resolve` only.

| Call                                        | Answer                                                                              |
| ------------------------------------------- | ----------------------------------------------------------------------------------- |
| `GET /v1/runtime/resolve?host=pos.acme.com` | `{ customer: { id, name, status, hosting }, brand, modules, plan: { id, limits } }` |
| `GET /v1/runtime/customers/{id}`            | The same, by customer ID                                                            |
| `GET /v1/runtime/customers/{id}/connection` | `{ engine, connectionString, connectionVersion }`, active customers only            |
| `POST /v1/runtime/heartbeat`                | `204`; body `{ release, health: "ok" \| "degraded", details? }`                     |

### Generate a client

The contract ships as `openapi.yaml` and `openapi.json` in the
[`@brandkit/platform-contract`](https://github.com/AbdulsalamBirawi00/brandkit/tree/main/packages/platform-contract)
package (`packages/platform-contract/openapi.yaml` in the repository). The runtime operations
are tagged `runtime`. Use a generator that reads OpenAPI **3.1**; support differs between
generators and versions, and if yours rejects the file, the hand-written client below is the
whole job:

| Language                         | Generator                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------------------ |
| Go                               | `oapi-codegen -include-tags runtime -generate types,client -package brandkit openapi.yaml` |
| Python                           | `openapi-python-client generate --path openapi.yaml`                                       |
| Java, Kotlin, PHP, Ruby, Rust, … | `openapi-generator-cli generate -i openapi.yaml -g <language>`                             |

These are starting points; check the flags against your generator's version. A generated client
gives you types and calls, not caching: add the rules below around it.

### Or write it by hand

The whole client is small. This one uses only the Python standard library:

```python
import json, time, urllib.error, urllib.parse, urllib.request

class BrandKit:
    FRESH, STALE_IF_ERROR, CONNECTION_TTL = 30, 600, 300

    def __init__(self, url: str, token: str):
        self.url, self.token = url.rstrip("/"), token
        self.answers = {}      # key → (value, etag, fetched_at); value None = unknown host
        self.connections = {}  # customer ID → (connection, fetched_at)

    def _get(self, path, etag=None):
        headers = {"Authorization": f"Bearer {self.token}", "Accept": "application/json"}
        if etag:
            headers["If-None-Match"] = etag
        request = urllib.request.Request(self.url + path, headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                return response.status, json.load(response), response.headers.get("ETag")
        except urllib.error.HTTPError as error:
            return error.code, None, None

    def resolve_host(self, host: str):
        host = host.strip().lower().rsplit(":", 1)[0].rstrip(".")
        key, path = f"host:{host}", f"/v1/runtime/resolve?host={urllib.parse.quote(host)}"
        cached = self.answers.get(key)
        age = time.monotonic() - cached[2] if cached else None
        if cached and age < self.FRESH:
            return cached[0]
        try:
            status, body, etag = self._get(path, cached[1] if cached else None)
        except OSError:  # unreachable: serve the last answer for 10 more minutes
            if cached and age < self.FRESH + self.STALE_IF_ERROR:
                return cached[0]
            raise
        if status == 304 and cached:
            self.answers[key] = (cached[0], cached[1], time.monotonic())
            return cached[0]
        if status == 200:
            self.answers[key] = (body, etag, time.monotonic())
            return body
        if status == 404:  # unknown host: cache it too
            self.answers[key] = (None, None, time.monotonic())
            return None
        if status not in (401, 403) and cached and age < self.FRESH + self.STALE_IF_ERROR:
            return cached[0]
        raise RuntimeError(f"/v1/runtime/resolve answered {status}")

    def connection(self, customer_id: str):
        cached = self.connections.get(customer_id)
        if cached and time.monotonic() - cached[1] < self.CONNECTION_TTL:
            return cached[0]
        status, body, _ = self._get(
            f"/v1/runtime/customers/{urllib.parse.quote(customer_id, safe='')}/connection")
        if status != 200:  # 409: the customer is not active
            self.connections.pop(customer_id, None)
            raise RuntimeError(f"connection answered {status}")
        self.connections[customer_id] = (body, time.monotonic())
        return body
```

Use it in a middleware, and keep database pools by customer **and** `connectionVersion`:

```python
platform = BrandKit(os.environ["BRANDKIT_CONTROL_PLANE_URL"], os.environ["BRANDKIT_SERVICE_TOKEN"])
pools = {}

def tenant_for(host: str):
    customer = platform.resolve_host(host)
    if customer is None:
        return 404, None
    if customer["customer"]["status"] != "active":
        return 403, customer  # or render the customer's branded "suspended" page
    connection = platform.connection(customer["customer"]["id"])
    key = (customer["customer"]["id"], connection["connectionVersion"])
    if key not in pools:
        pools[key] = open_pool(connection)  # your driver; close older versions after a minute
    return 200, (customer, pools[key])
```

### Rules every client follows

- **Trust only your own host header.** Read the host your proxy sets, never a header the client
  can choose: otherwise a visitor picks another customer.
- **Cache.** Answers are fresh for 30 seconds; then send `If-None-Match` with the `ETag` and keep
  the answer on `304`. If the control plane is down, keep serving the last answer for up to 10
  minutes. Cache unknown hosts (`404` `BK_P_CUSTOMER_NOT_FOUND`) too.
- **Never hide `401` or `403`.** A revoked token must stop working at once, cache or not.
- **Key pools by customer ID and `connectionVersion`**, never by hostname. Ask for the connection
  again every 5 minutes: after a password rotation the old password works for 10 minutes only.
- **Never log `connectionString`.** It holds the customer's database password.
- **Check modules from the answer you have.** There is no per-check endpoint.
- **On `429`**, wait for `Retry-After` seconds. Errors are `application/problem+json` with a
  stable `code` (`BK_P_…`).

### Connection strings

| `engine`    | `connectionString`                                                                             |
| ----------- | ---------------------------------------------------------------------------------------------- |
| `postgres`  | A URI: `postgres://login:password@host:port/database`, with `sslmode` when the server needs it |
| `sqlserver` | ADO.NET keywords: `Server=host,port;Database=…;User Id=…;Password=…;Encrypt=…`                 |

Most PostgreSQL drivers (libpq, psycopg, pgx, node-postgres, JDBC after `jdbc:` is added) take
the URI as is. For SQL Server drivers outside .NET, split the keywords on `;` and `=`.

## Webhooks

The platform POSTs events (`customer.updated`, `customer.suspended`, `deployment.requested`, …)
as `{ id, type, at, data }` with a `BrandKit-Signature: t=<unix seconds>,v1=<hex>` header, where
`v1` is the HMAC-SHA256 of `"<t>.<raw body>"` keyed with the webhook's secret. Check it before
trusting the body, and reject timestamps more than 5 minutes off:

```python
import hashlib, hmac, time

def verify(secret: str, header: str, body: bytes) -> bool:
    parts = dict(part.split("=", 1) for part in header.split(",") if "=" in part)
    if not parts.get("t", "").isdigit() or abs(time.time() - int(parts["t"])) > 300:
        return False
    expected = hmac.new(secret.encode(), f"{parts['t']}.".encode() + body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, parts.get("v1", ""))
```

On `customer.updated` or `customer.suspended`, drop that customer's cached answers so the change
shows at once instead of within 30 seconds. Deliveries are retried for 24 hours, so make the
handler idempotent on the event `id`.
