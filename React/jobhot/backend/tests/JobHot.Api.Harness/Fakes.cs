using System.Security.Cryptography;
using System.Text;
using JobHot.Application.Abstractions;
using JobHot.Application.Files;
using JobHot.Domain;

namespace JobHot.Harness;

public sealed class FakeJob
{
    public int Id; public int? EmployerId; public int? CategoryId; public string Title = ""; public string Company = ""; public string Location = "Hà Nội";
    public string WorkType = "Toàn thời gian"; public string Level = "Junior"; public string? Salary; public long? SalaryMin; public long? SalaryMax; public JobStatus Status; public DateTime CreatedAt = DateTime.UtcNow; public DateOnly? Deadline; public string? WorkMode; public string? RejectReason;
}

public sealed class FakeReset
{
    public int Id; public string Email = ""; public string OtpHash = ""; public DateTime OtpExpiresAt, CreatedAt; public int Attempts;
    public DateTime? VerifiedAt, ResetExpiresAt, UsedAt; public string? ResetTokenHash;
    public PasswordResetRecord ToRecord() => new(Id, Email, OtpHash, OtpExpiresAt, Attempts, VerifiedAt, ResetTokenHash, ResetExpiresAt, UsedAt, CreatedAt);
}

/// <summary>All state of the in-memory back end. One lock for everything: this is a test double, not a database.</summary>
public sealed class Store
{
    public readonly object Gate = new();
    public List<User> Users = [];
    public Dictionary<int, DateTime> PasswordChangedAt = [];
    public List<FakeJob> Jobs = [];
    public List<(int Id, string Name, string? Icon)> Categories = [];
    public List<(int Id, int JobId, int UserId)> Applications = [];
    public List<FakeReset> Resets = [];
    public List<(string To, string Code)> SentCodes = [];
    public List<ContactMessageRow> Messages = [];
    public List<RatingRow> Ratings = [];
    public List<AuditRow> Audit = [];
    public Dictionary<string, NewStoredFile> Files = [];
    public Dictionary<int, SeekerProfileUpdate> Profiles = [];
    public Dictionary<int, NewStoredFile> Cvs = [];
    public int NextUserId = 10, NextJobId = 10, NextCat = 10, NextReset = 1, NextAudit = 1, NextMessage = 1, NextRating = 1;

    public Store()
    {
        Users.Add(new User(1, "Quản Trị", "admin@jobhot.test", "h:Admin#12345", UserRole.Admin, UserStatus.Active, null, null, null));
        Users.Add(new User(2, "Nhà Tuyển Dụng", "emp@jobhot.test", "h:Employer#123", UserRole.Employer, UserStatus.Active, null, "ACME", null));
        Users.Add(new User(3, "Ứng Viên", "seeker@jobhot.test", "h:Seeker#12345", UserRole.User, UserStatus.Active, null, null, null));
        Users.Add(new User(4, "Ứng Viên Hai", "seeker2@jobhot.test", "old:Seeker#12345", UserRole.User, UserStatus.Active, null, null, null));
        Categories.Add((1, "Công nghệ thông tin", "code")); Categories.Add((2, "Marketing", "megaphone")); Categories.Add((3, "Kế toán", "banknote"));
        Jobs.Add(new FakeJob { Id = 1, EmployerId = 2, CategoryId = 1, Title = "Dev .NET", Company = "ACME", WorkMode = "remote", Status = JobStatus.Active, Deadline = new DateOnly(2030, 1, 1), CreatedAt = new DateTime(2026, 12, 1, 9, 0, 0, DateTimeKind.Utc) });
        Jobs.Add(new FakeJob { Id = 2, EmployerId = 2, CategoryId = 1, Title = "Dev React (chờ duyệt)", Company = "ACME", Status = JobStatus.Pending, CreatedAt = new DateTime(2026, 12, 2, 9, 0, 0, DateTimeKind.Utc) });
        Jobs.Add(new FakeJob { Id = 3, EmployerId = 2, CategoryId = 2, Title = "Marketing (đã đóng)", Company = "ACME", Status = JobStatus.Closed, CreatedAt = new DateTime(2026, 12, 3, 9, 0, 0, DateTimeKind.Utc) });
        Applications.Add((1, 1, 3));
    }

    public (string? Name, string? Icon) CategoryOf(int? id) { var c = Categories.FirstOrDefault(x => x.Id == id); return c.Id == 0 ? (null, null) : (c.Name, c.Icon); }

    public Job ToDomain(FakeJob j)
    {
        var (name, icon) = CategoryOf(j.CategoryId);
        return new Job(j.Id, j.EmployerId, j.CategoryId, j.Title, j.Company, null, j.Location, j.WorkType, j.Level, j.Salary, "mô tả", null, null, null, null, null, null, null, null, null, null, null,
            Applications.Count(a => a.JobId == j.Id), j.Deadline, j.Status, j.CreatedAt, name, icon, j.SalaryMin, j.SalaryMax, WorkMode: j.WorkMode);
    }

    public static bool Contains(string? haystack, string needle) => haystack?.Contains(needle, StringComparison.OrdinalIgnoreCase) == true;
}

public sealed class FakePasswords : IPasswordService
{
    public string Hash(string password) => "h:" + password;
    public bool Verify(string password, string hash) => hash == "h:" + password || hash == "old:" + password;
    public bool NeedsRehash(string hash) => hash.StartsWith("old:", StringComparison.Ordinal);
}

/// <summary>Keyed hash like the real one (so a stored value never equals the secret), with a fixed key.</summary>
public sealed class FakeHasher : IHasher
{
    private static readonly byte[] Key = Encoding.UTF8.GetBytes("harness-only-key-harness-only-key");
    public string Hash(string purpose, string value) => Convert.ToHexString(HMACSHA256.HashData(Key, Encoding.UTF8.GetBytes(purpose + "\n" + value)));
}

