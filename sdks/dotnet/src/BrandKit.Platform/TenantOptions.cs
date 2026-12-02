using Microsoft.AspNetCore.Http;

namespace BrandKit.Platform;

/// <summary>How <c>UseBrandKitTenant</c> finds the customer for a request.</summary>
public sealed class BrandKitTenantOptions
{
  /// <summary>
  /// Dedicated deployments: the one customer this instance serves (<c>BRANDKIT_CUSTOMER_ID</c>).
  /// When set, requests are not resolved by host.
  /// </summary>
  public string? CustomerId { get; set; }

  /// <summary>
  /// Dedicated deployments: the database from the deployment bundle (<c>DATABASE_URL</c>). When set,
  /// <see cref="ITenantContext.Connection"/> uses it and never asks the control plane.
  /// </summary>
  public string? DatabaseUrl { get; set; }

  /// <summary>
  /// The engine of <see cref="DatabaseUrl"/>: <c>postgres</c> or <c>sqlserver</c>. Default: <c>postgres</c>
  /// for a <c>postgres://</c> URL, else <c>sqlserver</c>.
  /// </summary>
  public string? DatabaseEngine { get; set; }

  /// <summary>
  /// The trusted hostname of a request. Default: <c>Request.Host</c>. Behind a proxy, use
  /// <c>UseForwardedHeaders</c> with known proxies first, or read the header your proxy sets: never
  /// a header the client can choose.
  /// </summary>
  public Func<HttpContext, string?> HostSelector { get; set; } = context => context.Request.Host.Host;

  /// <summary>
  /// Answer <c>403</c> for customers that are not active (default <c>true</c>). Set <c>false</c>
  /// to let a request through and show a branded "suspended" page yourself.
  /// </summary>
  public bool RequireActive { get; set; } = true;

  /// <summary>
  /// Load the customer's connection before the endpoint runs, so a scoped <c>DbContext</c> can be
  /// built synchronously. Set by <c>AddTenantDbContext</c>.
  /// </summary>
  public bool LoadConnection { get; set; }
}
