using System.Linq.Expressions;
using JobHot.Application.Abstractions;
using JobHot.Domain;
using Microsoft.EntityFrameworkCore;

namespace JobHot.Infrastructure.Persistence;

internal sealed class EfUserRepository(JobHotDbContext db) : IUserRepository
{
    public Task<User?> FindByEmailAsync(string email, CancellationToken ct) =>
        db.Users.AsNoTracking().Where(u => u.Email == email).Select(ToUser).FirstOrDefaultAsync(ct);

    public Task<User?> FindByIdAsync(int id, CancellationToken ct) =>
        db.Users.AsNoTracking().Where(u => u.Id == id).Select(ToUser).FirstOrDefaultAsync(ct);

    public Task<bool> EmailExistsAsync(string email, CancellationToken ct) => db.Users.AnyAsync(u => u.Email == email, ct);

    public async Task<int?> CreateAsync(NewUser user, CancellationToken ct)
    {
        var entity = new UserEntity
        {
            FullName = user.FullName,
            Email = user.Email,
            PasswordHash = user.PasswordHash,
            Role = user.Role,
            Status = UserStatus.Active,
            Industry = user.Industry,
            Company = user.Company,
            Avatar = user.Avatar,
        };
        db.Users.Add(entity);

        try
        {
            await db.SaveChangesAsync(ct);
            return entity.Id;
        }
        catch (DbUpdateException exception) when (EfHelpers.IsDuplicateKey(exception))
        {
            return null;
        }
    }

    public Task<AccountState?> GetAccountStateAsync(int id, CancellationToken ct) =>
        db.Users.AsNoTracking().Where(u => u.Id == id).Select(u => new AccountState(u.Id, u.Role, u.Status, u.PasswordChangedAt)).FirstOrDefaultAsync(ct);

    public Task<SeekerProfile?> GetSeekerProfileAsync(int id, CancellationToken ct) =>
        db.Users.AsNoTracking().Where(u => u.Id == id)
            .Select(u => new SeekerProfile(u.Id, u.FullName, u.Email, u.Phone, u.Dob, u.Gender, u.Address, u.Position, u.Experience, u.Skills, u.Industry, u.Bio, u.Education, u.Avatar, u.CvName))
            .FirstOrDefaultAsync(ct);

    public Task<bool> EmailUsedByOtherAsync(string email, int exceptUserId, CancellationToken ct) =>
        db.Users.AnyAsync(u => u.Email == email && u.Id != exceptUserId, ct);

    public async Task<bool> UpdateSeekerProfileAsync(int id, SeekerProfileUpdate update, CancellationToken ct)
    {
        // "Update without loading": attach a stub and mark only the columns being written, so the multi-megabyte
        // avatar / CV columns are neither read nor rewritten unless the caller actually changed them.
        var stub = new UserEntity
        {
            Id = id,
            FullName = update.FullName,
            Phone = update.Phone,
            Dob = update.Dob,
            Gender = update.Gender,
            Address = update.Address,
            Position = update.Position,
            Experience = update.Experience,
            Skills = update.Skills,
            Industry = update.Industry,
            Bio = update.Bio,
        };
        db.Users.Attach(stub);
        var entry = db.Entry(stub);

        foreach (var column in new[]
        {
            nameof(UserEntity.FullName), nameof(UserEntity.Phone), nameof(UserEntity.Dob), nameof(UserEntity.Gender), nameof(UserEntity.Address),
            nameof(UserEntity.Position), nameof(UserEntity.Experience), nameof(UserEntity.Skills), nameof(UserEntity.Industry), nameof(UserEntity.Bio),
        })
        {
            entry.Property(column).IsModified = true;
        }

        if (update.Email is not null)
        {
            stub.Email = update.Email;
            entry.Property(nameof(UserEntity.Email)).IsModified = true;
        }

        if (update.Avatar is not null)
        {
            stub.Avatar = update.Avatar;
            entry.Property(nameof(UserEntity.Avatar)).IsModified = true;
        }

        if (update.CvData is not null)
        {
            stub.CvData = update.CvData;
            stub.CvName = update.CvName;
            entry.Property(nameof(UserEntity.CvData)).IsModified = true;
            entry.Property(nameof(UserEntity.CvName)).IsModified = true;
        }

        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateConcurrencyException)
        {
            return false; // no row matched: the user does not exist
        }
    }

    public async Task<bool> SetPasswordAsync(string email, string passwordHash, DateTime changedAtUtc, CancellationToken ct) =>
        await db.Users.Where(u => u.Email == email)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(u => u.PasswordHash, passwordHash)
                .SetProperty(u => u.PasswordChangedAt, (DateTime?)changedAtUtc), ct) > 0;

    // An expression (not a method) so EF selects just these columns instead of loading the whole row.
    private static readonly Expression<Func<UserEntity, User>> ToUser = u =>
        new User(u.Id, u.FullName, u.Email, u.PasswordHash, u.Role, u.Status, u.Industry, u.Company, u.Avatar);
}