public sealed class FakeEmail(Store s) : IEmailSender
{
    public Task SendJobRejectedAsync(string toEmail, string jobTitle, string reason, CancellationToken ct) => Task.CompletedTask;
    public Task SendEmailChangeCodeAsync(string toEmail, string code, CancellationToken ct) => SendPasswordResetCodeAsync(toEmail, code, ct);
    public Task SendEmailChangedNoticeAsync(string toEmail, CancellationToken ct) => Task.CompletedTask;
    public Task SendWelcomeAsync(string toEmail, string toName, CancellationToken ct) => Task.CompletedTask;
    public Task SendPasswordResetCodeAsync(string toEmail, string code, CancellationToken ct)
    {
        lock (s.Gate) s.SentCodes.Add((toEmail, code));
        return Task.CompletedTask;
    }
}

public sealed class FakeUsers(Store s) : IUserRepository
{
    private static bool Same(string a, string b) => string.Equals(a, b, StringComparison.OrdinalIgnoreCase);

    public Task<User?> FindByEmailAsync(string email, CancellationToken ct) { lock (s.Gate) return Task.FromResult(s.Users.FirstOrDefault(u => Same(u.Email, email))); }
    public Task<User?> FindByIdAsync(int id, CancellationToken ct) { lock (s.Gate) return Task.FromResult(s.Users.FirstOrDefault(u => u.Id == id)); }
    public Task<bool> EmailExistsAsync(string email, CancellationToken ct) { lock (s.Gate) return Task.FromResult(s.Users.Any(u => Same(u.Email, email))); }
    public Task<int?> CreateAsync(NewUser user, CancellationToken ct)
    {
        lock (s.Gate) { var id = s.NextUserId++; s.Users.Add(new User(id, user.FullName, user.Email, user.PasswordHash, user.Role, UserStatus.Active, user.Industry, user.Company, user.AvatarFile is null ? null : AvatarUrl.For(user.AvatarFile.StorageKey))); if (user.AvatarFile is not null) s.Files[user.AvatarFile.StorageKey] = user.AvatarFile; return Task.FromResult<int?>(id); }
    }
    public Task<AccountState?> GetAccountStateAsync(int id, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var u = s.Users.FirstOrDefault(x => x.Id == id);
            return Task.FromResult(u is null ? null : new AccountState(u.Id, u.Role, u.Status, s.PasswordChangedAt.TryGetValue(id, out var at) ? at : null));
        }
    }
    public Task<SeekerProfile?> GetSeekerProfileAsync(int id, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var u = s.Users.FirstOrDefault(x => x.Id == id);
            if (u is null) return Task.FromResult<SeekerProfile?>(null);
            s.Profiles.TryGetValue(id, out var p);
            s.Cvs.TryGetValue(id, out var cv);
            return Task.FromResult<SeekerProfile?>(new SeekerProfile(u.Id, p?.FullName ?? u.FullName, u.Email, p?.Phone, p?.Dob, p?.Gender, p?.Address, p?.Position, p?.Experience, p?.Skills, p?.Industry, p?.Bio, null, u.Avatar, cv?.OriginalName));
        }
    }
    public Task<bool> EmailUsedByOtherAsync(string email, int exceptUserId, CancellationToken ct) { lock (s.Gate) return Task.FromResult(s.Users.Any(u => u.Id != exceptUserId && Same(u.Email, email))); }
    public Task<bool> UpdateSeekerProfileAsync(int id, SeekerProfileUpdate update, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var i = s.Users.FindIndex(u => u.Id == id);
            if (i < 0) return Task.FromResult(false);
            s.Profiles[id] = update;
            return Task.FromResult(true);
        }
    }
    public Task<bool> AttachFileAsync(int userId, NewStoredFile file, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var i = s.Users.FindIndex(u => u.Id == userId);
            if (i < 0) return Task.FromResult(false);
            if (file.Kind == FileKinds.Cv) s.Cvs[userId] = file;
            else { s.Files[file.StorageKey] = file; s.Users[i] = s.Users[i] with { Avatar = AvatarUrl.For(file.StorageKey) }; }
            return Task.FromResult(true);
        }
    }
    public Task<bool> UpgradePasswordHashAsync(int id, string currentHash, string newHash, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var i = s.Users.FindIndex(u => u.Id == id && u.PasswordHash == currentHash);
            if (i < 0) return Task.FromResult(false);
            s.Users[i] = s.Users[i] with { PasswordHash = newHash };
            return Task.FromResult(true);
        }
    }

    public Task<bool> SetPasswordAsync(string email, string passwordHash, DateTime changedAtUtc, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var i = s.Users.FindIndex(u => Same(u.Email, email));
            if (i < 0) return Task.FromResult(false);
            s.Users[i] = s.Users[i] with { PasswordHash = passwordHash };
            s.PasswordChangedAt[s.Users[i].Id] = changedAtUtc;
            return Task.FromResult(true);
        }
    }
}

public sealed class FakeJobs(Store s) : IJobRepository
{
    public Task<PagedResult<Job>> SearchActiveAsync(JobSearchCriteria c, CancellationToken ct) { lock (s.Gate) { var l = s.Jobs.Where(j => j.Status == JobStatus.Active).Select(s.ToDomain).ToList(); return Task.FromResult(new PagedResult<Job>(l, l.Count)); } }
    public Task<Job?> FindActiveAsync(int id, CancellationToken ct) { lock (s.Gate) { var j = s.Jobs.FirstOrDefault(x => x.Id == id && x.Status == JobStatus.Active); return Task.FromResult(j is null ? null : s.ToDomain(j)); } }
    public Task<IReadOnlyList<RelatedJob>> GetRelatedAsync(Job job, CancellationToken ct) => Task.FromResult<IReadOnlyList<RelatedJob>>([]);
    public Task<bool> ExistsActiveAsync(int id, CancellationToken ct) { lock (s.Gate) return Task.FromResult(s.Jobs.Any(x => x.Id == id && x.Status == JobStatus.Active)); }
    public Task<SiteStats> GetStatsAsync(CancellationToken ct) => Task.FromResult(new SiteStats(1, 1, 2));

