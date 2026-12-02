namespace BrandKit.Platform;

/// <summary>The platform's runtime API (docs/planning/PLATFORM.md §5, §9), with caching.</summary>
public interface IPlatformClient
{
  /// <summary>The customer serving a hostname (the request's trusted host), or <c>null</c> if none.</summary>
  Task<Resolution?> ResolveHostAsync(string hostname, CancellationToken cancellationToken = default);

  /// <summary>A customer by ID (dedicated deployments), or <c>null</c> if out of reach.</summary>
  Task<Resolution?> GetCustomerAsync(string customerId, CancellationToken cancellationToken = default);

  /// <summary>The active customer's database connection. Needs <c>runtime:connection</c>. Never log it.</summary>
  Task<RuntimeConnection> GetConnectionAsync(string customerId, CancellationToken cancellationToken = default);

  /// <summary>Reports this instance's release and health (call every 60 s).</summary>
  Task HeartbeatAsync(Heartbeat heartbeat, CancellationToken cancellationToken = default);

  /// <summary>Forgets cached answers: one customer's (e.g. on a <c>customer.updated</c> webhook) or all.</summary>
  void Invalidate(string? customerId = null);
}
