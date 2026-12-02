namespace BrandKit.Platform;

/// <summary>
/// A failed call to the control plane. <see cref="StatusCode"/> is the HTTP status, or <c>0</c>
/// when the control plane could not be reached (network error or timeout). Messages never contain
/// secrets.
/// </summary>
public sealed class PlatformException : Exception
{
  /// <summary>Creates the exception.</summary>
  public PlatformException() : this("The control plane call failed.") { }

  /// <summary>Creates the exception.</summary>
  public PlatformException(string message) : this(message, 0) { }

  /// <summary>Creates the exception.</summary>
  public PlatformException(string message, Exception innerException)
    : this(message, 0, innerException: innerException) { }

  /// <summary>Creates the exception.</summary>
  public PlatformException(
    string message,
    int statusCode,
    string? code = null,
    TimeSpan? retryAfter = null,
    Exception? innerException = null)
    : base(message, innerException)
  {
    StatusCode = statusCode;
    Code = code is not null && PlatformErrorCode.All.Contains(code) ? code : null;
    RetryAfter = retryAfter;
  }

  /// <summary>HTTP status, or <c>0</c> when the control plane could not be reached.</summary>
  public int StatusCode { get; }

  /// <summary>The problem document's <c>code</c> (<see cref="PlatformErrorCode"/>), if any.</summary>
  public string? Code { get; }

  /// <summary><c>Retry-After</c> on <c>429</c>/<c>503</c>.</summary>
  public TimeSpan? RetryAfter { get; }
}

/// <summary>A customer that is not <c>active</c> was asked to do active-only work.</summary>
public sealed class CustomerNotActiveException : Exception
{
  /// <summary>Creates the exception.</summary>
  public CustomerNotActiveException() : this("", "") { }

  /// <summary>Creates the exception.</summary>
  public CustomerNotActiveException(string message) : base(message)
  {
    CustomerId = "";
    Status = "";
  }

  /// <summary>Creates the exception.</summary>
  public CustomerNotActiveException(string message, Exception innerException)
    : base(message, innerException)
  {
    CustomerId = "";
    Status = "";
  }

  /// <summary>Creates the exception.</summary>
  public CustomerNotActiveException(string customerId, string status)
    : base($"Customer {customerId} is {status}, not active.")
  {
    CustomerId = customerId;
    Status = status;
  }

  /// <summary>The customer.</summary>
  public string CustomerId { get; }

  /// <summary>Its status.</summary>
  public string Status { get; }
}

/// <summary>A module the customer's plan and overrides do not include.</summary>
public sealed class ModuleNotEnabledException : Exception
{
  /// <summary>Creates the exception.</summary>
  public ModuleNotEnabledException() : this("", "") { }

  /// <summary>Creates the exception.</summary>
  public ModuleNotEnabledException(string message) : base(message)
  {
    CustomerId = "";
    Module = "";
  }

  /// <summary>Creates the exception.</summary>
  public ModuleNotEnabledException(string message, Exception innerException)
    : base(message, innerException)
  {
    CustomerId = "";
    Module = "";
  }

  /// <summary>Creates the exception.</summary>
  public ModuleNotEnabledException(string customerId, string module)
    : base($"Module \"{module}\" is not enabled for customer {customerId}.")
  {
    CustomerId = customerId;
    Module = module;
  }

  /// <summary>The customer.</summary>
  public string CustomerId { get; }

  /// <summary>The module key.</summary>
  public string Module { get; }
}
