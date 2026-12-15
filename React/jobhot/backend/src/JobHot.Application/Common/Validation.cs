using System.Net.Mail;
using System.Text;
using System.Text.RegularExpressions;

namespace JobHot.Application.Common;

public readonly record struct Unit;

/// <summary>Input hygiene shared by every use case: NFC-normalise + trim, then validate (AGENTS.md).</summary>
public static partial class Input
{
    public const int MaxAvatarLength = 2_800_000;
    public const int MaxCvLength = 14_000_000;

    public static string Clean(string? value) => (value ?? string.Empty).Normalize(NormalizationForm.FormC).Trim();

    public static string? CleanOrNull(string? value)
    {
        var text = Clean(value);
        return text.Length == 0 ? null : text;
    }

    public static bool IsValidEmail(string value) =>
        value.Length <= 150
        && MailAddress.TryCreate(value, out var parsed)
        && parsed.Address == value
        && value.Contains('.', StringComparison.Ordinal)
        && value.IndexOf('@', StringComparison.Ordinal) > 0;

    /// <summary>Image data URL within the size cap, otherwise <c>null</c> (SEC-12 stop-gap until real uploads exist).</summary>
    public static string? SanitizeAvatar(string? avatar) =>
        !string.IsNullOrEmpty(avatar) && avatar.Length <= MaxAvatarLength && AvatarDataUrl().IsMatch(avatar) ? avatar : null;

    public static bool IsAllowedCvDataUrl(string cv) => CvDataUrl().IsMatch(cv.AsSpan(0, Math.Min(cv.Length, 120)));

    public static int Utf8Bytes(string value) => Encoding.UTF8.GetByteCount(value);

    [GeneratedRegex(@"^data:image/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$", RegexOptions.CultureInvariant, matchTimeoutMilliseconds: 2000)]
    private static partial Regex AvatarDataUrl();

    // Only the header is inspected: the payload can be megabytes long.
    [GeneratedRegex(@"^data:(application/pdf|application/msword|application/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|application/octet-stream);base64,", RegexOptions.CultureInvariant, matchTimeoutMilliseconds: 2000)]
    private static partial Regex CvDataUrl();
}
