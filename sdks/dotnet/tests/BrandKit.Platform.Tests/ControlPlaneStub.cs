using System.Net;
using System.Text;
using System.Text.Json;

namespace BrandKit.Platform.Tests;

/// <summary>A fake control plane: answers from a queue or a router and records every request.</summary>
internal sealed class ControlPlaneStub : HttpMessageHandler
{
  private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);

  public Queue<Func<HttpResponseMessage>> Answers { get; } = new();

  public Func<HttpRequestMessage, HttpResponseMessage>? Router { get; set; }

  public List<(HttpMethod Method, string Url, string? IfNoneMatch, string? Authorization, string? Body)> Requests { get; } = [];

  public TaskCompletionSource? Gate { get; set; }

  protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
  {
    var body = request.Content is null ? null : await request.Content.ReadAsStringAsync(cancellationToken);
    lock (Requests)
    {
      Requests.Add((
        request.Method,
        request.RequestUri!.ToString(),
        request.Headers.TryGetValues("If-None-Match", out var etag) ? etag.Single() : null,
        request.Headers.Authorization?.ToString(),
        body));
    }
    if (Gate is { } gate) await gate.Task;
    if (Router is { } router) return router(request);
    if (!Answers.TryDequeue(out var next)) throw new HttpRequestException("no answer queued");
    return next();
  }

  public static Func<HttpResponseMessage> Json(HttpStatusCode status, object body, string? etag = null, int? retryAfter = null) => () =>
  {
    var response = new HttpResponseMessage(status)
    {
      Content = new StringContent(JsonSerializer.Serialize(body, WebJson), Encoding.UTF8, "application/json"),
    };
    if (etag is not null) response.Headers.ETag = new System.Net.Http.Headers.EntityTagHeaderValue(etag);
    if (retryAfter is { } seconds) response.Headers.RetryAfter = new System.Net.Http.Headers.RetryConditionHeaderValue(TimeSpan.FromSeconds(seconds));
    return response;
  };

  public static Func<HttpResponseMessage> Problem(HttpStatusCode status, string code, int? retryAfter = null) =>
    Json(status, new { code, detail = $"failed with {code}" }, retryAfter: retryAfter);

  public static Func<HttpResponseMessage> Status(HttpStatusCode status) => () => new HttpResponseMessage(status);

  public static Func<HttpResponseMessage> Fail() => () => throw new HttpRequestException("connection refused");

  public static object Resolution(string id, string status = "active", params string[] modules) => new
  {
    customer = new { id, name = id.ToUpperInvariant(), status, hosting = "shared" },
    brand = new { id, company = new { name = id } },
    modules = modules.Length == 0 ? ["kitchen"] : modules,
    plan = new { id = "pln_1", limits = new Dictionary<string, int> { ["branches"] = 3 } },
  };

  public static object Connection(string id, int version) => new
  {
    engine = "postgres",
    connectionString = $"postgres://bk_{id}_app:secret-{version}@db.internal/bk_{id}",
    connectionVersion = version,
  };
}
