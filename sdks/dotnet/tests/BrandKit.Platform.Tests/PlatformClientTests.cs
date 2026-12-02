using System.Net;
using Microsoft.Extensions.Time.Testing;
using static BrandKit.Platform.Tests.ControlPlaneStub;

namespace BrandKit.Platform.Tests;

public sealed class PlatformClientTests : IDisposable
{
  private readonly ControlPlaneStub _stub = new();
  private readonly HttpClient _http;
  private readonly FakeTimeProvider _time = new(new DateTimeOffset(2026, 12, 5, 8, 0, 0, TimeSpan.Zero));
  private readonly PlatformClient _client;

  private static CancellationToken Ct => TestContext.Current.CancellationToken;

  public PlatformClientTests()
  {
    _http = new HttpClient(_stub);
    _client = Create();
  }

  private PlatformClient Create(int maxEntries = 10_000) => new(
    _http,
    new PlatformClientOptions { ControlPlaneUrl = new Uri("https://cp.example.com/"), Token = "bkst_tok_x_y", MaxEntries = maxEntries },
    _time);

  public void Dispose()
  {
    _http.Dispose();
    _stub.Dispose();
  }

  [Theory]
  [InlineData(" Pos.Acme.COM.:8443 ", "pos.acme.com")]
  [InlineData("pos.acme.com", "pos.acme.com")]
  [InlineData("pos.acme.com:", "pos.acme.com:")]
  public void NormalizeHost_lowercases_and_drops_port_and_trailing_dot(string input, string expected)
  {
    Assert.Equal(expected, PlatformClient.NormalizeHost(input));
  }

  [Fact]
  public void Options_are_validated()
  {
    Assert.Throws<InvalidOperationException>(() => new PlatformClient(_http, new PlatformClientOptions { Token = "t" }));
    Assert.Throws<InvalidOperationException>(() => new PlatformClient(_http, new PlatformClientOptions { ControlPlaneUrl = new Uri("https://cp") }));
    Assert.Throws<InvalidOperationException>(() => new PlatformClient(_http, new PlatformClientOptions { ControlPlaneUrl = new Uri("https://cp"), Token = "t", MaxEntries = 0 }));
  }

  [Fact]
  public async Task ResolveHost_asks_once_then_serves_the_answer_for_30_s()
  {
    _stub.Answers.Enqueue(Json(HttpStatusCode.OK, Resolution("acme"), "\"e1\""));
    var first = await _client.ResolveHostAsync("POS.acme.com:443", Ct);
    _time.Advance(TimeSpan.FromMilliseconds(29_999));
    var second = await _client.ResolveHostAsync("pos.acme.com", Ct);

    Assert.NotNull(first);
    Assert.Same(first, second);
    Assert.Equal("acme", first.Customer.Id);
    Assert.Equal("ACME", first.Customer.Name);
    Assert.True(first.IsActive);
    Assert.Equal(3, first.Plan.Limits["branches"]);
    Assert.Equal("acme", first.Brand.GetProperty("id").GetString());
    var request = Assert.Single(_stub.Requests);
    Assert.Equal("https://cp.example.com/v1/runtime/resolve?host=pos.acme.com", request.Url);
    Assert.Equal("Bearer bkst_tok_x_y", request.Authorization);
  }

  [Fact]
  public async Task ResolveHost_revalidates_with_If_None_Match_and_keeps_the_answer_on_304()
  {
    _stub.Answers.Enqueue(Json(HttpStatusCode.OK, Resolution("acme"), "\"e1\""));
    _stub.Answers.Enqueue(Status(HttpStatusCode.NotModified));
    var first = await _client.ResolveHostAsync("pos.acme.com", Ct);
    _time.Advance(TimeSpan.FromSeconds(30));
    Assert.Same(first, await _client.ResolveHostAsync("pos.acme.com", Ct));
    Assert.Equal("\"e1\"", _stub.Requests[1].IfNoneMatch);
    _time.Advance(TimeSpan.FromSeconds(10));
    await _client.ResolveHostAsync("pos.acme.com", Ct);
    Assert.Equal(2, _stub.Requests.Count);
  }

  [Fact]
  public async Task ResolveHost_caches_unknown_hosts_and_answers_empty_hosts_without_a_request()
  {
    _stub.Answers.Enqueue(Problem(HttpStatusCode.NotFound, PlatformErrorCode.CustomerNotFound));
    Assert.Null(await _client.ResolveHostAsync("nobody.example.com", Ct));
    Assert.Null(await _client.ResolveHostAsync("nobody.example.com", Ct));
    Assert.Null(await _client.ResolveHostAsync("  ", Ct));
    Assert.Single(_stub.Requests);
  }