    public Task<IReadOnlyList<Job>> ListRecommendedAsync(int userId, string? industry, int limit, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var open = s.Jobs.Where(j => j.Status == JobStatus.Active && !s.Applications.Any(a => a.UserId == userId && a.JobId == j.Id)).OrderByDescending(j => j.CreatedAt).ThenBy(j => j.Id).ToList();
            var first = string.IsNullOrWhiteSpace(industry) ? new List<FakeJob>() : open.Where(j => s.CategoryOf(j.CategoryId).Name == industry).Take(limit).ToList();
            var rest = open.Where(j => !first.Contains(j)).Take(limit - first.Count);
            return Task.FromResult<IReadOnlyList<Job>>(first.Concat(rest).Select(s.ToDomain).ToList());
        }
    }
}

public sealed class FakeCategories(Store s) : ICategoryRepository
{
    public Task<IReadOnlyList<CategoryWithCount>> ListWithActiveCountsAsync(CancellationToken ct)
    {
        lock (s.Gate) return Task.FromResult<IReadOnlyList<CategoryWithCount>>(s.Categories.Select(c => new CategoryWithCount(c.Id, c.Name, c.Icon, s.Jobs.Count(j => j.CategoryId == c.Id && j.Status == JobStatus.Active))).ToList());
    }

    public Task<PagedResult<CategoryWithCount>> ListPageAsync(int page, int pageSize, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var all = s.Categories.OrderBy(c => c.Name, StringComparer.Ordinal).ThenBy(c => c.Id).ToList();
            var items = all.Skip((page - 1) * pageSize).Take(pageSize)
                .Select(c => new CategoryWithCount(c.Id, c.Name, c.Icon, s.Jobs.Count(j => j.CategoryId == c.Id && j.Status == JobStatus.Active))).ToList();
            return Task.FromResult(new PagedResult<CategoryWithCount>(items, all.Count));
        }
    }
}

public sealed class FakeSaved : ISavedJobRepository
{
    // Canned answers (API-07): enough for every read route to serialise a row, so e2e.py can compare it with the OpenAPI document.
    private static readonly SavedJob Row = new(1, DateTime.UtcNow, "Dev .NET", "ACME", "Hà Nội", null, "Toàn thời gian", "Junior", null, new DateOnly(2030, 1, 1));
    public Task<bool> IsSavedAsync(int userId, int jobId, CancellationToken ct) => Task.FromResult(false);
    public Task SaveAsync(int userId, int jobId, CancellationToken ct) => throw new NotSupportedException();
    public Task RemoveAsync(int userId, int jobId, CancellationToken ct) => throw new NotSupportedException();
    public Task<IReadOnlyList<SavedJob>> ListAsync(int userId, CancellationToken ct) => Task.FromResult<IReadOnlyList<SavedJob>>([Row]);
    public Task<PagedResult<SavedJob>> ListPageAsync(int userId, int page, int pageSize, CancellationToken ct) => Task.FromResult(new PagedResult<SavedJob>([Row], 1));
}

public sealed class FakeApplications : IApplicationRepository
{
    private static readonly AppliedJob Row = new(1, 1, ApplicationStatus.New, DateTime.UtcNow, "Dev .NET", "ACME", "Hà Nội", null, null);
    public Task<bool> HasAppliedAsync(int userId, int jobId, CancellationToken ct) => Task.FromResult(true);
    public Task<bool> TryCreateAsync(int userId, int jobId, CancellationToken ct) => throw new NotSupportedException();
    public Task<IReadOnlyList<AppliedJob>> ListForUserAsync(int userId, CancellationToken ct) => Task.FromResult<IReadOnlyList<AppliedJob>>([Row]);
    public Task<PagedResult<AppliedJob>> ListPageAsync(int userId, int page, int pageSize, CancellationToken ct) => Task.FromResult(new PagedResult<AppliedJob>([Row], 1));
}

/// <summary>Stores what the public forms send so the admin inbox can show it.</summary>
public sealed class FakeFeedback(Store s) : IFeedbackRepository
{
    public Task AddContactMessageAsync(NewContactMessage m, CancellationToken ct) { lock (s.Gate) s.Messages.Add(new ContactMessageRow(s.NextMessage++, m.Name, m.Email, m.Message, DateTime.UtcNow)); return Task.CompletedTask; }
    public Task AddRatingAsync(NewRating r, CancellationToken ct) { lock (s.Gate) s.Ratings.Add(new RatingRow(s.NextRating++, r.Rating, r.Comment, DateTime.UtcNow)); return Task.CompletedTask; }
    public Task<IReadOnlyList<RatingRow>> ListFeaturedRatingsAsync(int take, CancellationToken ct)
    {
        lock (s.Gate) return Task.FromResult<IReadOnlyList<RatingRow>>(s.Ratings.Where(r => r.Published && r.Rating >= 4 && !string.IsNullOrWhiteSpace(r.Comment)).OrderByDescending(r => r.Id).Take(take).ToList());
    }
}

public sealed class FakeEmployer(Store s) : IEmployerRepository
{
    // Reads and the two edits answer canned rows (API-07); job status changes and deletion stay unsupported.
    public Task<EmployerCompany?> GetCompanyAsync(int employerId, CancellationToken ct) => Task.FromResult<EmployerCompany?>(new EmployerCompany("Nhà Tuyển Dụng", "emp@jobhot.test", "ACME", null, null, null, null, null, null));
    public Task<bool> UpdateCompanyAsync(int employerId, CompanyUpdate update, CancellationToken ct) => Task.FromResult(true);
    public Task<PagedResult<EmployerJobSummary>> ListJobsAsync(int employerId, JobStatus? status, int page, int pageSize, CancellationToken ct) => Task.FromResult(new PagedResult<EmployerJobSummary>([new EmployerJobSummary(1, "Dev .NET", "Hà Nội", "Toàn thời gian", "Junior", null, JobStatus.Active, new DateOnly(2030, 1, 1), DateTime.UtcNow, null, 1)], 1));
    public Task<Job?> FindOwnedJobAsync(int employerId, int jobId, CancellationToken ct) => Task.FromResult<Job?>(s.ToDomain(s.Jobs[0]));
    public Task<int> CreateJobAsync(int employerId, NewJob job, CancellationToken ct) => Task.FromResult(1);
    public Task<bool> UpdateJobAsync(int employerId, int jobId, JobFields fields, CancellationToken ct) => Task.FromResult(true);
    public Task<bool> SetJobStatusAsync(int employerId, int jobId, JobStatus status, CancellationToken ct) => throw new NotSupportedException();
    public Task<DeleteJobOutcome> DeleteJobWithoutApplicationsAsync(int employerId, int jobId, CancellationToken ct) => throw new NotSupportedException();
    public Task<bool> CategoryExistsAsync(int categoryId, CancellationToken ct) => throw new NotSupportedException();
    public Task<PagedResult<Applicant>> ListApplicantsAsync(int employerId, int? jobId, ApplicationStatus? status, int page, int pageSize, CancellationToken ct) => Task.FromResult(new PagedResult<Applicant>([new Applicant(1, 1, "Dev .NET", ApplicationStatus.New, DateTime.UtcNow, 3, "Ứng Viên", "seeker@jobhot.test", null, null, null, null, null, false, null)], 1));
    public Task<bool> UpdateApplicationStatusAsync(int employerId, int applicationId, ApplicationStatus status, CancellationToken ct) => throw new NotSupportedException();
    public Task<ApplicationCv?> FindApplicantCvAsync(int employerId, int applicationId, CancellationToken ct) => Task.FromResult<ApplicationCv?>(new ApplicationCv("cv-1", "application/pdf", "cv.pdf"));
    public Task<EmployerSummary> GetSummaryAsync(int employerId, CancellationToken ct) => Task.FromResult(new EmployerSummary(1, 1, 1, 1, 1, 0));
}

