using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using BrandKit.Platform.EntityFrameworkCore;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using static BrandKit.Platform.Tests.ControlPlaneStub;

namespace BrandKit.Platform.Tests;

public sealed class Note
{
  public int Id { get; set; }
  public string Text { get; set; } = "";
}

public sealed class AppDb(DbContextOptions<AppDb> options) : DbContext(options)
{
  public DbSet<Note> Notes => Set<Note>();
}

public sealed class TenantMiddlewareTests : IAsyncDisposable
{
  private readonly ControlPlaneStub _stub = new();
  private WebApplication? _app;

  private static CancellationToken Ct => TestContext.Current.CancellationToken;

  /// <summary>
  /// The control plane knows acme (active, kitchen) on pos.acme.com, globex (active, kitchen +
  /// delivery) on pos.globex.com and initech (suspended) on pos.initech.com.
  /// </summary>
  private static HttpResponseMessage Route(HttpRequestMessage request)
  {
    var url = request.RequestUri!.PathAndQuery;
    return url switch
    {
      "/v1/runtime/resolve?host=pos.acme.com" or "/v1/runtime/customers/acme" => Json(HttpStatusCode.OK, Resolution("acme"))(),
      "/v1/runtime/resolve?host=pos.globex.com" => Json(HttpStatusCode.OK, Resolution("globex", "active", "kitchen", "delivery"))(),
      "/v1/runtime/resolve?host=pos.initech.com" => Json(HttpStatusCode.OK, Resolution("initech", "suspended"))(),
      "/v1/runtime/resolve?host=down.example.com" => throw new HttpRequestException("connection refused"),
      "/v1/runtime/customers/acme/connection" => Json(HttpStatusCode.OK, Connection("acme", 1))(),
      "/v1/runtime/customers/globex/connection" => Json(HttpStatusCode.OK, Connection("globex", 4))(),
      _ => Problem(HttpStatusCode.NotFound, PlatformErrorCode.CustomerNotFound)(),
    };
  }

  private async Task<HttpClient> Start(
    Action<BrandKitTenantOptions>? tenant = null,
    Action<IServiceCollection>? services = null,
    Action<WebApplication>? endpoints = null)
  {
    _stub.Router ??= Route;
    var builder = WebApplication.CreateBuilder();
    builder.WebHost.UseTestServer();
    builder.Logging.ClearProviders();
    builder.Services
      .AddBrandKitPlatform(
        client =>
        {
          client.ControlPlaneUrl = new Uri("https://cp.example.com");
          client.Token = "bkst_tok_x_y";
        },
        tenant)
      .ConfigurePrimaryHttpMessageHandler(() => _stub);
    services?.Invoke(builder.Services);
    _app = builder.Build();
    _app.UseRouting();
    _app.UseBrandKitTenant();
    _app.MapGet("/whoami", (ITenantContext t) => new { t.CustomerId, Kitchen = t.HasModule("kitchen") });
    _app.MapGet("/status", (ITenantContext t) => t.Resolution.Customer.Status);
    _app.MapGet("/delivery", [RequireModule("delivery")] () => "deliveries");
    _app.MapGet("/both", () => "both").RequireModule("kitchen", "delivery");
    _app.MapGet("/health", () => "ok").WithoutTenant();
    _app.MapGet("/connection", async (ITenantContext t) => (await t.GetConnectionAsync()).ConnectionVersion);
    _app.MapGet("/unloaded", (ITenantContext t) => t.Connection.ConnectionVersion);
    endpoints?.Invoke(_app);
    await _app.StartAsync(Ct);
    return _app.GetTestClient();
  }

  private static async Task<HttpResponseMessage> Get(HttpClient http, string path, string host = "pos.acme.com")
  {
    using var request = new HttpRequestMessage(HttpMethod.Get, path);
    request.Headers.Host = host;
    return await http.SendAsync(request, Ct);
  }

  private static async Task<JsonElement> ProblemOf(HttpResponseMessage response)
  {
    Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    return await response.Content.ReadFromJsonAsync<JsonElement>(Ct);
  }

  public async ValueTask DisposeAsync()
  {
    if (_app is not null) await _app.DisposeAsync();
    _stub.Dispose();
  }

  [Fact]
  public async Task Resolves_the_customer_by_host_and_fills_the_tenant_context()
  {
    var http = await Start();
    var acme = await (await Get(http, "/whoami", "POS.acme.com:8443")).Content.ReadFromJsonAsync<JsonElement>(Ct);
    Assert.Equal("acme", acme.GetProperty("customerId").GetString());
    Assert.True(acme.GetProperty("kitchen").GetBoolean());
    var globex = await (await Get(http, "/whoami", "pos.globex.com")).Content.ReadFromJsonAsync<JsonElement>(Ct);
    Assert.Equal("globex", globex.GetProperty("customerId").GetString());
    // Cached: the second acme request costs no control plane call.
    await Get(http, "/whoami");
    Assert.Equal(2, _stub.Requests.Count);
  }

  [Fact]
  public async Task Unknown_hosts_get_404()
  {
    var http = await Start();
    var response = await Get(http, "/whoami", "nobody.example.com");
    Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    Assert.Equal(PlatformErrorCode.CustomerNotFound, (await ProblemOf(response)).GetProperty("code").GetString());
  }

  [Fact]
  public async Task Customers_that_are_not_active_get_403_unless_allowed()
  {
    var http = await Start();
    var response = await Get(http, "/whoami", "pos.initech.com");
    Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    var problem = await ProblemOf(response);
    Assert.Equal(PlatformErrorCode.CustomerNotActive, problem.GetProperty("code").GetString());
    Assert.Equal("suspended", problem.GetProperty("status").GetString());
  }

