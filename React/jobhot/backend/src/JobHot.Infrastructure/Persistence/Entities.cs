using JobHot.Domain;

namespace JobHot.Infrastructure.Persistence;

// Persistence models for the legacy schema. They never leave this assembly: repositories project them to Domain records.

internal sealed class UserEntity
{
    public int Id { get; set; }
    public string FullName { get; set; } = "";
    public string Email { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public UserRole Role { get; set; }
    public UserStatus Status { get; set; }
    /// <summary>UTC, whole seconds. Tokens issued before it are refused (SEC-16). Created by backend/db/003_session_revocation_and_audit.sql.</summary>
    public DateTime? PasswordChangedAt { get; set; }
    public string? Avatar { get; set; }
    public string? Company { get; set; }
    public string? Industry { get; set; }
    public string? Phone { get; set; }
    public DateOnly? Dob { get; set; }
    public string? Gender { get; set; }
    public string? Address { get; set; }
    public string? Position { get; set; }
    public string? Experience { get; set; }
    public string? Skills { get; set; }
    public string? Bio { get; set; }
    public string? Education { get; set; }
    public string? CvData { get; set; }
    public string? CvName { get; set; }
    public string? Website { get; set; }
    public string? CompanySize { get; set; }
    public DateTime? CreatedAt { get; set; }
}

internal sealed class CategoryEntity
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string? Icon { get; set; }
    public DateTime? CreatedAt { get; set; }
    public List<JobEntity> Jobs { get; set; } = [];
}

internal sealed class JobEntity
{
    public int Id { get; set; }
    public int? EmployerId { get; set; }
    public int? CategoryId { get; set; }
    public string Title { get; set; } = "";
    public string Company { get; set; } = "";
    public string? Logo { get; set; }
    public string Location { get; set; } = "";
    public string WorkType { get; set; } = "";
    public string Level { get; set; } = "";
    public string? Salary { get; set; }
    public string? Description { get; set; }
    public string? Requirements { get; set; }
    public string? Benefits { get; set; }
    public string? Responsibilities { get; set; }
    public int? Quantity { get; set; }
    public string? Gender { get; set; }
    public string? Experience { get; set; }
    public string? CompanyWebsite { get; set; }
    public string? CompanySize { get; set; }
    public string? CompanyField { get; set; }
    public string? CompanyAddress { get; set; }
    public string? CompanyDescription { get; set; }
    public int? Applicants { get; set; }
    public DateOnly? Deadline { get; set; }
    public JobStatus Status { get; set; }
    public DateTime? CreatedAt { get; set; }
    public CategoryEntity? Category { get; set; }
}

internal sealed class ApplicationEntity
{
    public int Id { get; set; }
    public int JobId { get; set; }
    public int UserId { get; set; }
    public ApplicationStatus Status { get; set; }
    public DateTime? AppliedAt { get; set; }
    public JobEntity Job { get; set; } = null!;
    public UserEntity User { get; set; } = null!;
}

internal sealed class SavedJobEntity
{
    public int Id { get; set; }
    public int JobId { get; set; }
    public int UserId { get; set; }
    public DateTime? SavedAt { get; set; }
    public JobEntity Job { get; set; } = null!;
}

internal sealed class ContactMessageEntity
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string Email { get; set; } = "";
    public string Message { get; set; } = "";
    public string? Ip { get; set; }
    public DateTime? CreatedAt { get; set; }
    public DateTime? NotifiedAt { get; set; }
}

internal sealed class SiteRatingEntity
{
    public int Id { get; set; }
    public int Rating { get; set; }
    public string? Comment { get; set; }
    public string? Ip { get; set; }
    public DateTime? CreatedAt { get; set; }
}

internal sealed class PasswordResetEntity
{
    public int Id { get; set; }
    public string Email { get; set; } = "";
    public string OtpHash { get; set; } = "";
    public DateTime OtpExpiresAt { get; set; }
    public int Attempts { get; set; }
    public DateTime? VerifiedAt { get; set; }
    public string? ResetTokenHash { get; set; }
    public DateTime? ResetExpiresAt { get; set; }
    public DateTime? UsedAt { get; set; }
    public DateTime CreatedAt { get; set; }
}

internal sealed class AdminAuditEntity
{
    public int Id { get; set; }
    public int AdminId { get; set; }
    public string Action { get; set; } = "";
    public string TargetType { get; set; } = "";
    public int? TargetId { get; set; }
    public string? TargetLabel { get; set; }
    public string? Details { get; set; }
    public DateTime CreatedAt { get; set; }
}