/// <summary>Mirrors the semantics of EfAdminRepository on in-memory data (the EF version itself needs MariaDB and is not run here).</summary>
public sealed class FakeAdmin(Store s) : IAdminRepository
{
    public Task<RatingPublication> SetRatingPublishedAsync(int id, bool published, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var i = s.Ratings.FindIndex(r => r.Id == id);
            if (i < 0) return Task.FromResult(RatingPublication.NotFound);
            var rating = s.Ratings[i];
            if (published && (rating.Rating < 4 || string.IsNullOrWhiteSpace(rating.Comment))) return Task.FromResult(RatingPublication.NotEligible);
            s.Ratings[i] = rating with { Published = published };
            return Task.FromResult(RatingPublication.Done);
        }
    }

    public Task<IReadOnlyList<MonthlyCount>> GetMonthlyCountsAsync(DateTime sinceUtc, CancellationToken ct) => Task.FromResult<IReadOnlyList<MonthlyCount>>([]);

    private static PagedResult<T> Page<T>(List<T> all, int? page, int pageSize) =>
        page is not { } p ? new PagedResult<T>(all, all.Count) : new PagedResult<T>(all.Skip((p - 1) * pageSize).Take(pageSize).ToList(), all.Count);

    public Task<AdminStats> GetStatsAsync(CancellationToken ct)
    {
        lock (s.Gate)
        {
            var per = s.Categories.Select(c => new CategoryStat(c.Name, c.Icon, s.Jobs.Count(j => j.CategoryId == c.Id))).OrderByDescending(x => x.JobCount).ThenBy(x => x.Name, StringComparer.Ordinal).ToList();
            return Task.FromResult(new AdminStats(s.Jobs.Count, s.Jobs.Count(j => j.Status == JobStatus.Active), s.Jobs.Count(j => j.Status == JobStatus.Pending),
                s.Users.Count(u => u.Role != UserRole.Admin), s.Users.Count(u => u.Role == UserRole.Employer), s.Users.Count(u => u.Role == UserRole.User), s.Categories.Count, s.Applications.Count, per));
        }
    }

    public Task<PagedResult<AdminUserRow>> ListUsersAsync(AdminUserQuery q, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var rows = s.Users.Where(u => u.Role != UserRole.Admin
                    && (q.Role is not { } r || u.Role == r) && (q.Status is not { } st || u.Status == st)
                    && (q.Search is not { } t || Store.Contains(u.FullName, t) || Store.Contains(u.Email, t)))
                .OrderByDescending(u => u.Id).Select(u => new AdminUserRow(u.Id, u.FullName, u.Email, u.Role, u.Status, u.Company, null, new DateTime(2026, 12, 1, 9, 0, 0, DateTimeKind.Utc))).ToList();
            return Task.FromResult(Page(rows, q.Page, q.PageSize));
        }
    }

    public Task<AdminOutcome> UpdateUserAsync(int id, AdminUserUpdate c, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var i = s.Users.FindIndex(u => u.Id == id);
            if (i < 0) return Task.FromResult(AdminOutcome.NotFound);
            if (s.Users[i].Role == UserRole.Admin) return Task.FromResult(AdminOutcome.ProtectedAccount);
            if (c.Email is { } e && s.Users.Any(u => u.Id != id && string.Equals(u.Email, e, StringComparison.OrdinalIgnoreCase))) return Task.FromResult(AdminOutcome.EmailTaken);
            var u0 = s.Users[i];
            s.Users[i] = u0 with { FullName = c.FullName ?? u0.FullName, Email = c.Email ?? u0.Email, Role = c.Role ?? u0.Role, Status = c.Status ?? u0.Status };
            return Task.FromResult(AdminOutcome.Done);
        }
    }

    public Task<AdminOutcome> DeleteUserAsync(int id, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var u = s.Users.FirstOrDefault(x => x.Id == id);
            if (u is null) return Task.FromResult(AdminOutcome.NotFound);
            if (u.Role == UserRole.Admin) return Task.FromResult(AdminOutcome.ProtectedAccount);
            foreach (var j in s.Jobs.Where(j => j.EmployerId == id)) { j.Status = JobStatus.Closed; j.EmployerId = null; }
            s.Applications.RemoveAll(a => a.UserId == id);
            s.Users.Remove(u);
            return Task.FromResult(AdminOutcome.Done);
        }
    }

    public Task<PagedResult<AdminJobRow>> ListJobsAsync(AdminJobQuery q, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var rows = s.Jobs.Where(j => (q.Status is not { } st || j.Status == st) && (q.Search is not { } t || Store.Contains(j.Title, t) || Store.Contains(j.Company, t)))
                .OrderByDescending(j => j.CreatedAt).ThenByDescending(j => j.Id)
                .OrderBy(j => q.Sort is { Key: "title", Descending: false } ? j.Title : "", StringComparer.Ordinal)
                .Select(j => { var (name, icon) = s.CategoryOf(j.CategoryId); return new AdminJobRow(j.Id, j.Title, j.Company, j.Location, j.WorkType, j.Level, j.Salary, j.Status, j.CreatedAt, j.Deadline, s.Applications.Count(a => a.JobId == j.Id), j.CategoryId, name, icon, j.RejectReason); }).ToList();
            return Task.FromResult(Page(rows, q.Page, q.PageSize));
        }
    }

    public Task<AdminOutcome> UpdateJobAsync(int id, AdminJobUpdate c, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var j = s.Jobs.FirstOrDefault(x => x.Id == id);
            if (j is null) return Task.FromResult(AdminOutcome.NotFound);
            if (c.Title is { } t) j.Title = t;
            if (c.Company is { } co) j.Company = co;
            if (c.Location is { } l) j.Location = l;
            if (c.SalaryProvided) j.Salary = c.Salary;
            if (c.Status is { } st) (j.Status, j.RejectReason) = (st, null);
            return Task.FromResult(AdminOutcome.Done);
        }
    }

    public Task<AdminOutcome> ApproveJobAsync(int id, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var j = s.Jobs.FirstOrDefault(x => x.Id == id);
            if (j is null) return Task.FromResult(AdminOutcome.NotFound);
            if (j.Status == JobStatus.Active) return Task.FromResult(AdminOutcome.AlreadyActive);
            if (j.Status != JobStatus.Pending) return Task.FromResult(AdminOutcome.WrongState);
            j.Status = JobStatus.Active;
            return Task.FromResult(AdminOutcome.Done);
        }
    }

    public Task<AdminOutcome> RejectJobAsync(int id, string reason, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var j = s.Jobs.FirstOrDefault(x => x.Id == id);
            if (j is null) return Task.FromResult(AdminOutcome.NotFound);
            if (j.Status != JobStatus.Pending) return Task.FromResult(AdminOutcome.WrongState);
            (j.Status, j.RejectReason) = (JobStatus.Rejected, reason);
            return Task.FromResult(AdminOutcome.Done);
        }
    }

    public Task<AdminOutcome> ReopenJobAsync(int id, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var j = s.Jobs.FirstOrDefault(x => x.Id == id);
            if (j is null) return Task.FromResult(AdminOutcome.NotFound);
            if (j.Status is not (JobStatus.Closed or JobStatus.Rejected)) return Task.FromResult(AdminOutcome.WrongState);
            (j.Status, j.RejectReason) = (j.Status == JobStatus.Closed ? JobStatus.Active : JobStatus.Pending, null);
            return Task.FromResult(AdminOutcome.Done);
        }
    }

    public Task<(string Email, string Title)?> FindJobOwnerAsync(int id, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var j = s.Jobs.FirstOrDefault(x => x.Id == id);
            return Task.FromResult<(string, string)?>(j is null ? null : ("employer@jobhot.test", j.Title));
        }
    }

    public Task<AdminOutcome> DeleteJobAsync(int id, CancellationToken ct)
    {
        lock (s.Gate) { s.Applications.RemoveAll(a => a.JobId == id); return Task.FromResult(s.Jobs.RemoveAll(j => j.Id == id) > 0 ? AdminOutcome.Done : AdminOutcome.NotFound); }
    }

    public Task<IReadOnlyList<AdminCategory>> ListCategoriesAsync(CancellationToken ct)
    {
        lock (s.Gate) return Task.FromResult<IReadOnlyList<AdminCategory>>(s.Categories.OrderBy(c => c.Id).Select(c => new AdminCategory(c.Id, c.Name, c.Icon, DateTime.UtcNow, s.Jobs.Count(j => j.CategoryId == c.Id))).ToList());
    }

    public Task<PagedResult<AdminCategory>> ListCategoriesPageAsync(int page, int pageSize, string? search, AdminSort? sort, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var all = s.Categories.Where(c => search is not { } t || Store.Contains(c.Name, t))
                .Select(c => new AdminCategory(c.Id, c.Name, c.Icon, DateTime.UtcNow, s.Jobs.Count(j => j.CategoryId == c.Id)));
            var rows = Sorted(all.OrderBy(c => c.Id).ToList(), sort, c => sort!.Key switch { "name" => c.Name, "jobs" => c.JobCount, _ => c.Id });
            return Task.FromResult(Page(rows, page, pageSize));
        }
    }

    private static List<T> Sorted<T>(List<T> rows, AdminSort? sort, Func<T, object?> key) =>
        sort is null ? rows : sort.Descending ? [.. rows.OrderByDescending(key)] : [.. rows.OrderBy(key)];

    public Task<int?> AddCategoryAsync(string name, string icon, CancellationToken ct)
    {
        lock (s.Gate)
        {
            if (s.Categories.Any(c => string.Equals(c.Name, name, StringComparison.OrdinalIgnoreCase))) return Task.FromResult<int?>(null);
            var id = s.NextCat++; s.Categories.Add((id, name, icon)); return Task.FromResult<int?>(id);
        }
    }

    public Task<AdminOutcome> UpdateCategoryAsync(int id, string name, string icon, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var i = s.Categories.FindIndex(c => c.Id == id);
            if (i < 0) return Task.FromResult(AdminOutcome.NotFound);
            if (s.Categories.Any(c => c.Id != id && string.Equals(c.Name, name, StringComparison.OrdinalIgnoreCase))) return Task.FromResult(AdminOutcome.NameTaken);
            s.Categories[i] = (id, name, icon); return Task.FromResult(AdminOutcome.Done);
        }
    }

    public Task<AdminOutcome> DeleteCategoryAsync(int id, CancellationToken ct)
    {
        lock (s.Gate) { foreach (var j in s.Jobs.Where(j => j.CategoryId == id)) j.CategoryId = null; return Task.FromResult(s.Categories.RemoveAll(c => c.Id == id) > 0 ? AdminOutcome.Done : AdminOutcome.NotFound); }
    }

    public Task<string?> DescribeUserAsync(int id, CancellationToken ct) { lock (s.Gate) { var u = s.Users.FirstOrDefault(x => x.Id == id); return Task.FromResult(u is null ? null : $"{u.FullName} <{u.Email}>"); } }
    public Task<string?> DescribeJobAsync(int id, CancellationToken ct) { lock (s.Gate) { var j = s.Jobs.FirstOrDefault(x => x.Id == id); return Task.FromResult(j is null ? null : $"{j.Title} — {j.Company}"); } }
    public Task<string?> DescribeCategoryAsync(int id, CancellationToken ct) { lock (s.Gate) { var c = s.Categories.FirstOrDefault(x => x.Id == id); return Task.FromResult(c.Id == 0 ? null : c.Name); } }

    public Task<PagedResult<ContactMessageRow>> ListContactMessagesAsync(string? search, int page, int pageSize, AdminSort? sort, CancellationToken ct, string? status = null)
    {
        lock (s.Gate)
        {
            var all = s.Messages.Where(m => status is null || m.Status == status).Where(m => search is not { } t || Store.Contains(m.Name, t) || Store.Contains(m.Email, t) || Store.Contains(m.Message, t)).OrderByDescending(m => m.Id).ToList();
            return Task.FromResult(Page(Sorted(all, sort, m => sort!.Key switch { "name" => m.Name, "email" => m.Email, _ => m.Id }), page, pageSize));
        }
    }

    public Task<string?> SetContactMessageStatusAsync(int id, string status, DateTime nowUtc, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var i = s.Messages.FindIndex(m => m.Id == id);
            if (i < 0) return Task.FromResult<string?>(null);
            var previous = s.Messages[i].Status;
            if (previous != status) s.Messages[i] = s.Messages[i] with { Status = status, ResolvedAt = status == ContactStatus.Resolved ? nowUtc : null };
            return Task.FromResult<string?>(previous);
        }
    }

    public Task<RatingSummary> GetRatingSummaryAsync(CancellationToken ct)
    {
        lock (s.Gate)
        {
            var dist = Enumerable.Range(1, 5).Select(n => s.Ratings.Count(r => r.Rating == n)).ToList();
            var count = dist.Sum();
            return Task.FromResult(new RatingSummary(count, count == 0 ? 0 : Math.Round((double)dist.Select((n, i) => n * (i + 1)).Sum() / count, 2), dist));
        }
    }

    public Task<PagedResult<RatingRow>> ListRatingsAsync(int? rating, int page, int pageSize, AdminSort? sort, CancellationToken ct)
    {
        lock (s.Gate) return Task.FromResult(Page(Sorted(s.Ratings.Where(r => rating is not { } n || r.Rating == n).OrderByDescending(r => r.Id).ToList(), sort, r => sort!.Key == "rating" ? r.Rating : r.Id), page, pageSize));
    }
}

