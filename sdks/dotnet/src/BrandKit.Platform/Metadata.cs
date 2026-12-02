using Microsoft.AspNetCore.Builder;

namespace BrandKit.Platform;

/// <summary>
/// The endpoint (MVC action, controller or minimal API handler) needs this module. Requests for
/// customers without it get <c>403</c> before the endpoint runs. Repeat it to need several modules.
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true, Inherited = true)]
public sealed class RequireModuleAttribute(string module) : Attribute
{
  /// <summary>The module key, e.g. <c>delivery</c>.</summary>
  public string Module { get; } = module;
}

/// <summary>
/// The endpoint runs without a customer (health checks, webhooks from the control plane): the
/// tenant middleware skips it.
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = false, Inherited = true)]
public sealed class WithoutTenantAttribute : Attribute;

/// <summary>Endpoint conventions for minimal APIs.</summary>
public static class TenantEndpointConventionBuilderExtensions
{
  /// <summary>The endpoint needs every one of <paramref name="modules"/>.</summary>
  public static TBuilder RequireModule<TBuilder>(this TBuilder builder, params string[] modules)
    where TBuilder : IEndpointConventionBuilder
  {
    ArgumentNullException.ThrowIfNull(builder);
    ArgumentNullException.ThrowIfNull(modules);
    builder.Add(endpoint =>
    {
      foreach (var module in modules) endpoint.Metadata.Add(new RequireModuleAttribute(module));
    });
    return builder;
  }

  /// <summary>The endpoint runs without a customer.</summary>
  public static TBuilder WithoutTenant<TBuilder>(this TBuilder builder)
    where TBuilder : IEndpointConventionBuilder
  {
    ArgumentNullException.ThrowIfNull(builder);
    builder.Add(endpoint => endpoint.Metadata.Add(new WithoutTenantAttribute()));
    return builder;
  }
}
