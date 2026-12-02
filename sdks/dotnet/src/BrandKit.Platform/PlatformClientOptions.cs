namespace BrandKit.Platform;

/// <summary>How to reach the control plane and how long to keep its answers.</summary>
public sealed class PlatformClientOptions
{
  /// <summary>Base URL of the control plane, e.g. <c>https://cp.example.com</c>.</summary>
  public Uri? ControlPlaneUrl { get; set; }

  /// <summary>
  /// Service token (<c>bkst_…</c>) with <c>runtime:resolve</c>, plus <c>runtime:connection</c>
  /// for backends that open the customer's database.
  /// </summary>
  public string Token { get; set; } = "";

  /// <summary>How long a resolution is used without asking again. Default 30 s.</summary>
  public TimeSpan Fresh { get; set; } = TimeSpan.FromSeconds(30);

  /// <summary>How much longer a resolution may be served while the control plane fails. Default 10 min.</summary>
  public TimeSpan StaleIfError { get; set; } = TimeSpan.FromMinutes(10);

  /// <summary>How long a connection is reused before asking again. Default 5 min.</summary>
  public TimeSpan ConnectionTtl { get; set; } = TimeSpan.FromMinutes(5);

  /// <summary>Most cached answers per kind (oldest go first). Default 10 000.</summary>
  public int MaxEntries { get; set; } = 10_000;

  /// <summary>Per-request timeout. Default 5 s.</summary>
  public TimeSpan Timeout { get; set; } = TimeSpan.FromSeconds(5);

  internal void Validate()
  {
    if (ControlPlaneUrl is null || !ControlPlaneUrl.IsAbsoluteUri)
    {
      throw new InvalidOperationException("BrandKit: ControlPlaneUrl must be an absolute URL.");
    }
    if (string.IsNullOrWhiteSpace(Token))
    {
      throw new InvalidOperationException("BrandKit: Token (a bkst_… service token) is required.");
    }
    if (MaxEntries < 1) throw new InvalidOperationException("BrandKit: MaxEntries must be at least 1.");
  }
}