public sealed class FakeAudit(Store s) : IAuditLog
{
    public Task RecordAsync(AuditEntry e, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var admin = s.Users.FirstOrDefault(u => u.Id == e.AdminId);
            s.Audit.Add(new AuditRow(s.NextAudit++, e.AdminId, admin?.FullName, admin?.Email, e.Action, e.TargetType, e.TargetId, e.TargetLabel, e.Details, e.CreatedAt));
        }
        return Task.CompletedTask;
    }

    public Task<PagedResult<AuditRow>> ListAsync(AuditQuery q, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var all = s.Audit.Where(a => q.Action is not { } act || a.Action == act)
                .Where(a => q.Search is not { } t || new[] { a.Action, a.TargetLabel, a.Details, a.AdminName, a.AdminEmail }.Any(v => v is not null && Store.Contains(v, t)))
                .OrderByDescending(a => a.Id).ToList();
            if (q.Sort is { Key: "action" } by) all = [.. by.Descending ? all.OrderByDescending(a => a.Action, StringComparer.Ordinal) : all.OrderBy(a => a.Action, StringComparer.Ordinal)];
            else if (q.Sort is { Descending: false }) all.Reverse();
            return Task.FromResult(new PagedResult<AuditRow>(all.Skip((q.Page - 1) * q.PageSize).Take(q.PageSize).ToList(), all.Count));
        }
    }
}

