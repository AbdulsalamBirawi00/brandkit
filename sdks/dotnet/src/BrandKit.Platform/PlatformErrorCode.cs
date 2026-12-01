namespace BrandKit.Platform;

/// <summary>
/// Stable <c>code</c> values of the platform's RFC 9457 problem documents
/// (docs/planning/PLATFORM.md §8; same values as <c>PlatformErrorCode</c> in
/// <c>@brandkit/platform-contract</c>).
/// </summary>
public static class PlatformErrorCode
{
  /// <summary>No or invalid session or service token.</summary>
  public const string Unauthenticated = "BK_P_UNAUTHENTICATED";

  /// <summary>The role or token scope does not allow the request.</summary>
  public const string Forbidden = "BK_P_FORBIDDEN";

  /// <summary>The record does not exist or is out of reach.</summary>
  public const string NotFound = "BK_P_NOT_FOUND";

  /// <summary>No customer for the hostname or ID within the token's reach.</summary>
  public const string CustomerNotFound = "BK_P_CUSTOMER_NOT_FOUND";

  /// <summary>A database connection was requested for a customer that is not active.</summary>
  public const string CustomerNotActive = "BK_P_CUSTOMER_NOT_ACTIVE";

  /// <summary>Duplicate ID or hostname, job already running, or invalid status change.</summary>
  public const string Conflict = "BK_P_CONFLICT";

  /// <summary>The request body is invalid; the problem lists every issue.</summary>
  public const string Validation = "BK_P_VALIDATION";

  /// <summary><c>If-Match</c> is missing or stale.</summary>
  public const string PreconditionFailed = "BK_P_PRECONDITION_FAILED";

  /// <summary>Too many requests; retry after <c>Retry-After</c> seconds.</summary>
  public const string RateLimited = "BK_P_RATE_LIMITED";

  /// <summary>Unexpected server error.</summary>
  public const string Internal = "BK_P_INTERNAL";

  /// <summary>Every code, in contract order.</summary>
  public static IReadOnlyList<string> All { get; } =
  [
      Unauthenticated,
        Forbidden,
        NotFound,
        CustomerNotFound,
        CustomerNotActive,
        Conflict,
        Validation,
        PreconditionFailed,
        RateLimited,
        Internal,
    ];
}
