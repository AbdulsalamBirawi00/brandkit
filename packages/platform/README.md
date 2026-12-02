# @brandkit/platform

TypeScript SDK for the BrandKit platform's **runtime API**: the calls your product's backend (and
server-side frontend) makes to find out which customer a request is for, what that customer may
use, and which database it lives in. Other languages call the same HTTP API directly
([`@brandkit/platform-contract`](../platform-contract)).

```ts
import {
  createPlatformClient,
  createPoolCache,
  requireActive,
  requireModule,
} from "@brandkit/platform";
import pg from "pg";

const platform = createPlatformClient({
  url: process.env.BRANDKIT_CONTROL_PLANE_URL!,
  token: process.env.BRANDKIT_SERVICE_TOKEN!, // runtime:resolve + runtime:connection
});
const pools = createPoolCache({
  client: platform,
  open: (connection) => new pg.Pool({ connectionString: connection.connectionString }),
  close: (pool) => pool.end(),
});

// Per request (the host must come from a header your proxy sets, not from the client):
const customer = await platform.resolveHost(host);
if (customer === null) return notFound();
requireActive(customer); // suspended → show a branded "suspended" page instead
requireModule(customer, "delivery");
const db = await pools.get(customer.customer.id);
```

## What it does for you

|                                               |                                                                                                                                                                                                                                          |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resolveHost`, `getCustomer`                  | Fresh for 30 s, then revalidated with `If-None-Match` (`304`, no body). While the control plane fails, the last answer is served for 10 more minutes. Unknown hosts are cached as `null`. A revoked token (`401`/`403`) is never hidden. |
| `getConnection`                               | Reused for 5 minutes, so a password rotation reaches every pool well inside its 10-minute overlap. Kept while the control plane is down; dropped when the customer is no longer active (`409`).                                          |
| `createPoolCache`                             | One pool per customer **and** `connectionVersion`, never per hostname. A new version opens a new pool; the old one closes after 60 s.                                                                                                    |
| `requireModule`, `requireActive`, `hasModule` | Checks on the resolution you already have: no extra request.                                                                                                                                                                             |
| `heartbeat`                                   | Reports the instance's release and health; call it every 60 s.                                                                                                                                                                           |
| `invalidate`                                  | Drop one customer's cached answers, e.g. when a `customer.updated` webhook arrives.                                                                                                                                                      |

Concurrent calls for the same customer share one request. Error messages never contain the
connection string.

## Brands for `@brandkit/next`

```ts
// brands.ts (server-only)
import { createBrandResolver } from "@brandkit/next/server";
import { createPlatformClient, platformBrandSource } from "@brandkit/platform";

const platform = createPlatformClient({ url, token }); // a token with runtime:resolve only
export const brands = createBrandResolver(platformBrandSource(platform));
```

## Dedicated deployments

A dedicated deployment knows its customer from `BRANDKIT_CUSTOMER_ID` and its database from
`DATABASE_URL` (deployment bundle). It needs this package only for live brand and module changes:
`platform.getCustomer(process.env.BRANDKIT_CUSTOMER_ID)`.

Design and security model: [`docs/planning/PLATFORM.md`](../../docs/planning/PLATFORM.md).
