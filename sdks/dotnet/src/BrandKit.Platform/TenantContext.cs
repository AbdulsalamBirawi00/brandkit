using Microsoft.Extensions.Options;

namespace BrandKit.Platform;

/// <summary>The customer the current request is for. Scoped: one per request.</summary>
public interface ITenantContext
{
  /// <summary>Whether <c>UseBrandKitTenant</c> resolved a customer for this request.</summary>
  bool IsResolved { get; }

  /// <summary>The customer, brand, modules and plan. Throws if not resolved.</summary>
  Resolution Resolution { get; }

  /// <summary>The customer ID. Throws if not resolved.</summary>
  string CustomerId { get; }

  /// <summary>Whether the customer's plan and overrides include <paramref name="moduleKey"/>.</summary>
  bool HasModule(string moduleKey);

  /// <summary>
  /// The customer's database connection, loaded before the endpoint ran (see
  /// <see cref="BrandKitTenantOptions.LoadConnection"/>). Throws if it was not loaded; use
  /// <see cref="GetConnectionAsync"/> otherwise.
  /// </summary>
  RuntimeConnection Connection { get; }

  /// <summary>The customer's database connection, asked for when needed (cached by the client).</summary>
  ValueTask<RuntimeConnection> GetConnectionAsync(CancellationToken cancellationToken = default);
}

/// <summary>Default <see cref="ITenantContext"/>, filled by the tenant middleware.</summary>
internal sealed class TenantContext(IPlatformClient client, IOptions<BrandKitTenantOptions> options) : ITenantContext
{
  private Resolution? _resolution;
  private RuntimeConnection? _connection;

  public bool IsResolved => _resolution is not null;

  public Resolution Resolution => _resolution ?? throw new InvalidOperationException(
    "BrandKit: no customer was resolved for this request. Call app.UseBrandKitTenant() before the endpoint, "
    + "and do not use ITenantContext on endpoints marked WithoutTenant().");

  public string CustomerId => Resolution.Customer.Id;

  public bool HasModule(string moduleKey) => Resolution.HasModule(moduleKey);

  public RuntimeConnection Connection => _connection ?? throw new InvalidOperationException(
    "BrandKit: the connection was not loaded for this request. Use GetConnectionAsync, or "
    + "AddTenantDbContext (which loads it before the endpoint runs).");

  internal void Set(Resolution resolution) => _resolution = resolution;

  public async ValueTask<RuntimeConnection> GetConnectionAsync(CancellationToken cancellationToken = default)
  {
    if (_connection is not null) return _connection;
    var settings = options.Value;
    _connection = settings.DatabaseUrl is { Length: > 0 } url
      ? new RuntimeConnection(settings.DatabaseEngine ?? EngineOf(url), url, 0)
      : await client.GetConnectionAsync(CustomerId, cancellationToken).ConfigureAwait(false);
    return _connection;
  }

  private static string EngineOf(string url) =>
    url.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase)
    || url.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase)
      ? "postgres"
      : "sqlserver";
}
