# BrandKit.Platform (.NET)

.NET SDK for the BrandKit platform's **runtime API**: which customer a request is for, what that
customer may use, and which database it lives in. Same behaviour as the TypeScript SDK
[`@brandkit/platform`](../../packages/platform). Targets `net8.0` (runs on .NET 8, 9 and 10).

| Package                                 | What it gives you                                                                        |
| --------------------------------------- | ---------------------------------------------------------------------------------------- |
| `BrandKit.Platform`                     | `IPlatformClient`, `UseBrandKitTenant()` middleware, `ITenantContext`, `[RequireModule]` |
| `BrandKit.Platform.EntityFrameworkCore` | `AddTenantDbContext<T>`: a scoped `DbContext` on the request's customer database         |

```csharp
using BrandKit.Platform;
using BrandKit.Platform.EntityFrameworkCore;

builder.Services.AddBrandKitPlatform(client =>
{
  client.ControlPlaneUrl = new Uri(builder.Configuration["BRANDKIT_CONTROL_PLANE_URL"]!);
  client.Token = builder.Configuration["BRANDKIT_SERVICE_TOKEN"]!; // runtime:resolve + runtime:connection
});
builder.Services.AddTenantDbContext<AppDb>((connection, db) =>
  db.UseNpgsql(connection.ToAdoNetConnectionString()));   // SQL Server: UseSqlServer(connection.ConnectionString)

var app = builder.Build();
app.UseForwardedHeaders();   // with KnownProxies: the host must come from your proxy, not the client
app.UseRouting();
app.UseBrandKitTenant();

app.MapGet("/orders", (AppDb db, ITenantContext tenant) => db.Orders.ToListAsync());
app.MapGet("/deliveries", [RequireModule("delivery")] (AppDb db) => db.Deliveries.ToListAsync());
app.MapGet("/routes", () => "…").RequireModule("delivery");
app.MapGet("/healthz", () => "ok").WithoutTenant();
```

MVC controllers and actions take `[RequireModule("delivery")]` the same way.

## What it does for you

|                                        |                                                                                                                                                                                          |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UseBrandKitTenant()`                  | Resolves the customer by host. Unknown host → `404`, not active → `403` `BK_P_CUSTOMER_NOT_ACTIVE`, missing module → `403` with `module`, control plane down and nothing cached → `503`. |
| `ResolveHostAsync`, `GetCustomerAsync` | Fresh for 30 s, then revalidated with `If-None-Match`. While the control plane fails, the last answer is served for 10 more minutes. A revoked token (`401`/`403`) is never hidden.      |
| `GetConnectionAsync`                   | Reused for 5 minutes, so a password rotation reaches every pool inside its 10-minute overlap. Kept while the control plane is down; dropped when the customer is no longer active.       |
| `AddTenantDbContext<T>`                | One database per customer. ADO.NET pools by connection string, so a new `ConnectionVersion` gets a new pool.                                                                             |
| `HeartbeatAsync`                       | Reports the instance's release and health; call it every 60 s.                                                                                                                           |
| `Invalidate`                           | Drop one customer's cached answers, e.g. when a `customer.updated` webhook arrives.                                                                                                      |

Concurrent calls for the same customer share one request. `RuntimeConnection.ToString()` and error
messages never contain the connection string. Set `RequireActive = false` to let suspended
customers through and show your own branded page (`tenant.Resolution.IsActive`).

## Dedicated deployments

A dedicated deployment knows its customer and database from the deployment bundle:

```csharp
builder.Services.AddBrandKitPlatform(
  client => { /* URL + token as above */ },
  tenant =>
  {
    tenant.CustomerId = builder.Configuration["BRANDKIT_CUSTOMER_ID"];
    tenant.DatabaseUrl = builder.Configuration["DATABASE_URL"]; // no connection call to the control plane
  });
```

## Development

```bash
cd sdks/dotnet
dotnet format --verify-no-changes && dotnet build && dotnet test
```

Tests run the middleware on `TestServer` against a stub control plane with a fake clock, check the
error codes against `packages/platform-contract/openapi.yaml`, and use EF Core InMemory to show
that each customer gets its own database. Design and security model:
[`docs/planning/PLATFORM.md`](../../docs/planning/PLATFORM.md).
