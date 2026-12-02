using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

namespace BrandKit.Platform;

/// <summary>
/// Runtime API client (P8-15; same behaviour as <c>@brandkit/platform</c>).
/// <list type="bullet">
/// <item><see cref="ResolveHostAsync"/> / <see cref="GetCustomerAsync"/>: fresh for 30 s, then
/// revalidated with <c>If-None-Match</c>; while the control plane fails the last answer is served
/// for 10 more minutes. Unknown customers (<c>404</c>) are cached as <c>null</c>. <c>401</c>/<c>403</c>
/// are never hidden behind the cache.</item>
/// <item><see cref="GetConnectionAsync"/>: reused for 5 minutes, less than the 10 minutes an old
/// password stays valid after a rotation. Kept for 10 more minutes while the control plane is down
/// or busy (network error, <c>429</c>, <c>5xx</c>); any other failure drops it at once.</item>
/// <item>Concurrent calls for the same key share one request.</item>
/// </list>
/// Register it as a singleton (<c>AddBrandKitPlatform</c> does): the cache is per instance.
/// </summary>
public sealed class PlatformClient : IPlatformClient
{
  private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

  private readonly Func<HttpClient> _http;
  private readonly PlatformClientOptions _options;
  private readonly TimeProvider _time;
  private readonly string _base;
  private readonly object _gate = new();
  private readonly LruCache<Entry<Resolution?>> _resolutions;
  private readonly LruCache<Entry<RuntimeConnection>> _connections;
  private readonly Dictionary<string, Task> _inflight = new(StringComparer.Ordinal);

  private sealed record Entry<T>(T Value, string? ETag, DateTimeOffset FetchedAt);

  /// <summary>Creates a client on <paramref name="httpClient"/> (for use without DI).</summary>
  public PlatformClient(HttpClient httpClient, PlatformClientOptions options, TimeProvider? timeProvider = null)
    : this(() => httpClient, options, timeProvider)
  {
    ArgumentNullException.ThrowIfNull(httpClient);
  }

  internal PlatformClient(Func<HttpClient> httpClient, PlatformClientOptions options, TimeProvider? timeProvider)
  {
    ArgumentNullException.ThrowIfNull(options);
    options.Validate();
    _http = httpClient;
    _options = options;
    _time = timeProvider ?? TimeProvider.System;
    _base = options.ControlPlaneUrl!.AbsoluteUri.TrimEnd('/');
    _resolutions = new LruCache<Entry<Resolution?>>(options.MaxEntries);
    _connections = new LruCache<Entry<RuntimeConnection>>(options.MaxEntries);
  }

  /// <summary><c>Pos.Acme.com.:443</c> → <c>pos.acme.com</c>.</summary>
  public static string NormalizeHost(string hostname)
  {
    ArgumentNullException.ThrowIfNull(hostname);
    var host = hostname.Trim().ToLowerInvariant();
    var colon = host.LastIndexOf(':');
    if (colon >= 0 && colon < host.Length - 1 && host[(colon + 1)..].All(char.IsAsciiDigit)) host = host[..colon];
    return host.TrimEnd('.');
  }

  /// <inheritdoc />
  public Task<Resolution?> ResolveHostAsync(string hostname, CancellationToken cancellationToken = default)
  {
    var host = NormalizeHost(hostname);
    if (host.Length == 0) return Task.FromResult<Resolution?>(null);
    return ResolutionAsync($"host:{host}", $"/v1/runtime/resolve?host={Uri.EscapeDataString(host)}", cancellationToken);
  }

  /// <inheritdoc />
  public Task<Resolution?> GetCustomerAsync(string customerId, CancellationToken cancellationToken = default)
  {
    ArgumentException.ThrowIfNullOrEmpty(customerId);
    return ResolutionAsync($"id:{customerId}", $"/v1/runtime/customers/{Uri.EscapeDataString(customerId)}", cancellationToken);
  }