  [Fact]
  public async Task ResolveHost_serves_the_last_answer_for_10_minutes_while_the_control_plane_fails()
  {
    _stub.Answers.Enqueue(Json(HttpStatusCode.OK, Resolution("acme"), "\"e1\""));
    var first = await _client.ResolveHostAsync("pos.acme.com", Ct);
    _time.Advance(TimeSpan.FromSeconds(30));
    _stub.Answers.Enqueue(Problem(HttpStatusCode.InternalServerError, PlatformErrorCode.Internal));
    Assert.Same(first, await _client.ResolveHostAsync("pos.acme.com", Ct));
    _time.Advance(TimeSpan.FromMinutes(1));
    _stub.Answers.Enqueue(Fail());
    Assert.Same(first, await _client.ResolveHostAsync("pos.acme.com", Ct));
    _time.Advance(TimeSpan.FromMinutes(10));
    _stub.Answers.Enqueue(Problem(HttpStatusCode.ServiceUnavailable, PlatformErrorCode.Internal, retryAfter: 7));

    var error = await Assert.ThrowsAsync<PlatformException>(() => _client.ResolveHostAsync("pos.acme.com", Ct));
    Assert.Equal(503, error.StatusCode);
    Assert.Equal(PlatformErrorCode.Internal, error.Code);
    Assert.Equal(TimeSpan.FromSeconds(7), error.RetryAfter);
    Assert.Equal("/v1/runtime/resolve answered 503: failed with BK_P_INTERNAL", error.Message);
  }

  [Fact]
  public async Task ResolveHost_reports_an_unreachable_control_plane_without_a_cached_answer()
  {
    _stub.Answers.Enqueue(Fail());
    var error = await Assert.ThrowsAsync<PlatformException>(() => _client.ResolveHostAsync("pos.acme.com", Ct));
    Assert.Equal(0, error.StatusCode);
    Assert.Null(error.Code);
    Assert.Equal("The control plane could not be reached (/v1/runtime/resolve).", error.Message);
  }

  [Theory]
  [InlineData(HttpStatusCode.Unauthorized, PlatformErrorCode.Unauthenticated)]
  [InlineData(HttpStatusCode.Forbidden, PlatformErrorCode.Forbidden)]
  public async Task ResolveHost_never_hides_401_or_403_behind_the_cache(HttpStatusCode status, string code)
  {
    _stub.Answers.Enqueue(Json(HttpStatusCode.OK, Resolution("acme")));
    await _client.ResolveHostAsync("pos.acme.com", Ct);
    _time.Advance(TimeSpan.FromSeconds(30));
    _stub.Answers.Enqueue(Problem(status, code));
    var error = await Assert.ThrowsAsync<PlatformException>(() => _client.ResolveHostAsync("pos.acme.com", Ct));
    Assert.Equal((int)status, error.StatusCode);
    Assert.Equal(code, error.Code);
  }

  [Fact]
  public async Task Concurrent_calls_share_one_request()
  {
    _stub.Gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
    _stub.Answers.Enqueue(Json(HttpStatusCode.OK, Resolution("acme")));
    var a = _client.ResolveHostAsync("pos.acme.com", Ct);
    var b = _client.ResolveHostAsync("POS.acme.com", Ct);
    _stub.Gate.SetResult();
    Assert.Same(await a, await b);
    Assert.Single(_stub.Requests);
  }

  [Fact]
  public async Task A_cancelled_caller_does_not_cancel_the_shared_request()
  {
    _stub.Gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
    _stub.Answers.Enqueue(Json(HttpStatusCode.OK, Resolution("acme")));
    using var cancel = new CancellationTokenSource();
    var cancelled = _client.ResolveHostAsync("pos.acme.com", cancel.Token);
    var other = _client.ResolveHostAsync("pos.acme.com", Ct);
    await cancel.CancelAsync();
    await Assert.ThrowsAnyAsync<OperationCanceledException>(() => cancelled);
    _stub.Gate.SetResult();
    Assert.Equal("acme", (await other)?.Customer.Id);
  }

