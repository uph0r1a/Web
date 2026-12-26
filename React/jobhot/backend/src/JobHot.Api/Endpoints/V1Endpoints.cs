using System.Security.Claims;
using JobHot.Api.ErrorTracking;
using JobHot.Api.Infrastructure;
using JobHot.Application.Account;
using JobHot.Application.Abstractions;
using JobHot.Application.Admin;
using JobHot.Application.Auth;
using JobHot.Application.Categories;
using JobHot.Application.Employer;
using JobHot.Application.Feedback;
using JobHot.Application.Files;
using JobHot.Application.Jobs;
using JobHot.Application.Seeker;
using JobHot.Domain;
using Microsoft.AspNetCore.Mvc;
using Error = JobHot.Application.Common.Error;
using ErrorKind = JobHot.Application.Common.ErrorKind;
using Paging = JobHot.Application.Common.Paging;

namespace JobHot.Api.Endpoints;

/// <summary>The target REST API (TODO §9 endpoint mapping). Only the slices migrated so far are mapped.</summary>
public static class V1Endpoints
{
    public static IEndpointRouteBuilder MapV1(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup("/api/v1");
        api.MapMessages();
        api.MapBilling();
        api.MapAccount();
        api.MapSavedSearches();
        api.MapCompanies();

        api.MapGet("/jobs", async ([AsParameters] JobsQuery query, JobQueryService jobs, CancellationToken ct) =>
        {
            var page = Math.Max(1, query.Page ?? 1);
            var pageSize = Math.Clamp(query.PageSize ?? 20, 1, JobQueryService.MaxPageSize);
            var criteria = new JobSearchCriteria(query.Keyword, query.WorkType, query.Level, query.Location, query.Category, page, pageSize);
            var result = await jobs.SearchAsync(criteria, ct);

            return TypedResults.Ok(new PagedDto<JobDto>(result.Items.Select(JobDto.From).ToList(), page, pageSize, result.Total));
        })
            .Problems(400);

        // Avatars are public by design: the URL carries 128 random bits, so it cannot be guessed. The key never repeats (every upload gets a new
        // one), which is why the response can be cached for a year. The type is the one detected from the bytes at upload, never the client's.
        // CVs are NOT served here: they go through the employer endpoint below, behind authorisation.
        api.MapGet("/avatars/{key}", async (string key, AvatarService avatars, HttpContext http, CancellationToken ct) =>
        {
            var result = await avatars.GetAsync(key, ct);
            if (!result.IsSuccess) return ErrorResults.Problem(result.Error);

            http.Response.Headers.CacheControl = "public, max-age=31536000, immutable";
            return Results.File(result.Value.Content, result.Value.ContentType);
        })
            .Produces<Stream>(StatusCodes.Status200OK, "image/png", "image/jpeg", "image/gif", "image/webp")
            .Problems(404);

        api.MapGet("/jobs/{id:int}", async (int id, JobQueryService jobs, CancellationToken ct) =>
        {
            var result = await jobs.GetAsync(id, ct);
            return result.IsSuccess
                ? Results.Ok(new JobDetailDto(JobDto.From(result.Value.Job), result.Value.Related.Select(RelatedJobDto.From).ToList()))
                : ErrorResults.Problem(result.Error);
        })
            .Produces<JobDetailDto>()
            .Problems(400, 404);

        api.MapGet("/categories", async (int? page, int? pageSize, CategoryQueryService categories, CancellationToken ct) =>
        {
            var currentPage = Paging.Page(page);
            var size = Math.Clamp(pageSize ?? 50, 1, Paging.MaxPageSize);
            var result = await categories.ListPageAsync(currentPage, size, ct);
            return TypedResults.Ok(new PagedDto<CategoryDto>(result.Items.Select(CategoryDto.From).ToList(), currentPage, size, result.Total));
        })
            .Problems(400);

        api.MapGet("/stats", async (JobQueryService jobs, CancellationToken ct) =>
        {
            var stats = await jobs.GetStatsAsync(ct);
            return TypedResults.Ok(new StatsDto(stats.Jobs, stats.Companies, stats.Candidates));
        });

        var auth = api.MapGroup("/auth");

        auth.MapPost("/login", async ([FromBody] LoginRequest request, HttpContext http, AuthService service, AccountService accounts, AccessTokenIssuer tokens, CancellationToken ct) =>
        {
            var result = await service.LoginAsync(request.Email, request.Password, ct);
            if (!result.IsSuccess) return ErrorResults.Problem(result.Error);

            var session = await accounts.StartSessionAsync(result.Value.Id, http.Request.Headers.UserAgent.ToString(), tokens.Lifetime, ct);
            var issued = tokens.Issue(result.Value, session);

            // The web front end never sees the token (SEC-10): it goes into an HttpOnly cookie and the body carries only the user.
            if (SessionCookie.IsBrowserClient(http.Request))
            {
                SessionCookie.Write(http, issued.Token, issued.ExpiresInSeconds, request.RememberMe == true);
                return Results.Ok(new LoginResponse(null, "Cookie", issued.ExpiresInSeconds, UserDto.From(result.Value)));
            }

            return Results.Ok(new LoginResponse(issued.Token, "Bearer", issued.ExpiresInSeconds, UserDto.From(result.Value)));
        })
            .Produces<LoginResponse>()
            .Problems(400, 401, 403);

        // Ends the browser session: the cookie is cleared. The ticket itself still verifies until it expires or the password changes (SEC-09 / NEW-163 are open).
        auth.MapPost("/logout", async (HttpContext http, AccountService accounts, CancellationToken ct) =>
        {
            // FEAT-06: the token stops working too, not only the cookie.
            if (http.User.TryGetId(out var id) && http.User.GetSessionId() is { } sid) await accounts.EndSessionAsync(id, sid, ct);
            SessionCookie.Clear(http);
            return Results.NoContent();
        })
            .Produces(StatusCodes.Status204NoContent);

        // JSON, or multipart/form-data with the same fields and an optional "avatar" file (API-06).
        auth.MapPost("/register", async (HttpContext http, AuthService service, CancellationToken ct) =>
        {
            var request = await ReadRegisterAsync(http.Request, ct);
            if (request is null) return ErrorResults.Problem(new Error(ErrorKind.Validation, "bad_request", "Yêu cầu không hợp lệ."));

            var result = await service.RegisterAsync(request, ct);
            return result.IsSuccess
                ? Results.Created((string?)null, new RegisterResponse(JobHot.Domain.DbEnum.ToDb(result.Value)))
                : ErrorResults.Problem(result.Error);
        })
            .Accepts<RegisterBody>("application/json", "multipart/form-data")
            .WithMetadata(new FormContract(typeof(RegisterForm)), new RequestSizeLimitAttribute(Uploads.AvatarRequestBytes))
            .Produces<RegisterResponse>(StatusCodes.Status201Created)
            .Problems(400, 409, 413);

        // "Forgot password": e-mail -> code -> reset token -> new password. Rate-limited with the other auth routes (see RateLimiting.cs).
        auth.MapPost("/password-reset", async ([FromBody] ForgotPasswordBody body, PasswordResetService service, CancellationToken ct) =>
        {
            var result = await service.RequestAsync(body.Email, ct);
            return result.IsSuccess ? Results.Accepted() : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status202Accepted)
            .Problems(400);

        auth.MapPost("/password-reset/verify", async ([FromBody] VerifyOtpBody body, PasswordResetService service, CancellationToken ct) =>
        {
            var result = await service.VerifyAsync(body.Email, body.Otp, ct);
            return result.IsSuccess ? Results.Ok(new VerifyOtpResponse(result.Value)) : ErrorResults.Problem(result.Error);
        })
            .Produces<VerifyOtpResponse>()
            .Problems(400);

        auth.MapPost("/password-reset/confirm", async ([FromBody] ResetPasswordBody body, PasswordResetService service, CancellationToken ct) =>
        {
            var result = await service.ResetAsync(body.Email, body.Password, body.VerificationToken, ct);
            return result.IsSuccess ? Results.NoContent() : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status204NoContent)
            .Problems(400, 401, 404);

        // Identity comes from the token, never from client-side storage (SEC-10), and is re-checked against the database (SEC-09).
        api.MapGet("/me", async (ClaimsPrincipal principal, AuthService service, CancellationToken ct) =>
        {
            var result = await service.GetCurrentAsync(principal.GetId(), ct);
            return result.IsSuccess ? Results.Ok(UserDto.From(result.Value)) : ErrorResults.Problem(result.Error);
        }).RequireRole()
            .Produces<UserDto>();

        // Anonymous forms; each has its own per-IP hourly limit (see RateLimiting.cs).
        api.MapPost("/contact", async ([FromBody] ContactBody body, HttpContext http, FeedbackService feedback, CancellationToken ct) =>
        {
            var result = await feedback.SubmitContactAsync(body.Name, body.Email, body.Message, http.Connection.RemoteIpAddress?.ToString(), ct);
            return result.IsSuccess ? Results.Accepted() : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status202Accepted)
            .Problems(400);

        api.MapPost("/ratings", async ([FromBody] RatingBody body, HttpContext http, FeedbackService feedback, CancellationToken ct) =>
        {
            var result = await feedback.SubmitRatingAsync(body.Rating, body.Comment, http.Connection.RemoteIpAddress?.ToString(), ct);
            return result.IsSuccess ? Results.StatusCode(StatusCodes.Status201Created) : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status201Created)
            .Problems(400);

        api.MapGet("/ratings/featured", async (FeedbackService feedback, CancellationToken ct) =>
            TypedResults.Ok((await feedback.FeaturedAsync(ct)).Select(FeaturedRatingDto.From).ToList()));

        api.MapClientErrors(); // DEP-22: the browser reports uncaught errors here; the API scrubs and forwards them

        MapSeeker(api);
        MapEmployer(api);
        MapAdmin(api);

        return app;
    }

    private static async Task<RegisterRequest?> ReadRegisterAsync(HttpRequest request, CancellationToken ct)
    {
        if (Uploads.IsMultipart(request))
        {
            var form = await Uploads.ReadFormAsync(request, Uploads.AvatarRequestBytes, ct);
            if (form is null) return null;

            var file = form.Files.GetFile("avatar");
            var avatar = file is { Length: > 0 } ? await Uploads.ReadAllAsync(file, ct) : null;
            return new RegisterRequest(form["fullName"], form["email"], form["password"], form["role"], form["industry"], form["company"], avatar,
                string.Equals(form["acceptTerms"], "true", StringComparison.OrdinalIgnoreCase));
        }

        if (!request.HasJsonContentType()) return null; // routing already answers 415 for other types

        try
        {
            var body = await request.ReadFromJsonAsync<RegisterBody>(ct);
            return body is null ? null : new RegisterRequest(body.FullName, body.Email, body.Password, body.Role, body.Industry, body.Company, null, body.AcceptTerms);
        }
        catch (System.Text.Json.JsonException)
        {
            return null;
        }
    }

    private static void MapEmployer(RouteGroupBuilder api)
    {
        // Every route here is for an active employer, and every query is scoped to that employer's own jobs and applicants.
        var employer = api.MapGroup("/employer");
        employer.RequireRoles(UserRole.Employer);

        employer.MapGet("/company", async (ClaimsPrincipal user, EmployerService service, CancellationToken ct) =>
        {
            var result = await service.GetCompanyAsync(user.GetId(), ct);
            return result.IsSuccess ? Results.Ok(EmployerCompanyDto.From(result.Value)) : ErrorResults.Problem(result.Error);
        })
            .Produces<EmployerCompanyDto>()
            .Problems(404);

        employer.MapPut("/company", async ([FromBody] CompanyBody body, ClaimsPrincipal user, EmployerService service, CancellationToken ct) =>
        {
            var result = await service.UpdateCompanyAsync(user.GetId(), new UpdateCompanyCommand(body.Company, body.Email, body.Phone, body.Address, body.Website, body.CompanySize, body.Industry, body.Bio), ct);
            return result.IsSuccess ? Results.Ok(EmployerCompanyDto.From(result.Value)) : ErrorResults.Problem(result.Error);
        })
            .Produces<EmployerCompanyDto>()
            .Problems(400, 404, 409);

        employer.MapGet("/summary", async (ClaimsPrincipal user, EmployerService service, CancellationToken ct) =>
            TypedResults.Ok(EmployerSummaryDto.From(await service.GetSummaryAsync(user.GetId(), ct))));

        employer.MapGet("/jobs", async (string? status, int? page, int? pageSize, ClaimsPrincipal user, EmployerService service, CancellationToken ct) =>
        {
            var result = await service.ListJobsAsync(user.GetId(), status, page, pageSize, ct);
            var size = Math.Clamp(pageSize ?? 20, 1, EmployerService.MaxPageSize);
            return TypedResults.Ok(new PagedDto<EmployerJobSummaryDto>(result.Items.Select(EmployerJobSummaryDto.From).ToList(), Math.Max(1, page ?? 1), size, result.Total));
        })
            .Problems(400);

        employer.MapPost("/jobs", async ([FromBody] EmployerJobBody body, ClaimsPrincipal user, EmployerService service, CancellationToken ct) =>
        {
            var result = await service.CreateJobAsync(user.GetId(), ToCommand(body), ct);
            return result.IsSuccess
                ? Results.Created($"/api/v1/employer/jobs/{result.Value.Id}", JobDto.From(result.Value))
                : ErrorResults.Problem(result.Error);
        })
            .Produces<JobDto>(StatusCodes.Status201Created)
            .Problems(400, 404);

        employer.MapGet("/jobs/{id:int}", async (int id, ClaimsPrincipal user, EmployerService service, CancellationToken ct) =>
        {
            var result = await service.GetJobAsync(user.GetId(), id, ct);
            return result.IsSuccess ? Results.Ok(JobDto.From(result.Value)) : ErrorResults.Problem(result.Error);
        })
            .Produces<JobDto>()
            .Problems(404);

        employer.MapPut("/jobs/{id:int}", async (int id, [FromBody] EmployerJobBody body, ClaimsPrincipal user, EmployerService service, CancellationToken ct) =>
        {
            var result = await service.UpdateJobAsync(user.GetId(), id, ToCommand(body), ct);
            return result.IsSuccess ? Results.Ok(JobDto.From(result.Value)) : ErrorResults.Problem(result.Error);
        })
            .Produces<JobDto>()
            .Problems(400, 404);

        employer.MapDelete("/jobs/{id:int}", async (int id, ClaimsPrincipal user, EmployerService service, CancellationToken ct) =>
        {
            var result = await service.DeleteJobAsync(user.GetId(), id, ct);
            return result.IsSuccess ? Results.NoContent() : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status204NoContent)
            .Problems(404, 409);

        employer.MapPost("/jobs/{id:int}/close", async (int id, ClaimsPrincipal user, EmployerService service, CancellationToken ct) =>
        {
            var result = await service.CloseJobAsync(user.GetId(), id, ct);
            return result.IsSuccess ? Results.NoContent() : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status204NoContent)
            .Problems(404);

        employer.MapPost("/jobs/{id:int}/reopen", async (int id, ClaimsPrincipal user, EmployerService service, CancellationToken ct) =>
        {
            var result = await service.ReopenJobAsync(user.GetId(), id, ct);
            return result.IsSuccess ? Results.NoContent() : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status204NoContent)
            .Problems(404, 409);

        employer.MapGet("/jobs/{id:int}/applications", async (int id, string? status, int? page, int? pageSize, ClaimsPrincipal user, EmployerService service, CancellationToken ct) =>
        {
            var owned = await service.GetJobAsync(user.GetId(), id, ct);
            return owned.IsSuccess ? await ListApplicantsAsync(user, service, id, status, page, pageSize, ct) : ErrorResults.Problem(owned.Error);
        })
            .Produces<PagedDto<ApplicantDto>>()
            .Problems(400, 404);

        employer.MapGet("/applications", (int? jobId, string? status, int? page, int? pageSize, ClaimsPrincipal user, EmployerService service, CancellationToken ct) =>
            ListApplicantsAsync(user, service, jobId, status, page, pageSize, ct))
            .Produces<PagedDto<ApplicantDto>>()
            .Problems(400);

        employer.MapPatch("/applications/{id:int}", async (int id, [FromBody] StatusBody body, ClaimsPrincipal user, EmployerService service, CancellationToken ct) =>
        {
            var result = await service.SetApplicationStatusAsync(user.GetId(), id, body.Status, ct);
            return result.IsSuccess ? Results.NoContent() : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status204NoContent)
            .Problems(400, 404);

        // The CV comes from file storage (older rows: the stored data URL) and is sent as a download (never rendered inline); only the job's owner can fetch it.
        employer.MapGet("/applications/{id:int}/cv", async (int id, ClaimsPrincipal user, EmployerService service, CancellationToken ct) =>
        {
            var result = await service.GetCvAsync(user.GetId(), id, ct);
            return result.IsSuccess
                ? Results.File(result.Value.Content, result.Value.ContentType, result.Value.FileName)
                : ErrorResults.Problem(result.Error);
        })
            .Produces<Stream>(StatusCodes.Status200OK, "application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/octet-stream")
            .Problems(404);
    }

    private static void MapAdmin(RouteGroupBuilder api)
    {
        // Moderation. Active administrators only (checked in the database on every request); administrator accounts themselves
        // can neither be edited nor deleted here, and nobody can be promoted to administrator (ADR 0005).
        var admin = api.MapGroup("/admin");
        admin.RequireRoles(UserRole.Admin);

        admin.MapGet("/stats", async (AdminService service, CancellationToken ct) =>
            TypedResults.Ok(AdminStatsDto.From(await service.GetStatsAsync(ct))));

        admin.MapGet("/analytics", async (AdminService service, CancellationToken ct) =>
            TypedResults.Ok(new AdminAnalyticsDto((await service.GetActivityAsync(ct)).Select(m => new AdminActivityDto(m.Month, m.Users, m.Jobs, m.Applications)).ToList())));

        admin.MapGet("/users", async (string? search, string? role, string? status, int? page, int? pageSize, string? sort, AdminService service, CancellationToken ct) =>
        {
            var currentPage = Math.Max(1, page ?? 1);
            var size = Math.Clamp(pageSize ?? 20, 1, AdminService.MaxPageSize);
            if (!AdminSort.TryParse(sort, AdminSort.UserKeys, out var order)) return ErrorResults.Problem(new Error(ErrorKind.Validation, "admin.invalid_sort", "Cột sắp xếp không hợp lệ."));
            var result = await service.ListUsersAsync(search, role, status, currentPage, size, ct, order);
            return Results.Ok(new PagedDto<AdminUserDto>(result.Items.Select(AdminUserDto.From).ToList(), currentPage, size, result.Total));
        })
            .Produces<PagedDto<AdminUserDto>>()
            .Problems(400);

        admin.MapPatch("/users/{id:int}", async (ClaimsPrincipal user, int id, [FromBody] AdminUserBody body, AdminService service, CancellationToken ct) =>
        {
            var result = await service.UpdateUserAsync(user.GetId(), id, new UpdateUserCommand(body.FullName, body.Email, body.Role, body.Status), ct);
            return result.IsSuccess ? Results.NoContent() : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status204NoContent)
            .Problems(400, 403, 404, 409);

        admin.MapDelete("/users/{id:int}", async (ClaimsPrincipal user, int id, AdminService service, CancellationToken ct) =>
        {
            var result = await service.DeleteUserAsync(user.GetId(), id, ct);
            return result.IsSuccess ? Results.NoContent() : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status204NoContent)
            .Problems(400, 403, 404);

        admin.MapGet("/jobs", async (string? search, string? status, int? page, int? pageSize, string? sort, AdminService service, CancellationToken ct) =>
        {
            var currentPage = Math.Max(1, page ?? 1);
            var size = Math.Clamp(pageSize ?? 20, 1, AdminService.MaxPageSize);
            if (!AdminSort.TryParse(sort, AdminSort.JobKeys, out var order)) return ErrorResults.Problem(new Error(ErrorKind.Validation, "admin.invalid_sort", "Cột sắp xếp không hợp lệ."));
            var result = await service.ListJobsAsync(search, status, currentPage, size, ct, order);
            return Results.Ok(new PagedDto<AdminJobDto>(result.Items.Select(AdminJobDto.From).ToList(), currentPage, size, result.Total));
        })
            .Produces<PagedDto<AdminJobDto>>()
            .Problems(400);

        admin.MapPatch("/jobs/{id:int}", async (ClaimsPrincipal user, int id, [FromBody] AdminJobBody body, AdminService service, CancellationToken ct) =>
        {
            var result = await service.UpdateJobAsync(user.GetId(), id, new UpdateAdminJobCommand(body.Status, body.Title, body.Company, body.Location, body.Salary), ct);
            return result.IsSuccess ? Results.NoContent() : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status204NoContent)
            .Problems(400, 404);

        admin.MapPost("/jobs/{id:int}/approve", async (ClaimsPrincipal user, int id, AdminService service, CancellationToken ct) =>
        {
            var result = await service.ApproveJobAsync(user.GetId(), id, ct);
            return result.IsSuccess ? Results.NoContent() : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status204NoContent)
            .Problems(404, 409);

        admin.MapPost("/jobs/{id:int}/reject", async (ClaimsPrincipal user, int id, [FromBody] RejectJobBody body, AdminService service, CancellationToken ct) =>
        {
            var result = await service.RejectJobAsync(user.GetId(), id, body.Reason, ct);
            return result.IsSuccess ? Results.NoContent() : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status204NoContent)
            .Problems(400, 404, 409);

        admin.MapPost("/jobs/{id:int}/reopen", async (ClaimsPrincipal user, int id, AdminService service, CancellationToken ct) =>
        {
            var result = await service.ReopenJobAsync(user.GetId(), id, ct);
            return result.IsSuccess ? Results.NoContent() : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status204NoContent)
            .Problems(404, 409);

        admin.MapDelete("/jobs/{id:int}", async (ClaimsPrincipal user, int id, AdminService service, CancellationToken ct) =>
        {
            var result = await service.DeleteJobAsync(user.GetId(), id, ct);
            return result.IsSuccess ? Results.NoContent() : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status204NoContent)
            .Problems(404);

        admin.MapGet("/categories", async (string? search, string? sort, int? page, int? pageSize, AdminService service, CancellationToken ct) =>
        {
            if (!AdminSort.TryParse(sort, AdminSort.CategoryKeys, out var order)) return ErrorResults.Problem(new Error(ErrorKind.Validation, "admin.invalid_sort", "Cột sắp xếp không hợp lệ."));
            var currentPage = Paging.Page(page);
            var size = Math.Clamp(pageSize ?? 20, 1, Paging.MaxPageSize);
            var result = await service.ListCategoriesPageAsync(currentPage, size, ct, search, order);
            return Results.Ok(new PagedDto<AdminCategoryDto>(result.Items.Select(AdminCategoryDto.From).ToList(), currentPage, size, result.Total));
        })
            .Produces<PagedDto<AdminCategoryDto>>()
            .Problems(400);

        admin.MapPost("/categories", async (ClaimsPrincipal user, [FromBody] CategoryBody body, AdminService service, CancellationToken ct) =>
        {
            var result = await service.AddCategoryAsync(user.GetId(), new CategoryCommand(body.Name, body.Icon), ct);
            return result.IsSuccess ? Results.Created($"/api/v1/admin/categories/{result.Value}", new CategoryCreatedDto(result.Value)) : ErrorResults.Problem(result.Error);
        })
            .Produces<CategoryCreatedDto>(StatusCodes.Status201Created)
            .Problems(400, 409);

        admin.MapPut("/categories/{id:int}", async (ClaimsPrincipal user, int id, [FromBody] CategoryBody body, AdminService service, CancellationToken ct) =>
        {
            var result = await service.UpdateCategoryAsync(user.GetId(), id, new CategoryCommand(body.Name, body.Icon), ct);
            return result.IsSuccess ? Results.NoContent() : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status204NoContent)
            .Problems(400, 404, 409);

        admin.MapDelete("/categories/{id:int}", async (ClaimsPrincipal user, int id, AdminService service, CancellationToken ct) =>
        {
            var result = await service.DeleteCategoryAsync(user.GetId(), id, ct);
            return result.IsSuccess ? Results.NoContent() : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status204NoContent)
            .Problems(400, 404);
    

        // ---- contact inbox and audit trail --------------------------------------------------------------------------
        admin.MapGet("/messages", async (string? search, string? status, string? sort, int? page, int? pageSize, AdminService service, CancellationToken ct) =>
        {
            if (!AdminSort.TryParse(sort, AdminSort.MessageKeys, out var order)) return ErrorResults.Problem(new Error(ErrorKind.Validation, "admin.invalid_sort", "Cột sắp xếp không hợp lệ."));
            var currentPage = Math.Max(1, page ?? 1);
            var size = Math.Clamp(pageSize ?? 20, 1, AdminService.MaxPageSize);
            var result = await service.ListMessagesAsync(search, currentPage, size, ct, order, status);
            return result.IsSuccess
                ? Results.Ok(new PagedDto<ContactMessageDto>(result.Value!.Items.Select(ContactMessageDto.From).ToList(), currentPage, size, result.Value!.Total))
                : ErrorResults.Problem(result.Error);
        })
            .Produces<PagedDto<ContactMessageDto>>()
            .Problems(400);

        admin.MapPut("/messages/{id:int}/status", async (int id, [FromBody] ContactStatusBody body, ClaimsPrincipal user, AdminService service, CancellationToken ct) =>
        {
            var result = await service.SetMessageStatusAsync(user.GetId(), id, body.Status, ct);
            return result.IsSuccess ? Results.NoContent() : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status204NoContent)
            .Problems(400, 404);

        admin.MapGet("/ratings/summary", async (AdminService service, CancellationToken ct) =>
            TypedResults.Ok(RatingSummaryDto.From(await service.GetRatingSummaryAsync(ct))));

        admin.MapGet("/ratings", async (int? rating, string? sort, int? page, int? pageSize, AdminService service, CancellationToken ct) =>
        {
            if (!AdminSort.TryParse(sort, AdminSort.RatingKeys, out var order)) return ErrorResults.Problem(new Error(ErrorKind.Validation, "admin.invalid_sort", "Cột sắp xếp không hợp lệ."));
            var currentPage = Math.Max(1, page ?? 1);
            var size = Math.Clamp(pageSize ?? 20, 1, AdminService.MaxPageSize);
            var result = await service.ListRatingsAsync(rating, currentPage, size, ct, order);
            return Results.Ok(new PagedDto<RatingDto>(result.Items.Select(RatingDto.From).ToList(), currentPage, size, result.Total));
        })
            .Produces<PagedDto<RatingDto>>()
            .Problems(400);

        admin.MapPut("/ratings/{id:int}/publication", async (int id, [FromBody] RatingPublicationBody body, ClaimsPrincipal user, AdminService service, CancellationToken ct) =>
        {
            var result = await service.SetRatingPublishedAsync(user.GetId(), id, body.Published, ct);
            return result.IsSuccess ? Results.NoContent() : ErrorResults.Problem(result.Error);
        })
            .Produces(StatusCodes.Status204NoContent)
            .Problems(400, 404);

        admin.MapGet("/audit-log", async (string? action, string? search, string? sort, int? page, int? pageSize, AdminService service, CancellationToken ct) =>
        {
            if (!AdminSort.TryParse(sort, AdminSort.AuditKeys, out var order)) return ErrorResults.Problem(new Error(ErrorKind.Validation, "admin.invalid_sort", "Cột sắp xếp không hợp lệ."));
            var currentPage = Math.Max(1, page ?? 1);
            var size = Math.Clamp(pageSize ?? 20, 1, AdminService.MaxPageSize);
            var result = await service.ListAuditAsync(action, currentPage, size, ct, search, order);
            return Results.Ok(new PagedDto<AuditEntryDto>(result.Items.Select(AuditEntryDto.From).ToList(), currentPage, size, result.Total));
        })
            .Produces<PagedDto<AuditEntryDto>>()
            .Problems(400);
    }

    private static async Task<IResult> ListApplicantsAsync(ClaimsPrincipal user, EmployerService service, int? jobId, string? status, int? page, int? pageSize, CancellationToken ct)
    {
        var result = await service.ListApplicantsAsync(user.GetId(), jobId, status, page, pageSize, ct);
        if (!result.IsSuccess) return ErrorResults.Problem(result.Error);

        var size = Math.Clamp(pageSize ?? 20, 1, EmployerService.MaxPageSize);
        return Results.Ok(new PagedDto<ApplicantDto>(result.Value.Items.Select(ApplicantDto.From).ToList(), Math.Max(1, page ?? 1), size, result.Value.Total));
    }

    private static JobCommand ToCommand(EmployerJobBody b) =>
        new(b.Title, b.Description, b.Requirements, b.Benefits, b.Responsibilities, b.Salary, b.Location, b.WorkType, b.Level, b.CategoryId, b.Quantity, b.Gender, b.Experience, b.Deadline, b.SalaryMin, b.SalaryMax, b.SalaryCurrency, b.SalaryNegotiable, b.WorkMode);

    private static void MapSeeker(RouteGroupBuilder api)
    {
        api.MapPost("/jobs/{id:int}/applications", async (int id, ClaimsPrincipal user, SeekerService seeker, CancellationToken ct) =>
        {
            var result = await seeker.ApplyAsync(user.GetId(), id, ct);
            return result.IsSuccess ? Results.StatusCode(StatusCodes.Status201Created) : ErrorResults.Problem(result.Error);
        }).RequireRole(UserRole.User)
            .Produces(StatusCodes.Status201Created)
            .Problems(400, 404, 409);

        var me = api.MapGroup("/me");

        me.MapGet("/saved-jobs", async (int? page, int? pageSize, ClaimsPrincipal user, SeekerService seeker, CancellationToken ct) =>
        {
            var currentPage = Paging.Page(page);
            var size = Math.Clamp(pageSize ?? 20, 1, Paging.MaxPageSize);
            var result = await seeker.ListSavedPageAsync(user.GetId(), currentPage, size, ct);
            return TypedResults.Ok(new PagedDto<SavedJobDto>(result.Items.Select(SavedJobDto.From).ToList(), currentPage, size, result.Total));
        }).RequireRole(UserRole.User)
            .Problems(400);

        me.MapGet("/recommended-jobs", async (int? limit, ClaimsPrincipal user, SeekerService seeker, CancellationToken ct) =>
            TypedResults.Ok((await seeker.ListRecommendedAsync(user.GetId(), limit, ct)).Select(JobDto.From).ToList())).RequireRole(UserRole.User)
            .Problems(400);

        me.MapPut("/saved-jobs/{jobId:int}", async (int jobId, ClaimsPrincipal user, SeekerService seeker, CancellationToken ct) =>
        {
            var result = await seeker.SaveJobAsync(user.GetId(), jobId, ct);
            return result.IsSuccess ? Results.NoContent() : ErrorResults.Problem(result.Error);
        }).RequireRole(UserRole.User)
            .Produces(StatusCodes.Status204NoContent)
            .Problems(400, 404);

        me.MapDelete("/saved-jobs/{jobId:int}", async (int jobId, ClaimsPrincipal user, SeekerService seeker, CancellationToken ct) =>
        {
            var result = await seeker.UnsaveJobAsync(user.GetId(), jobId, ct);
            return result.IsSuccess ? Results.NoContent() : ErrorResults.Problem(result.Error);
        }).RequireRole(UserRole.User)
            .Produces(StatusCodes.Status204NoContent)
            .Problems(400);

        me.MapGet("/applications", async (int? page, int? pageSize, ClaimsPrincipal user, SeekerService seeker, CancellationToken ct) =>
        {
            var currentPage = Paging.Page(page);
            var size = Math.Clamp(pageSize ?? 20, 1, Paging.MaxPageSize);
            var result = await seeker.ListApplicationsPageAsync(user.GetId(), currentPage, size, ct);
            return TypedResults.Ok(new PagedDto<ApplicationDto>(result.Items.Select(ApplicationDto.From).ToList(), currentPage, size, result.Total));
        }).RequireRole(UserRole.User)
            .Problems(400);

        me.MapGet("/jobs/{jobId:int}/state", async (int jobId, ClaimsPrincipal user, SeekerService seeker, CancellationToken ct) =>
        {
            var result = await seeker.GetJobStateAsync(user.GetId(), jobId, ct);
            return result.IsSuccess ? Results.Ok(new JobStateDto(result.Value.Applied, result.Value.Saved)) : ErrorResults.Problem(result.Error);
        }).RequireRole(UserRole.User)
            .Produces<JobStateDto>()
            .Problems(400);

        me.MapGet("/profile", async (ClaimsPrincipal user, SeekerService seeker, CancellationToken ct) =>
        {
            var result = await seeker.GetProfileAsync(user.GetId(), ct);
            return result.IsSuccess ? Results.Ok(ProfileDto.From(result.Value)) : ErrorResults.Problem(result.Error);
        }).RequireRole(UserRole.User)
            .Produces<ProfileDto>()
            .Problems(404);

        me.MapPut("/profile", async ([FromBody] UpdateProfileBody body, ClaimsPrincipal user, SeekerService seeker, CancellationToken ct) =>
        {
            var command = new UpdateProfileCommand(body.FullName, body.Email, body.Phone, body.Dob, body.Gender, body.Address, body.Position, body.Experience, body.Skills, body.Industry, body.Bio);
            var result = await seeker.UpdateProfileAsync(user.GetId(), command, ct);
            return result.IsSuccess ? Results.Ok(ProfileDto.From(result.Value)) : ErrorResults.Problem(result.Error);
        }).RequireRole(UserRole.User)
            .Produces<ProfileDto>()
            .Problems(400, 404, 409);

        // Files are uploaded on their own, as multipart/form-data with one part named "file" (API-06).
        me.MapPut("/cv", async (HttpRequest request, ClaimsPrincipal user, AccountFileService accountFiles, SeekerService seeker, CancellationToken ct) =>
        {
            var file = (await Uploads.ReadFormAsync(request, Uploads.CvRequestBytes, ct))?.Files.GetFile("file");
            if (file is null) return ErrorResults.Problem(FileRequired);

            var saved = await accountFiles.SetCvAsync(user.GetId(), await Uploads.ReadAllAsync(file, ct), file.FileName, ct);
            if (!saved.IsSuccess) return ErrorResults.Problem(saved.Error);

            var profile = await seeker.GetProfileAsync(user.GetId(), ct);
            return profile.IsSuccess ? Results.Ok(ProfileDto.From(profile.Value)) : ErrorResults.Problem(profile.Error);
        }).RequireRole(UserRole.User)
            .Accepts<FileUploadForm>("multipart/form-data")
            .WithMetadata(new RequestSizeLimitAttribute(Uploads.CvRequestBytes))
            .Produces<ProfileDto>()
            .Problems(400, 404, 413);

        // Every signed-in account has a picture (employers choose one at sign-up too), so this one is not limited to seekers.
        me.MapPut("/avatar", async (HttpRequest request, ClaimsPrincipal user, AccountFileService accountFiles, AuthService auth, CancellationToken ct) =>
        {
            var file = (await Uploads.ReadFormAsync(request, Uploads.AvatarRequestBytes, ct))?.Files.GetFile("file");
            if (file is null) return ErrorResults.Problem(FileRequired);

            var saved = await accountFiles.SetAvatarAsync(user.GetId(), await Uploads.ReadAllAsync(file, ct), ct);
            if (!saved.IsSuccess) return ErrorResults.Problem(saved.Error);

            var current = await auth.GetCurrentAsync(user.GetId(), ct);
            return current.IsSuccess ? Results.Ok(UserDto.From(current.Value)) : ErrorResults.Problem(current.Error);
        }).RequireRole()
            .Accepts<FileUploadForm>("multipart/form-data")
            .WithMetadata(new RequestSizeLimitAttribute(Uploads.AvatarRequestBytes))
            .Produces<UserDto>()
            .Problems(400, 404, 413);
    }

    private static readonly Error FileRequired = new(ErrorKind.Validation, "upload.file_required", "Vui lòng chọn một tệp để tải lên.");
}

public sealed record RegisterBody(string? FullName, string? Email, string? Password, string? Role, string? Industry, string? Company, bool AcceptTerms = false);

/// <summary>The multipart shape of <see cref="RegisterBody"/> (documentation only: the handler reads the form itself).</summary>
public sealed record RegisterForm(string? FullName, string? Email, string? Password, string? Role, string? Industry, string? Company, IFormFile? Avatar, bool AcceptTerms = false);

/// <summary>One uploaded file (documentation only).</summary>
public sealed record FileUploadForm(IFormFile File);
