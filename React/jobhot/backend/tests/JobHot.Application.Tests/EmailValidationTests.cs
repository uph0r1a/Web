using JobHot.Application.Common;
using Xunit;

namespace JobHot.Application.Tests;

public sealed class EmailValidationTests
{
    [Theory]
    [InlineData("an@example.com", true)]
    [InlineData("zero\u200Bwidth@example.com", false)] // zero-width space
    [InlineData("an\u200D@example.com", false)] // zero-width joiner
    [InlineData("\uFEFFan@example.com", false)] // byte-order mark
    [InlineData("an\t@example.com", false)]
    [InlineData("a n@example.com", false)]
    public void Invisible_and_blank_characters_are_refused(string address, bool valid) => Assert.Equal(valid, Input.IsValidEmail(address));
}