public sealed class FakeResets(Store s) : IPasswordResetRepository
{
    public Task<PasswordResetRecord?> FindLatestAsync(string email, CancellationToken ct)
    {
        lock (s.Gate) return Task.FromResult(s.Resets.Where(r => r.Email == email).OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id).Select(r => r.ToRecord()).FirstOrDefault());
    }

    public Task<int> CountSinceAsync(string email, DateTime sinceUtc, CancellationToken ct) { lock (s.Gate) return Task.FromResult(s.Resets.Count(r => r.Email == email && r.CreatedAt >= sinceUtc)); }

    public Task CreateAsync(NewPasswordReset n, CancellationToken ct)
    {
        lock (s.Gate)
        {
            foreach (var r in s.Resets.Where(r => r.Email == n.Email && r.UsedAt is null)) r.UsedAt = n.CreatedAt;
            s.Resets.Add(new FakeReset { Id = s.NextReset++, Email = n.Email, OtpHash = n.OtpHash, OtpExpiresAt = n.OtpExpiresAt, CreatedAt = n.CreatedAt });
        }
        return Task.CompletedTask;
    }

    public Task<PasswordResetRecord?> FindOpenOtpAsync(string email, DateTime nowUtc, CancellationToken ct)
    {
        lock (s.Gate)
            return Task.FromResult(s.Resets.Where(r => r.Email == email && r.UsedAt is null && r.VerifiedAt is null && r.OtpExpiresAt > nowUtc)
                .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id).Select(r => r.ToRecord()).FirstOrDefault());
    }

    public Task<int> RecordFailedAttemptAsync(int id, CancellationToken ct) { lock (s.Gate) return Task.FromResult(++s.Resets.First(r => r.Id == id).Attempts); }

    public Task CloseAsync(int id, DateTime nowUtc, CancellationToken ct) { lock (s.Gate) s.Resets.First(r => r.Id == id).UsedAt ??= nowUtc; return Task.CompletedTask; }

    public Task<bool> TryMarkVerifiedAsync(int id, string resetTokenHash, DateTime resetExpiresAt, DateTime nowUtc, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var r = s.Resets.First(x => x.Id == id);
            if (r.UsedAt is not null || r.VerifiedAt is not null || r.OtpExpiresAt <= nowUtc) return Task.FromResult(false);
            r.VerifiedAt = nowUtc; r.ResetTokenHash = resetTokenHash; r.ResetExpiresAt = resetExpiresAt;
            return Task.FromResult(true);
        }
    }

    public Task<PasswordResetRecord?> FindByResetTokenAsync(string resetTokenHash, CancellationToken ct) { lock (s.Gate) return Task.FromResult(s.Resets.Where(r => r.ResetTokenHash == resetTokenHash).Select(r => r.ToRecord()).FirstOrDefault()); }

    public Task<bool> TryConsumeAsync(int id, DateTime nowUtc, CancellationToken ct)
    {
        lock (s.Gate) { var r = s.Resets.First(x => x.Id == id); if (r.UsedAt is not null) return Task.FromResult(false); r.UsedAt = nowUtc; return Task.FromResult(true); }
    }

    public Task CloseAllAsync(string email, DateTime nowUtc, CancellationToken ct) { lock (s.Gate) foreach (var r in s.Resets.Where(r => r.Email == email && r.UsedAt is null)) r.UsedAt = nowUtc; return Task.CompletedTask; }
}

