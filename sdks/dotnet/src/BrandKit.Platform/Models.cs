using System.Text.Json;

namespace BrandKit.Platform;

/// <summary>Customer statuses (docs/planning/PLATFORM.md §3.1).</summary>
public static class CustomerStatus
{
  /// <summary>The database is being created.</summary>
  public const string Provisioning = "provisioning";

  /// <summary>Serving requests.</summary>
  public const string Active = "active";

  /// <summary>Stopped by the operator; show a branded "suspended" page.</summary>
  public const string Suspended = "suspended";

  /// <summary>Being deleted.</summary>
  public const string Deleting = "deleting";

  /// <summary>Deleted.</summary>
  public const string Deleted = "deleted";

  /// <summary>Provisioning failed.</summary>
  public const string Failed = "failed";
}

/// <summary>The customer part of a <see cref="Resolution"/>.</summary>
/// <param name="Id">Customer ID, e.g. <c>acme</c>.</param>
/// <param name="Name">Display name.</param>
/// <param name="Status">One of <see cref="CustomerStatus"/>.</param>
/// <param name="Hosting"><c>shared</c> or <c>dedicated</c>.</param>
public sealed record ResolvedCustomer(string Id, string Name, string Status, string Hosting);

/// <summary>The plan part of a <see cref="Resolution"/>.</summary>
/// <param name="Id">Plan ID.</param>
/// <param name="Limits">Plan limits, e.g. <c>branches: 3</c>.</param>
public sealed record ResolvedPlan(string Id, IReadOnlyDictionary<string, double> Limits);

/// <summary>
/// <c>GET /v1/runtime/resolve</c> and <c>/v1/runtime/customers/{id}</c>: which customer a request
/// is for, its client-safe brand, its effective modules and its plan.
/// </summary>
/// <param name="Customer">The customer.</param>
/// <param name="Brand">Client-safe brand config (safe to send to the browser).</param>
/// <param name="Modules">Effective module keys: plan modules plus overrides.</param>
/// <param name="Plan">The plan and its limits.</param>
public sealed record Resolution(
  ResolvedCustomer Customer,
  JsonElement Brand,
  IReadOnlyList<string> Modules,
  ResolvedPlan Plan)
{
  /// <summary>Whether the customer is <c>active</c>.</summary>
  public bool IsActive => Customer.Status == CustomerStatus.Active;

  /// <summary>Whether the customer's plan and overrides include <paramref name="module"/>.</summary>
  public bool HasModule(string module) => Modules.Contains(module, StringComparer.Ordinal);

  /// <summary>Throws <see cref="CustomerNotActiveException"/> unless the customer is active.</summary>
  public void RequireActive()
  {
    if (!IsActive) throw new CustomerNotActiveException(Customer.Id, Customer.Status);
  }

  /// <summary>Throws <see cref="ModuleNotEnabledException"/> unless the module is enabled.</summary>
  public void RequireModule(string module)
  {
    if (!HasModule(module)) throw new ModuleNotEnabledException(Customer.Id, module);
  }
}

/// <summary>
/// <c>GET /v1/runtime/customers/{id}/connection</c>. <see cref="ConnectionString"/> is a secret:
/// <see cref="ToString"/> leaves it out, so logging the record never leaks it.
/// </summary>
/// <param name="Engine"><c>postgres</c> or <c>sqlserver</c>.</param>
/// <param name="ConnectionString">
/// PostgreSQL: a <c>postgres://</c> URI (use <see cref="ToAdoNetConnectionString"/> for Npgsql).
/// SQL Server: ADO.NET keywords, ready for <c>SqlConnection</c>.
/// </param>
/// <param name="ConnectionVersion">Grows on every password rotation; key pools by it.</param>
public sealed record RuntimeConnection(string Engine, string ConnectionString, int ConnectionVersion)
{
  /// <summary>The connection string in ADO.NET keyword form (Npgsql or SqlClient).</summary>
  public string ToAdoNetConnectionString() => ConnectionStrings.ToAdoNet(Engine, ConnectionString);

  /// <inheritdoc />
  public override string ToString() =>
    $"RuntimeConnection {{ Engine = {Engine}, ConnectionVersion = {ConnectionVersion} }}";
}

/// <summary><c>POST /v1/runtime/heartbeat</c>.</summary>
/// <param name="Release">The instance's release, e.g. <c>1.4.0</c>.</param>
/// <param name="Health"><c>ok</c> or <c>degraded</c>.</param>
/// <param name="Details">Optional details (up to 1000 characters).</param>
public sealed record Heartbeat(string Release, string Health, string? Details = null);
