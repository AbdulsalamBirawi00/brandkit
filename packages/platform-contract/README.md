# @brandkit/platform-contract

The HTTP contract of the BrandKit platform: one OpenAPI 3.1 document for

- the **admin API** (`/v1/admin/*`), used by the control panel: products, plans, customers,
  domains, brands, databases, instances, service tokens, jobs, audit log, admins, webhooks;
- the **runtime API** (`/v1/runtime/*`), used by your product's instances in **any language**:
  resolve a hostname to a customer (brand, modules, plan) and get that customer's database
  connection.

```js
import openapi from "@brandkit/platform-contract/openapi.json" with { type: "json" };
import { PlatformErrorCode } from "@brandkit/platform-contract";
```

`openapi.json` and `openapi.yaml` include the brand config schema from
`@brandkit/core/brand.schema.json`, so any OpenAPI generator (C#, Java, Go, PHP, Python, …) gets
complete types. Errors are RFC 9457 problem documents with a stable `code` (`BK_P_*`).

Design, hosting modes and the security model: [`docs/planning/PLATFORM.md`](../../docs/planning/PLATFORM.md).

## Rules the tests enforce

- Every admin operation needs the session and a role; every unsafe one needs `X-BK-CSRF`.
- Every runtime operation needs a service token and declares its scopes.
- Secrets (`password`, `connectionString`, `adminConnection`, `secret`, `token`) are write-only,
  shown once, or runtime-only, and every response carrying one is `Cache-Control: no-store`.
- Only `getCustomerConnection` and the one-time runner link return a database connection.
- Changing a customer, its brand or a product needs `If-Match`.
- Lists are paginated and return what list screens need; many customers change in one
  `bulkUpdateCustomers` request, never one request per row.
- Error codes match `PlatformErrorCode` and the table in `PLATFORM.md`.
