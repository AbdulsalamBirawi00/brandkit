using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;

namespace BrandKit.Platform;

/// <summary>Registers the BrandKit platform SDK.</summary>
public static class BrandKitServiceCollectionExtensions
{
  /// <summary>Name of the <see cref="HttpClient"/> the platform client uses.</summary>
  public const string HttpClientName = "BrandKit.Platform";

  /// <summary>
  /// Registers <see cref="IPlatformClient"/> (singleton, cached) and <see cref="ITenantContext"/>
  /// (scoped). Returns the HTTP client builder, e.g. to add a handler.
  /// </summary>
  public static IHttpClientBuilder AddBrandKitPlatform(
    this IServiceCollection services,
    Action<PlatformClientOptions> configureClient,
    Action<BrandKitTenantOptions>? configureTenant = null)
  {
    ArgumentNullException.ThrowIfNull(services);
    ArgumentNullException.ThrowIfNull(configureClient);
    services.AddOptions<PlatformClientOptions>().Configure(configureClient);
    var tenant = services.AddOptions<BrandKitTenantOptions>();
    if (configureTenant is not null) tenant.Configure(configureTenant);

    services.TryAddSingleton(TimeProvider.System);
    services.TryAddSingleton<IPlatformClient>(provider =>
    {
      var factory = provider.GetRequiredService<IHttpClientFactory>();
      return new PlatformClient(
        () => factory.CreateClient(HttpClientName),
        provider.GetRequiredService<IOptions<PlatformClientOptions>>().Value,
        provider.GetRequiredService<TimeProvider>());
    });
    services.TryAddScoped<TenantContext>();
    services.TryAddScoped<ITenantContext>(provider => provider.GetRequiredService<TenantContext>());
    // The client applies its own timeout per request.
    return services.AddHttpClient(HttpClientName, http => http.Timeout = Timeout.InfiniteTimeSpan);
  }

  /// <summary>
  /// Resolves the customer for every request that reaches it. Put it after routing (and after
  /// <c>UseForwardedHeaders</c>), before authorization and the endpoints.
  /// </summary>
  public static IApplicationBuilder UseBrandKitTenant(this IApplicationBuilder app)
  {
    ArgumentNullException.ThrowIfNull(app);
    return app.UseMiddleware<TenantMiddleware>();
  }
}
