using System.Net;
using System.Text;
using JobHot.Application.Alerts;
using Microsoft.Extensions.Options;

namespace JobHot.Infrastructure.Email;

/// <summary>The job alert digest (FEAT-15). It calls the transport directly: the command that sends it exits, so a background queue would lose mail.</summary>
internal sealed class JobAlertMailer(IEmailTransport transport, IOptions<SmtpOptions> options) : IJobAlertMailer
{
    public Task SendAsync(string toEmail, string toName, IReadOnlyList<AlertSection> sections, CancellationToken ct)
    {
        var site = new Uri(options.Value.SiteUrl!, UriKind.Absolute);
        var html = new StringBuilder($"<div style='font-family:sans-serif'><h2>JobHot</h2><p>Chào {WebUtility.HtmlEncode(toName)}, có việc làm mới cho bạn:</p>");
        var text = new StringBuilder($"Chào {toName}, có việc làm mới cho bạn:\n");

        foreach (var section in sections)
        {
            var stop = new Uri(site, section.UnsubscribePath).AbsoluteUri;
            html.Append($"<h3>{WebUtility.HtmlEncode(section.Label)}</h3><ul>");
            text.Append($"\n{section.Label}\n");
            foreach (var job in section.Jobs)
            {
                // the page reads the id from the end of the address and fills in the title itself (NEW-114)
                var link = new Uri(site, $"/jobs/{job.Id}").AbsoluteUri;
                html.Append($"<li><a href='{WebUtility.HtmlEncode(link)}'>{WebUtility.HtmlEncode(job.Title)}</a> · {WebUtility.HtmlEncode(job.Company)} · {WebUtility.HtmlEncode(job.Location)}</li>");
                text.Append($"- {job.Title} · {job.Company} · {job.Location}: {link}\n");
            }

            html.Append($"</ul><p style='font-size:12px'><a href='{WebUtility.HtmlEncode(stop)}'>Ngừng nhận email cho tìm kiếm này</a></p>");
            text.Append($"Ngừng nhận email cho tìm kiếm này: {stop}\n");
        }

        html.Append("</div>");
        return transport.SendAsync(new EmailMessage(toEmail, toName, "Việc làm mới cho tìm kiếm của bạn", html.ToString(), text.ToString()), ct);
    }
}
