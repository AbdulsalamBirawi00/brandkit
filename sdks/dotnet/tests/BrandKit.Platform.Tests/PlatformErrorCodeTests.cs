using System.Text.RegularExpressions;

namespace BrandKit.Platform.Tests;

public sealed partial class PlatformErrorCodeTests
{
  [GeneratedRegex(@"^\s+- (BK_P_[A-Z_]+)\s*$", RegexOptions.Multiline)]
  private static partial Regex EnumEntry();

  [Fact]
  public void Codes_match_the_OpenAPI_contract()
  {
    var yaml = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "openapi.yaml"));
    var contract = EnumEntry().Matches(yaml).Select(match => match.Groups[1].Value).ToList();

    Assert.NotEmpty(contract);
    Assert.Equal(contract, PlatformErrorCode.All);
  }

  [Fact]
  public void Codes_are_unique()
  {
    Assert.Equal(PlatformErrorCode.All.Count, PlatformErrorCode.All.Distinct().Count());
  }
}
