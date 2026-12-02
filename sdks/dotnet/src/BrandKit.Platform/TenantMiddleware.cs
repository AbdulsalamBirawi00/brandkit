using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace BrandKit.Platform;

/// <summary>
/// Resolves the customer for each request (by host, or the fixed customer of a dedicated
/// deployment), checks it is active and has the endpoint's modules, and fills
/// <see cref="ITenantContext"/>. Answers with RFC 9457 problem documents:
/// <c>404</c> unknown host, <c>403</c> not active or module missing, <c>503</c> control plane
/// unreachable with nothing cached.
/// </summary>
internal sealed partial class TenantMiddleware(
  RequestDelegate next,
  IPlatformClient client,
  IOptions<BrandKitTenantOptions> options,
  ILogger<TenantMiddleware> logger)
{
  public async Task InvokeAsync(HttpContext context, TenantContext tenant)
  {
    var endpoint = context.GetEndpoint();
    if (endpoint?.Metadata.GetMetadata<WithoutTenantAttribute>() is not null)
    {
      await next(context).ConfigureAwait(false);
      return;
    }

    var settings = options.Value;
    Resolution? resolution;
    try
    {
      resolution = settings.CustomerId is { Length: > 0 } id
        ? await client.GetCustomerAsync(id, context.RequestAborted).ConfigureAwait(false)
        : await client.ResolveHostAsync(settings.HostSelector(context) ?? "", context.RequestAborted).ConfigureAwait(false);
    }
    catch (PlatformException error)
    {
      LogUnavailable(logger, error.StatusCode, error);
      await Unavailable(context, error).ConfigureAwait(false);
      return;
    }

    if (resolution is null)
    {
      await Problem(context, StatusCodes.Status404NotFound, "Unknown customer", PlatformErrorCode.CustomerNotFound)
        .ConfigureAwait(false);
      return;
    }
    if (settings.RequireActive && !resolution.IsActive)
    {
      await Problem(context, StatusCodes.Status403Forbidden, "Customer not active", PlatformErrorCode.CustomerNotActive,
        ("status", resolution.Customer.Status)).ConfigureAwait(false);
      return;
    }
    foreach (var required in endpoint?.Metadata.GetOrderedMetadata<RequireModuleAttribute>() ?? [])
    {
      if (!resolution.HasModule(required.Module))
      {
        await Problem(context, StatusCodes.Status403Forbidden, "Module not enabled", PlatformErrorCode.Forbidden,
          ("module", required.Module)).ConfigureAwait(false);
        return;
      }
    }

    tenant.Set(resolution);
    if (settings.LoadConnection && resolution.IsActive)
    {
      try
      {
        await tenant.GetConnectionAsync(context.RequestAborted).ConfigureAwait(false);
      }
      catch (PlatformException error) when (error.Code == PlatformErrorCode.CustomerNotActive)
      {
        await Problem(context, StatusCodes.Status403Forbidden, "Customer not active", PlatformErrorCode.CustomerNotActive)
          .ConfigureAwait(false);
        return;
      }
      catch (PlatformException error)
      {
        LogUnavailable(logger, error.StatusCode, error);
        await Unavailable(context, error).ConfigureAwait(false);
        return;
      }
    }

    await next(context).ConfigureAwait(false);
  }

  private static Task Unavailable(HttpContext context, PlatformException error)
  {
    var seconds = (int)Math.Ceiling((error.RetryAfter ?? TimeSpan.FromSeconds(5)).TotalSeconds);
    context.Response.Headers.RetryAfter = seconds.ToString(System.Globalization.CultureInfo.InvariantCulture);
    return Problem(context, StatusCodes.Status503ServiceUnavailable, "Service unavailable", PlatformErrorCode.Internal);
  }

  private static Task Problem(HttpContext context, int status, string title, string code, params (string Key, string Value)[] extensions)
  {
    var body = new Dictionary<string, object>(StringComparer.Ordinal)
    {
      ["type"] = "about:blank",
      ["title"] = title,
      ["status"] = status,
      ["code"] = code,
    };
    foreach (var (key, value) in extensions) body[key] = value;
    context.Response.StatusCode = status;
    return context.Response.WriteAsJsonAsync(body, options: null, contentType: "application/problem+json", context.RequestAborted);
  }

  [LoggerMessage(Level = LogLevel.Warning, Message = "BrandKit control plane call failed (status {StatusCode}); answering 503.")]
  private static partial void LogUnavailable(ILogger logger, int statusCode, Exception error);
}