  /// <inheritdoc />
  public Task<RuntimeConnection> GetConnectionAsync(string customerId, CancellationToken cancellationToken = default)
  {
    ArgumentException.ThrowIfNullOrEmpty(customerId);
    Entry<RuntimeConnection>? cached;
    lock (_gate)
    {
      cached = _connections.TryGet(customerId, out var entry) ? entry : null;
    }
    if (cached is not null && Age(cached) < _options.ConnectionTtl) return Task.FromResult(cached.Value);

    return Once($"connection:{customerId}", async () =>
    {
      var path = $"/v1/runtime/customers/{Uri.EscapeDataString(customerId)}/connection";
      bool Stale() => cached is not null && Age(cached) < _options.ConnectionTtl + _options.StaleIfError;
      HttpResponseMessage response;
      try
      {
        response = await SendAsync(HttpMethod.Get, path).ConfigureAwait(false);
      }
      catch (PlatformException) when (Stale())
      {
        return cached!.Value;
      }
      using (response)
      {
        if (!response.IsSuccessStatusCode)
        {
          var error = await FailureAsync(response, path).ConfigureAwait(false);
          if ((error.StatusCode == 429 || error.StatusCode >= 500) && Stale()) return cached!.Value;
          lock (_gate)
          {
            _connections.Remove(customerId);
          }
          throw error;
        }
        var value = await ReadAsync<RuntimeConnection>(response, path).ConfigureAwait(false);
        lock (_gate)
        {
          _connections.Set(customerId, new Entry<RuntimeConnection>(value, null, _time.GetUtcNow()));
        }
        return value;
      }
    }).WaitAsync(cancellationToken);
  }

  /// <inheritdoc />
  public async Task HeartbeatAsync(Heartbeat heartbeat, CancellationToken cancellationToken = default)
  {
    ArgumentNullException.ThrowIfNull(heartbeat);
    const string Path = "/v1/runtime/heartbeat";
    var body = new Dictionary<string, string>(StringComparer.Ordinal)
    {
      ["release"] = heartbeat.Release,
      ["health"] = heartbeat.Health,
    };
    if (heartbeat.Details is not null) body["details"] = heartbeat.Details;
    using var response = await SendAsync(HttpMethod.Post, Path, content: JsonContent.Create(body, options: Json), cancellationToken: cancellationToken)
      .ConfigureAwait(false);
    if (!response.IsSuccessStatusCode) throw await FailureAsync(response, Path).ConfigureAwait(false);
  }

  /// <inheritdoc />
  public void Invalidate(string? customerId = null)
  {
    lock (_gate)
    {
      if (customerId is null)
      {
        _resolutions.Clear();
        _connections.Clear();
        return;
      }
      _connections.Remove(customerId);
      _resolutions.RemoveWhere((key, entry) =>
        key == $"id:{customerId}" || entry.Value?.Customer.Id == customerId);
    }
  }

  private TimeSpan Age<T>(Entry<T> entry) => _time.GetUtcNow() - entry.FetchedAt;

  private Task<Resolution?> ResolutionAsync(string key, string path, CancellationToken cancellationToken)
  {
    Entry<Resolution?>? cached;
    lock (_gate)
    {
      cached = _resolutions.TryGet(key, out var entry) ? entry : null;
    }
    if (cached is not null && Age(cached) < _options.Fresh) return Task.FromResult(cached.Value);

    return Once(key, async () =>
    {
      bool Stale() => cached is not null && Age(cached) < _options.Fresh + _options.StaleIfError;
      HttpResponseMessage response;
      try
      {
        response = await SendAsync(HttpMethod.Get, path, cached?.ETag).ConfigureAwait(false);
      }
      catch (PlatformException) when (Stale())
      {
        return cached!.Value;
      }
      using (response)
      {
        if (response.StatusCode == HttpStatusCode.NotModified && cached is not null)
        {
          lock (_gate)
          {
            _resolutions.Set(key, cached with { FetchedAt = _time.GetUtcNow() });
          }
          return cached.Value;
        }
        if (response.IsSuccessStatusCode)
        {
          var value = await ReadAsync<Resolution>(response, path).ConfigureAwait(false);
          var entry = new Entry<Resolution?>(value, response.Headers.ETag?.ToString(), _time.GetUtcNow());
          lock (_gate)
          {
            _resolutions.Set(key, entry);
            // The same answer by ID: asking for the customer next costs no request.
            if (key.StartsWith("host:", StringComparison.Ordinal)) _resolutions.Set($"id:{value.Customer.Id}", entry);
          }
          return value;
        }
        var error = await FailureAsync(response, path).ConfigureAwait(false);
        if (error.Code == PlatformErrorCode.CustomerNotFound)
        {
          lock (_gate)
          {
            _resolutions.Set(key, new Entry<Resolution?>(null, null, _time.GetUtcNow()));
          }
          return null;
        }
        // A revoked or under-scoped token must stop working, cache or not.
        if (error.StatusCode is not (401 or 403) && Stale()) return cached!.Value;
        throw error;
      }
    }).WaitAsync(cancellationToken);
  }