  [Fact]
  public async Task ResolveHost_fills_the_by_ID_entry_so_GetCustomer_costs_no_request()
  {
    _stub.Answers.Enqueue(Json(HttpStatusCode.OK, Resolution("acme")));
    var resolved = await _client.ResolveHostAsync("pos.acme.com", Ct);
    Assert.Same(resolved, await _client.GetCustomerAsync("acme", Ct));
    Assert.Single(_stub.Requests);
  }

  [Fact]
  public async Task Keeps_at_most_MaxEntries_answers()
  {
    var client = Create(maxEntries: 2);
    for (var i = 0; i < 4; i++) _stub.Answers.Enqueue(Problem(HttpStatusCode.NotFound, PlatformErrorCode.CustomerNotFound));
    await client.ResolveHostAsync("a.example.com", Ct);
    await client.ResolveHostAsync("b.example.com", Ct);
    await client.ResolveHostAsync("c.example.com", Ct);
    await client.ResolveHostAsync("a.example.com", Ct); // evicted: asked again
    Assert.Equal(4, _stub.Requests.Count);
  }

  [Fact]
  public async Task Handles_errors_that_are_not_problem_documents_and_unreadable_bodies()
  {
    _stub.Answers.Enqueue(() => new HttpResponseMessage(HttpStatusCode.BadGateway) { Content = new StringContent("<html>bad gateway</html>") });
    var error = await Assert.ThrowsAsync<PlatformException>(() => _client.ResolveHostAsync("pos.acme.com", Ct));
    Assert.Equal(502, error.StatusCode);
    Assert.Null(error.Code);
    Assert.Null(error.RetryAfter);
    Assert.Equal("/v1/runtime/resolve answered 502", error.Message);

    _stub.Answers.Enqueue(() => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("null") });
    error = await Assert.ThrowsAsync<PlatformException>(() => _client.ResolveHostAsync("other.example.com", Ct));
    Assert.Equal("/v1/runtime/resolve answered with an unreadable body.", error.Message);
  }

  [Fact]
  public async Task GetCustomer_encodes_the_ID_and_returns_null_when_out_of_reach()
  {
    _stub.Answers.Enqueue(Problem(HttpStatusCode.NotFound, PlatformErrorCode.CustomerNotFound));
    Assert.Null(await _client.GetCustomerAsync("a/b", Ct));
    Assert.Equal("https://cp.example.com/v1/runtime/customers/a%2Fb", _stub.Requests[0].Url);
  }

  [Fact]
  public async Task GetConnection_reuses_the_connection_for_5_minutes_then_asks_again()
  {
    _stub.Answers.Enqueue(Json(HttpStatusCode.OK, Connection("acme", 1)));
    _stub.Answers.Enqueue(Json(HttpStatusCode.OK, Connection("acme", 2)));
    Assert.Equal(1, (await _client.GetConnectionAsync("acme", Ct)).ConnectionVersion);
    _time.Advance(TimeSpan.FromMinutes(5) - TimeSpan.FromMilliseconds(1));
    Assert.Equal(1, (await _client.GetConnectionAsync("acme", Ct)).ConnectionVersion);
    _time.Advance(TimeSpan.FromMilliseconds(1));
    var second = await _client.GetConnectionAsync("acme", Ct);
    Assert.Equal(2, second.ConnectionVersion);
    Assert.Equal("postgres", second.Engine);
    Assert.All(_stub.Requests, request => Assert.Equal("https://cp.example.com/v1/runtime/customers/acme/connection", request.Url));
    Assert.Equal(2, _stub.Requests.Count);
  }

  [Fact]
  public async Task GetConnection_keeps_the_last_connection_while_the_control_plane_is_down_or_busy()
  {
    _stub.Answers.Enqueue(Json(HttpStatusCode.OK, Connection("acme", 1)));
    await _client.GetConnectionAsync("acme", Ct);
    _time.Advance(TimeSpan.FromMinutes(5));
    _stub.Answers.Enqueue(Problem(HttpStatusCode.TooManyRequests, PlatformErrorCode.RateLimited, retryAfter: 2));
    Assert.Equal(1, (await _client.GetConnectionAsync("acme", Ct)).ConnectionVersion);
    _stub.Answers.Enqueue(Fail());
    Assert.Equal(1, (await _client.GetConnectionAsync("acme", Ct)).ConnectionVersion);
    _time.Advance(TimeSpan.FromMinutes(10));
    _stub.Answers.Enqueue(Fail());
    var error = await Assert.ThrowsAsync<PlatformException>(() => _client.GetConnectionAsync("acme", Ct));
    Assert.Equal(0, error.StatusCode);
  }

  [Fact]
  public async Task GetConnection_drops_the_connection_when_the_customer_is_no_longer_active()
  {
    _stub.Answers.Enqueue(Json(HttpStatusCode.OK, Connection("acme", 1)));
    var connection = await _client.GetConnectionAsync("acme", Ct);
    Assert.DoesNotContain("secret", connection.ToString(), StringComparison.Ordinal);
    _time.Advance(TimeSpan.FromMinutes(5));
    _stub.Answers.Enqueue(Problem(HttpStatusCode.Conflict, PlatformErrorCode.CustomerNotActive));
    var error = await Assert.ThrowsAsync<PlatformException>(() => _client.GetConnectionAsync("acme", Ct));
    Assert.Equal(409, error.StatusCode);
    Assert.Equal(PlatformErrorCode.CustomerNotActive, error.Code);
    Assert.DoesNotContain("secret", error.Message, StringComparison.Ordinal);
    _stub.Answers.Enqueue(Fail());
    Assert.Equal(0, (await Assert.ThrowsAsync<PlatformException>(() => _client.GetConnectionAsync("acme", Ct))).StatusCode);
  }

  [Fact]
  public async Task Heartbeat_posts_the_release_and_health()
  {
    _stub.Answers.Enqueue(Status(HttpStatusCode.NoContent));
    await _client.HeartbeatAsync(new Heartbeat("1.4.0", "ok"), Ct);
    var request = Assert.Single(_stub.Requests);
    Assert.Equal(HttpMethod.Post, request.Method);
    Assert.Equal("https://cp.example.com/v1/runtime/heartbeat", request.Url);
    Assert.Equal("""{"release":"1.4.0","health":"ok"}""", request.Body);

    _stub.Answers.Enqueue(Problem(HttpStatusCode.UnprocessableEntity, PlatformErrorCode.Validation));
    var error = await Assert.ThrowsAsync<PlatformException>(() => _client.HeartbeatAsync(new Heartbeat("", "ok", "disk"), Ct));
    Assert.Equal(422, error.StatusCode);
    Assert.Equal("""{"release":"","health":"ok","details":"disk"}""", _stub.Requests[1].Body);
  }

  [Fact]
  public async Task Invalidate_forgets_one_customers_answers_or_all()
  {
    _stub.Answers.Enqueue(Json(HttpStatusCode.OK, Resolution("acme")));
    _stub.Answers.Enqueue(Json(HttpStatusCode.OK, Connection("acme", 1)));
    _stub.Answers.Enqueue(Json(HttpStatusCode.OK, Resolution("other")));
    await _client.ResolveHostAsync("pos.acme.com", Ct);
    await _client.GetConnectionAsync("acme", Ct);
    await _client.GetCustomerAsync("other", Ct);
    _client.Invalidate("acme");
    _stub.Answers.Enqueue(Json(HttpStatusCode.OK, Resolution("acme")));
    _stub.Answers.Enqueue(Json(HttpStatusCode.OK, Connection("acme", 1)));
    await _client.ResolveHostAsync("pos.acme.com", Ct);
    await _client.GetConnectionAsync("acme", Ct);
    await _client.GetCustomerAsync("other", Ct); // still cached
    Assert.Equal(5, _stub.Requests.Count);
    _client.Invalidate();
    _stub.Answers.Enqueue(Json(HttpStatusCode.OK, Resolution("other")));
    await _client.GetCustomerAsync("other", Ct);
    Assert.Equal(6, _stub.Requests.Count);
  }

  [Fact]
  public void Resolution_guards_throw_typed_errors()
  {
    var resolution = new Resolution(
      new ResolvedCustomer("acme", "Acme", CustomerStatus.Suspended, "shared"),
      default,
      ["kitchen"],
      new ResolvedPlan("pln_1", new Dictionary<string, double>()));
    Assert.False(resolution.IsActive);
    Assert.Equal("Customer acme is suspended, not active.", Assert.Throws<CustomerNotActiveException>(resolution.RequireActive).Message);
    resolution.RequireModule("kitchen");
    var missing = Assert.Throws<ModuleNotEnabledException>(() => resolution.RequireModule("delivery"));
    Assert.Equal(("acme", "delivery"), (missing.CustomerId, missing.Module));
  }
}
