namespace BrandKit.Platform.Tests;

public sealed class ConnectionStringsTests
{
  [Fact]
  public void Postgres_URIs_become_Npgsql_keywords()
  {
    var connection = new RuntimeConnection(
      "postgres", "postgres://bk_acme_app:p%40ss%3Bword@db.internal:6432/bk_acme?sslmode=verify-full&sslrootcert=%2Fca.pem", 3);
    Assert.Equal(
      "Host=db.internal;Port=6432;Database=bk_acme;Username=bk_acme_app;Password=\"p@ss;word\";SSL Mode=VerifyFull;Root Certificate=/ca.pem",
      connection.ToAdoNetConnectionString());
  }

  [Fact]
  public void Default_port_and_ssl_flag()
  {
    Assert.Equal(
      "Host=db;Database=app;Username=u;SSL Mode=Require",
      ConnectionStrings.ToAdoNet("postgres", "postgresql://u@db/app?ssl=true&application_name=x"));
    Assert.Equal("Host=db", ConnectionStrings.ToAdoNet("postgres", "postgres://db"));
  }

  [Theory]
  [InlineData("sqlserver", "Server=db,1433;Database=bk_acme;User Id=u;Password=p;Encrypt=True")]
  [InlineData("postgres", "Host=db;Database=app")]
  public void Keyword_strings_come_back_unchanged(string engine, string value)
  {
    Assert.Equal(value, ConnectionStrings.ToAdoNet(engine, value));
  }
}