  /// <summary>One request per key at a time; the request itself ignores callers' cancellation.</summary>
  private Task<T> Once<T>(string key, Func<Task<T>> run)
  {
    lock (_gate)
    {
      if (_inflight.TryGetValue(key, out var running)) return (Task<T>)running;
      var task = RunAsync(key, run);
      _inflight[key] = task;
      return task;
    }
  }

  private async Task<T> RunAsync<T>(string key, Func<Task<T>> run)
  {
    // Never finish before Once has stored the task, or it would stay in _inflight for good.
    await Task.Yield();
    try
    {
      return await run().ConfigureAwait(false);
    }
    finally
    {
      lock (_gate)
      {
        _inflight.Remove(key);
      }
    }
  }

  private async Task<HttpResponseMessage> SendAsync(
    HttpMethod method,
    string path,
    string? etag = null,
    HttpContent? content = null,
    CancellationToken cancellationToken = default)
  {
    using var request = new HttpRequestMessage(method, new Uri(_base + path));
    request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _options.Token);
    request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
    if (etag is not null) request.Headers.TryAddWithoutValidation("If-None-Match", etag);
    request.Content = content;
    using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
    timeout.CancelAfter(_options.Timeout);
    try
    {
      return await _http().SendAsync(request, timeout.Token).ConfigureAwait(false);
    }
    catch (Exception error) when (error is HttpRequestException or OperationCanceledException && !cancellationToken.IsCancellationRequested)
    {
      throw new PlatformException(
        $"The control plane could not be reached ({PathOnly(path)}).", 0, innerException: error);
    }
  }

  private static async Task<PlatformException> FailureAsync(HttpResponseMessage response, string path)
  {
    string? code = null;
    var detail = "";
    try
    {
      using var problem = JsonDocument.Parse(await response.Content.ReadAsStringAsync().ConfigureAwait(false));
      if (problem.RootElement.ValueKind == JsonValueKind.Object)
      {
        if (problem.RootElement.TryGetProperty("code", out var c) && c.ValueKind == JsonValueKind.String) code = c.GetString();
        if (problem.RootElement.TryGetProperty("detail", out var d) && d.ValueKind == JsonValueKind.String) detail = $": {d.GetString()}";
      }
    }
    catch (JsonException)
    {
      // Not a problem document.
    }
    var retryAfter = response.Headers.RetryAfter?.Delta is { } delta && delta > TimeSpan.Zero ? delta : (TimeSpan?)null;
    return new PlatformException($"{PathOnly(path)} answered {(int)response.StatusCode}{detail}", (int)response.StatusCode, code, retryAfter);
  }

  private static async Task<T> ReadAsync<T>(HttpResponseMessage response, string path)
  {
    try
    {
      return await response.Content.ReadFromJsonAsync<T>(Json).ConfigureAwait(false)
        ?? throw new JsonException("null body");
    }
    catch (JsonException error)
    {
      throw new PlatformException($"{PathOnly(path)} answered with an unreadable body.", (int)response.StatusCode, innerException: error);
    }
  }

  private static string PathOnly(string path) => path.Split('?')[0];
}
