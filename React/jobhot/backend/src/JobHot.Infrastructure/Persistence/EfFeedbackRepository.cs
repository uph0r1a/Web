using JobHot.Application.Abstractions;

namespace JobHot.Infrastructure.Persistence;

internal sealed class EfFeedbackRepository(JobHotDbContext db) : IFeedbackRepository
{
    public async Task AddContactMessageAsync(NewContactMessage message, CancellationToken ct)
    {
        db.ContactMessages.Add(new ContactMessageEntity { Name = message.Name, Email = message.Email, Message = message.Message, Ip = message.Ip });
        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<RatingRow>> ListFeaturedRatingsAsync(int take, CancellationToken ct) =>
        await db.SiteRatings.AsNoTracking()
            .Where(r => r.Published && r.Rating >= 4 && r.Comment != null && r.Comment != "")
            .OrderByDescending(r => r.Id)
            .Take(take)
            .Select(r => new RatingRow(r.Id, r.Rating, r.Comment, r.CreatedAt, r.Published))
            .ToListAsync(ct);

    public async Task AddRatingAsync(NewRating rating, CancellationToken ct)
    {
        db.SiteRatings.Add(new SiteRatingEntity { Rating = rating.Rating, Comment = rating.Comment, Ip = rating.Ip });
        await db.SaveChangesAsync(ct);
    }
}
