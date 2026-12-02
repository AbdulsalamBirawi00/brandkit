using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace BrandKit.Platform.EntityFrameworkCore;

/// <summary>Registers a <see cref="DbContext"/> on the request's customer database.</summary>
public static class TenantDbContextServiceCollectionExtensions
{
  /// <summary>
  /// Registers <typeparamref name="TContext"/> as scoped, built for the request's customer from
  /// its <see cref="RuntimeConnection"/>, and makes the tenant middleware load that connection
  /// before the endpoint runs. Each customer has its own database; nothing is shared between them.
  /// <code>
  /// services.AddTenantDbContext&lt;AppDb&gt;((connection, db) =&gt;
  ///   db.UseNpgsql(connection.ToAdoNetConnectionString()));   // or UseSqlServer(connection.ConnectionString)
  /// </code>
  /// ADO.NET pools by connection string, so a password rotation (new
  /// <see cref="RuntimeConnection.ConnectionVersion"/>) opens a new pool by itself.
  /// </summary>
  public static IServiceCollection AddTenantDbContext<TContext>(
    this IServiceCollection services,
    Action<RuntimeConnection, DbContextOptionsBuilder<TContext>> configure)
    where TContext : DbContext
  {
    ArgumentNullException.ThrowIfNull(services);
    ArgumentNullException.ThrowIfNull(configure);
    services.AddOptions<BrandKitTenantOptions>().Configure(options => options.LoadConnection = true);
    services.TryAddScoped(provider =>
    {
      var builder = new DbContextOptionsBuilder<TContext>();
      configure(provider.GetRequiredService<ITenantContext>().Connection, builder);
      return builder.Options;
    });
    services.TryAddScoped<TContext>();
    return services;
  }
}
