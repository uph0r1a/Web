using JobHot.Application.Abstractions;
using JobHot.Domain;
using Microsoft.EntityFrameworkCore;

namespace JobHot.Infrastructure.Persistence;

internal sealed class EfEmployerRepository(JobHotDbContext db) : IEmployerRepository
{
    // ---- company (stored on the employer's user row in the legacy schema) -----------------------------------------
    public Task<EmployerCompany?> GetCompanyAsync(int employerId, CancellationToken ct) =>
        db.Users.AsNoTracking().Where(u => u.Id == employerId)
            .Select(u => new EmployerCompany(u.FullName, u.Email, u.Company, u.Industry, u.Phone, u.Address, u.Bio, u.Website, u.CompanySize))
            .FirstOrDefaultAsync(ct);

    public async Task<bool> UpdateCompanyAsync(int employerId, CompanyUpdate update, CancellationToken ct)
    {
        // Same "update without loading" pattern as the seeker profile: only the named columns are written.
        var stub = new UserEntity
        {
            Id = employerId,
            Company = update.Company,
            Phone = update.Phone,
            Address = update.Address,
            Website = update.Website,
            CompanySize = update.CompanySize,
            Industry = update.Industry,
            Bio = update.Bio,
        };
        db.Users.Attach(stub);
        var entry = db.Entry(stub);

        foreach (var column in new[]
        {
            nameof(UserEntity.Company), nameof(UserEntity.Phone), nameof(UserEntity.Address), nameof(UserEntity.Website),
            nameof(UserEntity.CompanySize), nameof(UserEntity.Industry), nameof(UserEntity.Bio),
        })
        {
            entry.Property(column).IsModified = true;
        }

        if (update.Email is not null)
        {
            stub.Email = update.Email;
            entry.Property(nameof(UserEntity.Email)).IsModified = true;
        }

        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateConcurrencyException)
        {
            return false;
        }
    }

    // ---- jobs -----------------------------------------------------------------------------------------------------
    public async Task<PagedResult<EmployerJobSummary>> ListJobsAsync(int employerId, JobStatus? status, int page, int pageSize, CancellationToken ct)
    {
        var query = db.Jobs.AsNoTracking().Where(j => j.EmployerId == employerId);
        if (status is { } wanted) query = query.Where(j => j.Status == wanted);

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(j => j.CreatedAt).ThenBy(j => j.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(j => new EmployerJobSummary(
                j.Id, j.Title, j.Location, j.WorkType, j.Level, j.Salary, j.Status, j.Deadline, j.CreatedAt,
                j.Category == null ? null : j.Category.Name,
                db.Applications.Count(a => a.JobId == j.Id)))
            .ToListAsync(ct);

        return new PagedResult<EmployerJobSummary>(items, total);
    }

    public Task<Job?> FindOwnedJobAsync(int employerId, int jobId, CancellationToken ct) =>
        db.Jobs.AsNoTracking().Where(j => j.Id == jobId && j.EmployerId == employerId).Select(EfJobRepository.ToDomain).FirstOrDefaultAsync(ct);

    public Task<bool> CategoryExistsAsync(int categoryId, CancellationToken ct) => db.Categories.AnyAsync(c => c.Id == categoryId, ct);

    public async Task<int> CreateJobAsync(int employerId, NewJob job, CancellationToken ct)
    {
        var entity = new JobEntity
        {
            EmployerId = employerId,
            Status = JobStatus.Pending,
            Applicants = 0,
            Company = job.Company,
            CompanyWebsite = job.Website,
            CompanySize = job.CompanySize,
            CompanyField = job.Field,
            CompanyAddress = job.Address,
            CompanyDescription = job.CompanyDescription,
        };
        Apply(entity, job.Fields);
        db.Jobs.Add(entity);
        await db.SaveChangesAsync(ct);
        return entity.Id;
    }

    public async Task<bool> UpdateJobAsync(int employerId, int jobId, JobFields fields, CancellationToken ct)
    {
        var entity = await db.Jobs.FirstOrDefaultAsync(j => j.Id == jobId && j.EmployerId == employerId, ct);
        if (entity is null) return false;

        Apply(entity, fields);
        await db.SaveChangesAsync(ct);
        return true;
    }

    public async Task<bool> SetJobStatusAsync(int employerId, int jobId, JobStatus status, CancellationToken ct) =>
        await db.Jobs.Where(j => j.Id == jobId && j.EmployerId == employerId)
            .ExecuteUpdateAsync(setters => setters.SetProperty(j => j.Status, status), ct) > 0;

    public async Task<DeleteJobOutcome> DeleteJobWithoutApplicationsAsync(int employerId, int jobId, CancellationToken ct)
    {
        // One statement: the NOT EXISTS guard and the delete cannot be separated by a concurrent application.
        var deleted = await db.Jobs
            .Where(j => j.Id == jobId && j.EmployerId == employerId && !db.Applications.Any(a => a.JobId == j.Id))
            .ExecuteDeleteAsync(ct);
        if (deleted > 0) return DeleteJobOutcome.Deleted;

        var stillThere = await db.Jobs.AnyAsync(j => j.Id == jobId && j.EmployerId == employerId, ct);
        return stillThere ? DeleteJobOutcome.HasApplications : DeleteJobOutcome.NotFound;
    }

    private static void Apply(JobEntity entity, JobFields f)
    {
        entity.Title = f.Title;
        entity.Description = f.Description;
        entity.Requirements = f.Requirements;
        entity.Benefits = f.Benefits;
        entity.Responsibilities = f.Responsibilities;
        entity.Salary = f.Salary;
        entity.Location = f.Location;
        entity.WorkType = f.WorkType;
        entity.Level = f.Level;
        entity.CategoryId = f.CategoryId;
        entity.Quantity = f.Quantity;
        entity.Gender = f.Gender;
        entity.Experience = f.Experience;
        entity.Deadline = f.Deadline;
    }

    // ---- applicants -----------------------------------------------------------------------------------------------
    public async Task<PagedResult<Applicant>> ListApplicantsAsync(int employerId, int? jobId, ApplicationStatus? status, int page, int pageSize, CancellationToken ct)
    {
        var query = db.Applications.AsNoTracking().Where(a => a.Job.EmployerId == employerId);
        if (jobId is { } id) query = query.Where(a => a.JobId == id);
        if (status is { } wanted) query = query.Where(a => a.Status == wanted);

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(a => a.AppliedAt).ThenBy(a => a.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(a => new Applicant(
                a.Id, a.JobId, a.Job.Title, a.Status, a.AppliedAt, a.UserId,
                a.User.FullName, a.User.Email, a.User.Phone, a.User.Address, a.User.Position, a.User.Experience, a.User.Skills,
                a.User.CvData != null, a.User.CvName)) // `CvData != null` becomes IS NOT NULL: the CV bytes are never loaded for the list
            .ToListAsync(ct);

        return new PagedResult<Applicant>(items, total);
    }

    public async Task<bool> UpdateApplicationStatusAsync(int employerId, int applicationId, ApplicationStatus status, CancellationToken ct)
    {
        var owned = await db.Applications.AnyAsync(a => a.Id == applicationId && a.Job.EmployerId == employerId, ct);
        if (!owned) return false;

        await db.Applications.Where(a => a.Id == applicationId).ExecuteUpdateAsync(setters => setters.SetProperty(a => a.Status, status), ct);
        return true;
    }

    public Task<ApplicationCv?> FindApplicantCvAsync(int employerId, int applicationId, CancellationToken ct) =>
        db.Applications.AsNoTracking().Where(a => a.Id == applicationId && a.Job.EmployerId == employerId)
            .Select(a => new ApplicationCv(a.User.CvData, a.User.CvName))
            .FirstOrDefaultAsync(ct);

    public async Task<EmployerSummary> GetSummaryAsync(int employerId, CancellationToken ct)
    {
        // Six small indexed counts: simple enough that every one is a single COUNT(*) with no grouping.
        var active = await db.Jobs.CountAsync(j => j.EmployerId == employerId && j.Status == JobStatus.Active, ct);
        var pending = await db.Jobs.CountAsync(j => j.EmployerId == employerId && j.Status == JobStatus.Pending, ct);
        var closed = await db.Jobs.CountAsync(j => j.EmployerId == employerId && j.Status == JobStatus.Closed, ct);
        var applicants = await db.Applications.CountAsync(a => a.Job.EmployerId == employerId, ct);
        var fresh = await db.Applications.CountAsync(a => a.Job.EmployerId == employerId && a.Status == ApplicationStatus.New, ct);
        var shortlisted = await db.Applications.CountAsync(a => a.Job.EmployerId == employerId && a.Status == ApplicationStatus.Shortlisted, ct);

        return new EmployerSummary(active, pending, closed, applicants, fresh, shortlisted);
    }
}