  [Fact]
  public async Task RequireActive_false_lets_the_app_show_its_own_suspended_page()
  {
    var http = await Start(tenant => tenant.RequireActive = false);
    Assert.Equal("suspended", await (await Get(http, "/status", "pos.initech.com")).Content.ReadAsStringAsync(Ct));
  }

  [Fact]
  public async Task RequireModule_guards_attributes_and_conventions()
  {
    var http = await Start();
    var denied = await Get(http, "/delivery");
    Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
    var problem = await ProblemOf(denied);
    Assert.Equal(PlatformErrorCode.Forbidden, problem.GetProperty("code").GetString());
    Assert.Equal("delivery", problem.GetProperty("module").GetString());
    Assert.Equal(HttpStatusCode.Forbidden, (await Get(http, "/both")).StatusCode);

    Assert.Equal("deliveries", await (await Get(http, "/delivery", "pos.globex.com")).Content.ReadAsStringAsync(Ct));
    Assert.Equal("both", await (await Get(http, "/both", "pos.globex.com")).Content.ReadAsStringAsync(Ct));
  }

  [Fact]
  public async Task WithoutTenant_endpoints_skip_resolution()
  {
    var http = await Start();
    var response = await Get(http, "/health", "anything.example.com");
    Assert.Equal("ok", await response.Content.ReadAsStringAsync(Ct));
    Assert.Empty(_stub.Requests);
  }

  [Fact]
  public async Task An_unreachable_control_plane_gives_503_with_Retry_After()
  {
    var http = await Start();
    var response = await Get(http, "/whoami", "down.example.com");
    Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
    Assert.Equal(TimeSpan.FromSeconds(5), response.Headers.RetryAfter?.Delta);
    Assert.Equal(PlatformErrorCode.Internal, (await ProblemOf(response)).GetProperty("code").GetString());
  }

  [Fact]
  public async Task Connections_load_on_demand_or_fail_clearly_when_not_loaded()
  {
    var http = await Start();
    Assert.Equal("1", await (await Get(http, "/connection")).Content.ReadAsStringAsync(Ct));
    var error = await Assert.ThrowsAsync<InvalidOperationException>(() => Get(http, "/unloaded"));
    Assert.Contains("GetConnectionAsync", error.Message, StringComparison.Ordinal);
  }

  [Fact]
  public async Task Dedicated_mode_uses_the_fixed_customer_and_the_bundle_database()
  {
    var http = await Start(tenant =>
    {
      tenant.CustomerId = "acme";
      tenant.DatabaseUrl = "postgres://bk_acme_app:pw@10.0.0.9/bk_acme";
      tenant.LoadConnection = true;
    });
    var whoami = await (await Get(http, "/whoami", "any.host.example")).Content.ReadFromJsonAsync<JsonElement>(Ct);
    Assert.Equal("acme", whoami.GetProperty("customerId").GetString());
    Assert.Equal("0", await (await Get(http, "/unloaded", "any.host.example")).Content.ReadAsStringAsync(Ct));
    // Only the resolution came from the control plane, never the connection.
    Assert.Equal(["https://cp.example.com/v1/runtime/customers/acme"], _stub.Requests.Select(request => request.Url));
  }

  [Fact]
  public async Task Connection_failures_while_loading_give_403_or_503()
  {
    _stub.Router = request => request.RequestUri!.AbsolutePath switch
    {
      "/v1/runtime/customers/acme/connection" => Problem(HttpStatusCode.Conflict, PlatformErrorCode.CustomerNotActive)(),
      "/v1/runtime/customers/globex/connection" => Problem(HttpStatusCode.ServiceUnavailable, PlatformErrorCode.Internal, retryAfter: 9)(),
      _ => Route(request),
    };
    var http = await Start(tenant => tenant.LoadConnection = true);
    var notActive = await Get(http, "/whoami");
    Assert.Equal(HttpStatusCode.Forbidden, notActive.StatusCode);
    Assert.Equal(PlatformErrorCode.CustomerNotActive, (await ProblemOf(notActive)).GetProperty("code").GetString());
    var down = await Get(http, "/whoami", "pos.globex.com");
    Assert.Equal(HttpStatusCode.ServiceUnavailable, down.StatusCode);
    Assert.Equal(TimeSpan.FromSeconds(9), down.Headers.RetryAfter?.Delta);
  }

  [Fact]
  public async Task AddTenantDbContext_gives_each_customer_its_own_database()
  {
    var http = await Start(
      services: services => services.AddTenantDbContext<AppDb>((connection, db) =>
        db.UseInMemoryDatabase(connection.ToAdoNetConnectionString())),
      endpoints: app =>
      {
        app.MapPost("/notes", async (AppDb db, Note note) =>
        {
          db.Notes.Add(note);
          await db.SaveChangesAsync();
          return Results.NoContent();
        });
        app.MapGet("/notes", (AppDb db) => db.Notes.OrderBy(note => note.Id).Select(note => note.Text).ToList());
      });

    using var acmeNote = new HttpRequestMessage(HttpMethod.Post, "/notes") { Content = JsonContent.Create(new { text = "acme only" }) };
    acmeNote.Headers.Host = "pos.acme.com";
    Assert.Equal(HttpStatusCode.NoContent, (await http.SendAsync(acmeNote, Ct)).StatusCode);

    var acme = await (await Get(http, "/notes")).Content.ReadFromJsonAsync<List<string>>(Ct);
    var globex = await (await Get(http, "/notes", "pos.globex.com")).Content.ReadFromJsonAsync<List<string>>(Ct);
    Assert.Equal(["acme only"], acme!);
    Assert.Empty(globex!);
  }
}
