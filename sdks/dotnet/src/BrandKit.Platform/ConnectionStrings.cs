using System.Data.Common;

namespace BrandKit.Platform;

/// <summary>Turns runtime connection strings into ADO.NET keyword form.</summary>
public static class ConnectionStrings
{
  private static readonly Dictionary<string, string> SslModes = new(StringComparer.OrdinalIgnoreCase)
  {
    ["disable"] = "Disable",
    ["allow"] = "Allow",
    ["prefer"] = "Prefer",
    ["require"] = "Require",
    ["verify-ca"] = "VerifyCA",
    ["verify-full"] = "VerifyFull",
  };

  /// <summary>
  /// <c>postgres://user:pw@host:5432/db?sslmode=require</c> → Npgsql keywords
  /// (<c>Host=…;Port=…;Database=…;Username=…;Password=…;SSL Mode=…</c>). Strings that are already
  /// in keyword form (SQL Server, or a hand-written Npgsql string) come back unchanged.
  /// </summary>
  public static string ToAdoNet(string engine, string connectionString)
  {
    ArgumentNullException.ThrowIfNull(connectionString);
    if (engine != "postgres" || !IsPostgresUri(connectionString)) return connectionString;

    var uri = new Uri(connectionString);
    var builder = new DbConnectionStringBuilder { ["Host"] = uri.Host };
    if (!uri.IsDefaultPort && uri.Port > 0) builder["Port"] = uri.Port;
    var database = Uri.UnescapeDataString(uri.AbsolutePath.TrimStart('/'));
    if (database.Length > 0) builder["Database"] = database;
    var userInfo = uri.UserInfo.Split(':', 2);
    if (userInfo[0].Length > 0) builder["Username"] = Uri.UnescapeDataString(userInfo[0]);
    if (userInfo.Length == 2) builder["Password"] = Uri.UnescapeDataString(userInfo[1]);

    foreach (var pair in uri.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
    {
      var parts = pair.Split('=', 2);
      var key = Uri.UnescapeDataString(parts[0]);
      var value = parts.Length == 2 ? Uri.UnescapeDataString(parts[1]) : "";
      switch (key)
      {
        case "sslmode" when SslModes.TryGetValue(value, out var mode):
          builder["SSL Mode"] = mode;
          break;
        case "ssl" when value is "true" or "1":
          builder["SSL Mode"] = "Require";
          break;
        case "sslrootcert":
          builder["Root Certificate"] = value;
          break;
        default:
          break;
      }
    }
    return builder.ConnectionString;
  }

  private static bool IsPostgresUri(string value) =>
    value.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase)
    || value.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase);
}
