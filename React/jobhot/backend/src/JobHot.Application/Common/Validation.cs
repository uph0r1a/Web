using System.Globalization;
using System.Net.Mail;
using System.Text;
using System.Text.RegularExpressions;

namespace JobHot.Application.Common;

public readonly record struct Unit;

/// <summary>Input hygiene shared by every use case: NFC-normalise + trim, then validate (AGENTS.md).</summary>
public static partial class Input
{
    public const int MaxEmailLength = 254; // the width of every email column (backend/db/011_email_width.sql)
    public const int MaxAvatarBytes = 2 * 1024 * 1024;
    public const int MaxCvBytes = 5 * 1024 * 1024; // the same as MAX_CV_SIZE in src/lib/formSchemas.ts

    public static string Clean(string? value) => (value ?? string.Empty).Normalize(NormalizationForm.FormC).Trim();

    public static string? CleanOrNull(string? value)
    {
        var text = Clean(value);
        return text.Length == 0 ? null : text;
    }

    public static bool IsValidEmail(string value) =>
        value.Length <= MaxEmailLength
        && !value.Any(IsInvisible) // MailAddress lets a zero-width space through; the PHP build refused it (NEW-132, VAL-06)
        && MailAddress.TryCreate(value, out var parsed)
        && parsed.Address == value
        && value.Contains('.', StringComparison.Ordinal)
        && value.IndexOf('@', StringComparison.Ordinal) > 0;

    private static bool IsInvisible(char c) => char.IsControl(c) || char.IsWhiteSpace(c) || char.GetUnicodeCategory(c) == UnicodeCategory.Format;

    /// <summary>Header gate for an avatar data URL (the bytes are checked by magic number in <c>FileStore</c>); the size cap is applied by the caller.</summary>

    public static int Utf8Bytes(string value) => Encoding.UTF8.GetByteCount(value);

    // Only the header is inspected: the payload can be megabytes long. Whether it really is an image is decided by its magic number.
}