/// <summary>Bytes in a dictionary instead of a directory (the real one, LocalDiskFileStorage, is tested on its own).</summary>
public sealed class MemoryFileStorage : IFileStorage
{
    private readonly Dictionary<string, byte[]> _files = [];

    public Task WriteAsync(string key, ReadOnlyMemory<byte> content, CancellationToken ct) { lock (_files) _files[key] = content.ToArray(); return Task.CompletedTask; }
    public Task<byte[]?> ReadAsync(string key, CancellationToken ct) { lock (_files) return Task.FromResult(_files.GetValueOrDefault(key)); }
    public Task DeleteAsync(string key, CancellationToken ct) { lock (_files) _files.Remove(key); return Task.CompletedTask; }
    public int Count { get { lock (_files) return _files.Count; } }
}

public sealed class FakeFileCatalog(Store s) : IFileCatalog
{
    public Task<StoredFileInfo?> FindAvatarAsync(string storageKey, CancellationToken ct)
    {
        lock (s.Gate) return Task.FromResult(s.Files.TryGetValue(storageKey, out var f) && f.Kind == FileKinds.Avatar ? new StoredFileInfo(f.StorageKey, f.ContentType, f.OriginalName) : null);
    }
}

public sealed class FakeMessages : IMessageRepository
{
    private static readonly Conversation Row = new(1, 1, "Dev .NET", "ACME", "Nhà Tuyển Dụng", null, null, 0);
    public Task<List<Conversation>> ListAsync(int userId, CancellationToken ct) => Task.FromResult<List<Conversation>>([Row]);
    public Task<PagedResult<Conversation>> ListPageAsync(int userId, int page, int pageSize, CancellationToken ct) => Task.FromResult(new PagedResult<Conversation>([Row], 1));
    public Task<List<ChatMessage>?> HistoryAsync(int userId, int applicationId, int? before, CancellationToken ct) => Task.FromResult<List<ChatMessage>?>([new ChatMessage(1, "Chào bạn", DateTime.UtcNow, true, false)]);
    public Task<bool> SendAsync(int userId, int applicationId, string body, CancellationToken ct) => Task.FromResult(true);
    public Task<bool> ReadAsync(int userId, int applicationId, int through, CancellationToken ct) => Task.FromResult(true);
}

public static class Setup
{
    public static IServiceCollection AddFakes(this IServiceCollection services)
    {
        services.AddSingleton<Store>();
        services.AddSingleton<IPasswordService, FakePasswords>();
        services.AddSingleton<IHasher, FakeHasher>();
        services.AddSingleton<IEmailSender, FakeEmail>();
        services.AddSingleton<IUserRepository, FakeUsers>();
        services.AddSingleton<IJobRepository, FakeJobs>();
        services.AddSingleton<ICategoryRepository, FakeCategories>();
        services.AddSingleton<ISavedJobRepository, FakeSaved>();
        services.AddSingleton<JobHot.Application.Alerts.ISavedSearchRepository, FakeSavedSearches>();
        services.AddSingleton<JobHot.Application.Companies.ICompanyRepository, FakeCompanies>();
        services.AddSingleton<JobHot.Application.Companies.CompanyService>();
        services.AddSingleton<IApplicationRepository, FakeApplications>();
        services.AddSingleton<IFeedbackRepository, FakeFeedback>();
        services.AddSingleton<IEmployerRepository, FakeEmployer>();
        services.AddSingleton<IAdminRepository, FakeAdmin>();
        services.AddSingleton<IAuditLog, FakeAudit>();
        services.AddSingleton<IMessageRepository, FakeMessages>();
        services.AddSingleton<IPasswordResetRepository, FakeResets>();
        services.AddSingleton<IFileStorage, MemoryFileStorage>();
        services.AddSingleton<IFileCatalog, FakeFileCatalog>();
        services.AddSingleton<JobHot.Application.Billing.IBillingRepository, FakeBilling>();
        services.AddSingleton<JobHot.Application.Billing.IPaymentGateway, FakeGateway>();
        services.AddHealthChecks().AddCheck("database", () => Microsoft.Extensions.Diagnostics.HealthChecks.HealthCheckResult.Healthy(), tags: ["ready"]);
        return services;
    }
}

public sealed class FakeSavedSearches(Store s) : JobHot.Application.Alerts.ISavedSearchRepository
{
    private readonly List<JobHot.Application.Alerts.SavedSearch> _rows = [];
    private readonly HashSet<(int Search, int Job)> _covered = [];
    private int _next = 1;

