using BCrypt.Net;
using JobHot.Application.Abstractions;

namespace JobHot.Infrastructure.Security;

/// <summary>
/// bcrypt keeps new hashes readable by the PHP API while both back ends share one database. Moving to Identity's
/// PBKDF2 / Argon2id with upgrade-on-login is a later step of the migration (TODO §9 item 4).
/// </summary>
public sealed class BCryptPasswordService : IPasswordService
{
    private const int WorkFactor = 12;

    public string Hash(string password) => BCrypt.Net.BCrypt.HashPassword(password, WorkFactor);

    public bool Verify(string password, string hash)
    {
        try
        {
            return BCrypt.Net.BCrypt.Verify(password, hash);
        }
        catch (SaltParseException)
        {
            return false; // a malformed stored hash is "wrong password", never a 500
        }
    }
}
