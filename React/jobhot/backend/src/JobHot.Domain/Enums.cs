namespace JobHot.Domain;

public enum UserRole { User, Employer, Admin }

public enum UserStatus { Active, Suspended }

public enum JobStatus { Pending, Active, Closed }

public enum ApplicationStatus { New, Reviewing, Shortlisted, Rejected }

/// <summary>Maps enums to/from the lowercase values stored in the legacy MariaDB ENUM columns.</summary>
public static class DbEnum
{
    public static string ToDb(this UserRole role) => role switch
    {
        UserRole.User => "user",
        UserRole.Employer => "employer",
        UserRole.Admin => "admin",
        _ => throw new ArgumentOutOfRangeException(nameof(role)),
    };

    public static string ToDb(this UserStatus status) => status switch
    {
        UserStatus.Active => "active",
        UserStatus.Suspended => "suspended",
        _ => throw new ArgumentOutOfRangeException(nameof(status)),
    };

    public static string ToDb(this JobStatus status) => status switch
    {
        JobStatus.Pending => "pending",
        JobStatus.Active => "active",
        JobStatus.Closed => "closed",
        _ => throw new ArgumentOutOfRangeException(nameof(status)),
    };

    public static string ToDb(this ApplicationStatus status) => status switch
    {
        ApplicationStatus.New => "new",
        ApplicationStatus.Reviewing => "reviewing",
        ApplicationStatus.Shortlisted => "shortlisted",
        ApplicationStatus.Rejected => "rejected",
        _ => throw new ArgumentOutOfRangeException(nameof(status)),
    };

    public static ApplicationStatus ParseApplicationStatus(string value) => value switch
    {
        "new" => ApplicationStatus.New,
        "reviewing" => ApplicationStatus.Reviewing,
        "shortlisted" => ApplicationStatus.Shortlisted,
        "rejected" => ApplicationStatus.Rejected,
        _ => throw new FormatException($"Unknown application status '{value}'."),
    };

    public static UserRole ParseUserRole(string value) => value switch
    {
        "user" => UserRole.User,
        "employer" => UserRole.Employer,
        "admin" => UserRole.Admin,
        _ => throw new FormatException($"Unknown user role '{value}'."),
    };

    public static UserStatus ParseUserStatus(string value) => value switch
    {
        "active" => UserStatus.Active,
        "suspended" => UserStatus.Suspended,
        _ => throw new FormatException($"Unknown user status '{value}'."),
    };

    public static JobStatus ParseJobStatus(string value) => value switch
    {
        "pending" => JobStatus.Pending,
        "active" => JobStatus.Active,
        "closed" => JobStatus.Closed,
        _ => throw new FormatException($"Unknown job status '{value}'."),
    };
}