    public Task<IReadOnlyList<JobHot.Application.Alerts.SavedSearch>> ListAsync(int userId, CancellationToken ct) { lock (s.Gate) return Task.FromResult<IReadOnlyList<JobHot.Application.Alerts.SavedSearch>>(_rows.Where(r => r.UserId == userId).Reverse().ToList()); }
    public Task<JobHot.Application.Alerts.SavedSearch> AddAsync(int userId, string label, string query, CancellationToken ct) { lock (s.Gate) { var row = new JobHot.Application.Alerts.SavedSearch(_next++, userId, label, query, false); _rows.Add(row); return Task.FromResult(row); } }
    public Task SetAlertsAsync(int id, bool on, CancellationToken ct) { lock (s.Gate) { var i = _rows.FindIndex(r => r.Id == id); if (i >= 0) _rows[i] = _rows[i] with { Alerts = on }; return Task.CompletedTask; } }
    public Task DeleteAsync(int userId, int id, CancellationToken ct) { lock (s.Gate) { _rows.RemoveAll(r => r.Id == id && r.UserId == userId); return Task.CompletedTask; } }
    public Task<IReadOnlyList<JobHot.Application.Alerts.AlertSubscription>> ListAlertingAsync(CancellationToken ct) { lock (s.Gate) return Task.FromResult<IReadOnlyList<JobHot.Application.Alerts.AlertSubscription>>(_rows.Where(r => r.Alerts).Select(r => new JobHot.Application.Alerts.AlertSubscription(r, s.Users.First(u => u.Id == r.UserId).Email, "Ứng Viên")).ToList()); }
    public Task<IReadOnlyList<int>> CoveredJobIdsAsync(int searchId, CancellationToken ct) { lock (s.Gate) return Task.FromResult<IReadOnlyList<int>>(_covered.Where(c => c.Search == searchId).Select(c => c.Job).ToList()); }
    public Task CoverAsync(int searchId, IReadOnlyList<int> jobIds, CancellationToken ct) { lock (s.Gate) { foreach (var job in jobIds) _covered.Add((searchId, job)); return Task.CompletedTask; } }
}

/// <summary>NEW-148 and NEW-185 over the in-memory store. A company's id is its employer's user id here.</summary>
public sealed class FakeCompanies(Store s) : JobHot.Application.Companies.ICompanyRepository
{
    private readonly List<(int User, int Company)> _follows = [];

    private bool Public(int id) => s.Users.Any(u => u.Id == id && u.Role == UserRole.Employer && u.Status == UserStatus.Active);

    private IEnumerable<FakeJob> Open() =>
        s.Jobs.Where(j => j.Status == JobStatus.Active && (j.Deadline is null || j.Deadline >= DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7))) && j.EmployerId is { } id && Public(id));

    private JobHot.Application.Companies.CompanySummary Summary(int id)
    {
        var own = Open().Where(j => j.EmployerId == id).ToList();
        var name = own.FirstOrDefault()?.Company ?? s.Jobs.FirstOrDefault(j => j.EmployerId == id)?.Company ?? "";
        return new(id, name, null, own.Count, own.Select(j => j.Location).Distinct().ToList());
    }

    private PagedResult<Job> Page(IEnumerable<FakeJob> jobs, int page, int size)
    {
        var all = jobs.OrderByDescending(j => j.CreatedAt).ToList();
        return new PagedResult<Job>(all.Skip((page - 1) * size).Take(size).Select(s.ToDomain).ToList(), all.Count);
    }

    public Task<PagedResult<JobHot.Application.Companies.CompanySummary>> ListAsync(string? search, int page, int pageSize, CancellationToken ct)
    {
        lock (s.Gate)
        {
            var all = Open().Select(j => j.EmployerId!.Value).Distinct().Select(Summary).Where(c => search is null || Store.Contains(c.Name, search)).OrderByDescending(c => c.OpenJobs).ThenBy(c => c.Id).ToList();
            return Task.FromResult(new PagedResult<JobHot.Application.Companies.CompanySummary>(all.Skip((page - 1) * pageSize).Take(pageSize).ToList(), all.Count));
        }
    }

    public Task<JobHot.Application.Companies.CompanyProfile?> FindAsync(int id, CancellationToken ct)
    {
        lock (s.Gate)
        {
            if (!Public(id) || !s.Jobs.Any(j => j.EmployerId == id && j.Status is JobStatus.Active or JobStatus.Closed)) return Task.FromResult<JobHot.Application.Companies.CompanyProfile?>(null);
            var c = Summary(id);
            return Task.FromResult<JobHot.Application.Companies.CompanyProfile?>(new(id, c.Name, null, null, null, null, null, null, c.OpenJobs));
        }
    }

    public Task<PagedResult<Job>> ListOpenJobsAsync(int companyId, int page, int pageSize, CancellationToken ct)
    {
        lock (s.Gate) return Task.FromResult(Page(Open().Where(j => j.EmployerId == companyId), page, pageSize));
    }

    public Task<IReadOnlyList<JobHot.Application.Companies.CompanySummary>> ListFollowedAsync(int userId, CancellationToken ct)
    {
        lock (s.Gate) return Task.FromResult<IReadOnlyList<JobHot.Application.Companies.CompanySummary>>(_follows.Where(f => f.User == userId && Public(f.Company)).Reverse().Select(f => Summary(f.Company)).ToList());
    }

    public Task<PagedResult<Job>> ListFollowedJobsAsync(int userId, int page, int pageSize, CancellationToken ct)
    {
        lock (s.Gate) return Task.FromResult(Page(Open().Where(j => _follows.Contains((userId, j.EmployerId!.Value))), page, pageSize));
    }

    public async Task<JobHot.Application.Companies.FollowOutcome> FollowAsync(int userId, int companyId, int limit, CancellationToken ct)
    {
        if (await FindAsync(companyId, ct) is null) return JobHot.Application.Companies.FollowOutcome.NotFound;
        lock (s.Gate)
        {
            if (_follows.Contains((userId, companyId))) return JobHot.Application.Companies.FollowOutcome.Done;
            if (_follows.Count(f => f.User == userId) >= limit) return JobHot.Application.Companies.FollowOutcome.LimitReached;
            _follows.Add((userId, companyId));
            return JobHot.Application.Companies.FollowOutcome.Done;
        }
    }

    public Task UnfollowAsync(int userId, int companyId, CancellationToken ct)
    {
        lock (s.Gate) _follows.Remove((userId, companyId));
        return Task.CompletedTask;
    }
}
