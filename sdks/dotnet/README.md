# BrandKit.Platform (.NET)

.NET SDK for the BrandKit platform runtime API. **Scaffold only (P8-03):** today it carries the
platform error codes; the request middleware, `ITenantContext`, the per-customer EF Core
`DbContext` and `[RequireModule]` arrive with P8-15.

```bash
cd sdks/dotnet
dotnet test
```

The library targets `net8.0` (runs on .NET 8, 9 and 10). Tests check the codes against
`packages/platform-contract/openapi.yaml`.
