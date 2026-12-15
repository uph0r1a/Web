using System.Text;
using JobHot.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace JobHot.Infrastructure.Persistence;

/// <summary>
/// Maps the existing (legacy) MariaDB schema as it is today. Schema redesign + migrations are TODO §9 step 3 and need
/// <c>dotnet ef</c> on a developer machine; until then the database is still owned by <c>server/jobhot.sql</c>.
/// </summary>
internal sealed class JobHotDbContext(DbContextOptions<JobHotDbContext> options) : DbContext(options)
{
    public DbSet<UserEntity> Users => Set<UserEntity>();
    public DbSet<CategoryEntity> Categories => Set<CategoryEntity>();
    public DbSet<JobEntity> Jobs => Set<JobEntity>();
    public DbSet<ApplicationEntity> Applications => Set<ApplicationEntity>();
    public DbSet<SavedJobEntity> SavedJobs => Set<SavedJobEntity>();
    public DbSet<ContactMessageEntity> ContactMessages => Set<ContactMessageEntity>();
    public DbSet<SiteRatingEntity> SiteRatings => Set<SiteRatingEntity>();
    public DbSet<PasswordResetEntity> PasswordResets => Set<PasswordResetEntity>();
    public DbSet<AdminAuditEntity> AdminAudit => Set<AdminAuditEntity>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<UserEntity>(e =>
        {
            e.ToTable("users");
            e.HasKey(x => x.Id);
            e.Property(x => x.PasswordHash).HasColumnName("password");
            e.Property(x => x.Role).HasConversion(new ValueConverter<UserRole, string>(v => v.ToDb(), v => DbEnum.ParseUserRole(v)));
            e.Property(x => x.Status).HasConversion(new ValueConverter<UserStatus, string>(v => v.ToDb(), v => DbEnum.ParseUserStatus(v)));
            e.Property(x => x.CreatedAt).HasDefaultValueSql("current_timestamp()");
        });

        modelBuilder.Entity<CategoryEntity>(e =>
        {
            e.ToTable("categories");
            e.HasKey(x => x.Id);
            e.Property(x => x.CreatedAt).HasDefaultValueSql("current_timestamp()");
            e.HasMany(x => x.Jobs).WithOne(x => x.Category).HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<JobEntity>(e =>
        {
            e.ToTable("jobs");
            e.HasKey(x => x.Id);
            e.Property(x => x.Status).HasConversion(new ValueConverter<JobStatus, string>(v => v.ToDb(), v => DbEnum.ParseJobStatus(v)));
            e.Property(x => x.CreatedAt).HasDefaultValueSql("current_timestamp()");
        });

        modelBuilder.Entity<ApplicationEntity>(e =>
        {
            e.ToTable("applications");
            e.HasKey(x => x.Id);
            e.Property(x => x.Status).HasConversion(new ValueConverter<ApplicationStatus, string>(v => v.ToDb(), v => DbEnum.ParseApplicationStatus(v)));
            e.Property(x => x.AppliedAt).HasDefaultValueSql("current_timestamp()");
            e.HasOne(x => x.Job).WithMany().HasForeignKey(x => x.JobId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => new { x.JobId, x.UserId }).IsUnique().HasDatabaseName("uq_application");
        });

        modelBuilder.Entity<SavedJobEntity>(e =>
        {
            e.ToTable("saved_jobs");
            e.HasKey(x => x.Id);
            e.Property(x => x.SavedAt).HasDefaultValueSql("current_timestamp()");
            e.HasOne(x => x.Job).WithMany().HasForeignKey(x => x.JobId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => new { x.JobId, x.UserId }).IsUnique().HasDatabaseName("uq_saved");
        });

        modelBuilder.Entity<ContactMessageEntity>(e =>
        {
            e.ToTable("contact_messages");
            e.HasKey(x => x.Id);
            e.Property(x => x.CreatedAt).HasDefaultValueSql("current_timestamp()");
        });

        modelBuilder.Entity<SiteRatingEntity>(e =>
        {
            e.ToTable("site_ratings");
            e.HasKey(x => x.Id);
            e.Property(x => x.CreatedAt).HasDefaultValueSql("current_timestamp()");
        });

        // Created by backend/db/002_password_resets.sql. Times are UTC and are always supplied by the application.
        modelBuilder.Entity<PasswordResetEntity>(e =>
        {
            e.ToTable("password_resets");
            e.HasKey(x => x.Id);
        });

        // Created by backend/db/003_session_revocation_and_audit.sql. Append-only: no code path updates or deletes a row.
        modelBuilder.Entity<AdminAuditEntity>(e =>
        {
            e.ToTable("admin_audit_log");
            e.HasKey(x => x.Id);
        });

        // Legacy columns are snake_case. Applied last so an explicit HasColumnName above (e.g. "password") wins.
        foreach (var entityType in modelBuilder.Model.GetEntityTypes())
        {
            foreach (var property in entityType.GetProperties())
            {
                if (property.GetColumnName() == property.Name) property.SetColumnName(ToSnakeCase(property.Name));
            }
        }
    }

    internal static string ToSnakeCase(string name)
    {
        var builder = new StringBuilder(name.Length + 4);
        for (var i = 0; i < name.Length; i++)
        {
            var c = name[i];
            if (char.IsUpper(c) && i > 0) builder.Append('_');
            builder.Append(char.ToLowerInvariant(c));
        }

        return builder.ToString();
    }
}
