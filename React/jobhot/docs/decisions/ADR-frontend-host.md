# ADR — Front-end host, plan, domain layout and API routing (VER-07, implements DEP-17)

Status: **proposed (2026-12-05) — not yet accepted by the owner.** The recommendation below is the project's own default (`TODO.md` Appendix B.5, hosting option A). The owner's answers to the questions at the end turn it into an accepted decision; until then nothing in `DEP-17` or `VER-01…05` should be built as if it were final.

## Context

- The front end is a static Vite build (`dist/`); the API is the ASP.NET Core service, which serves both the REST `/api/v1/…` routes and a legacy `/index.php?action=…` adapter. The PHP build must never be exposed (SEC-01/02/03).
- Planned production shape (B.5, 12.1): one domain, Caddy in front, MariaDB private. Same origin for UI and API means **no CORS in production** (SEC-27) and plain `SameSite` cookies when tokens move out of `localStorage` (SEC-10).
- Hosting options considered in B.5: (A) one VPS with Docker Compose + Caddy, (B) static front end on a CDN/static host with the API elsewhere, (C) hybrid. Prices, free tiers and plan terms **were not re-checked for this ADR**; B.5 records, as of its scan and unverified, that Vercel's Hobby plan is limited to non-commercial use, that Cloudflare Pages' free static requests are unlimited but its commercial terms were not read, and that Netlify's free tier reportedly allows commercial use within limits. Check the current terms before relying on any of that.
- Facts about the code that shape the routing (checked in the repository on 2026-12-05):
  1. `src/lib/api.ts` sends the public, seeker and contact pages to the **legacy** endpoint (`API = VITE_API_URL || '/server/index.php'`), while the employer and admin screens and `rest()` use `/api/v1/…`. In dev the Vite proxy rewrites `/server/*` to `/…` on the API. A production proxy must do the same until the front end is moved to REST (`NEW-134`).
  2. The API only honours `X-Forwarded-For` / `-Proto` when `ForwardedHeaders:Enabled=true`, and `Program.cs` sets no trusted proxy or network. ASP.NET Core then trusts only loopback, so behind Caddy in a Docker network the header is ignored and every per-IP rate limit (SEC-06, contact, ratings) keys on Caddy's address (`NEW-133`, fixed 2026-12-05: trusted networks and proxies are now read from `ForwardedHeaders:KnownNetworks` / `KnownProxies`).
  3. Request bodies are capped at 1 MB, 4 MB (register) and 16 MB (profile with an inline CV). Any proxy in front must allow at least 16 MB on that route.
  4. `Cors:AllowedOrigins` is an empty list unless configured, so a same-origin deployment needs no CORS setting at all.

## Decision (proposed)

| Question | Choice |
|---|---|
| **Host** | The project's own server: Caddy serves the Vite build and proxies the API (option A). No separate front-end host. |
| **Plan** | No front-end hosting plan and no per-seat fee. A free CDN (for example Cloudflare's) may be put in front later without changing the layout. |
| **Domain layout** | **One domain, one origin**: `https://<domain>/` is the SPA, `https://<domain>/api/*` is the API. No `api.` subdomain, no `*.vercel.app`-style URL. |
| **API routing** | Caddy: `/api/*` → `api:8080` (the API has no published port); `/server/index.php` → `api:8080/index.php` while the front end still uses the legacy contract (verified 2026-12-05 with Caddy 2.10.0 by `scripts/smoke-caddy.py`: the `rewrite` keeps the query string and the method); everything else → static files with `try_files {path} /index.html`; `/health/*` is not exposed publicly. |
| **Front-end config** | `VITE_API_URL` unset (relative paths), `Cors:AllowedOrigins` unset, `ForwardedHeaders:Enabled=true` **with Caddy's network in `ForwardedHeaders:KnownNetworks`** (`NEW-133`, implemented; a list replaces the loopback default), `DataProtection:KeysPath` on a persistent volume. |
| **Caching** | Fingerprinted assets `Cache-Control: public, max-age=31536000, immutable`; `index.html` `no-cache`; API responses keep their own `no-store`. |
| **Body size** | Caddy `request_body` limit ≥ the API's largest cap (16 MB on the profile route), not a global 1 MB. |
| **Previews / staging** | Per-PR previews are not part of option A; a staging stack (DEP-15) with its own database and fake mail covers pre-release checks. |
| **If a preview-capable host is used instead** | `scripts/preview-guard.mjs` (the `prebuild` step, VER-05) fails any build the host marks as a preview unless `VITE_API_URL` / `VITE_API_BASE` are absolute https URLs outside `PRODUCTION_API_ORIGINS`. Set the three variables in the host's Preview scope; the staging API itself is DEP-15. |

## Alternatives rejected for now

- **Vercel (Hobby or Pro).** Good developer experience and per-PR previews, but its own docs restrict Hobby to non-commercial use, Pro is per-seat, and it adds a second deploy target plus either CORS and cookie-domain work (SEC-27) or a `/api` rewrite whose extra hop, bandwidth accounting, timeouts and body-size limits could break CV uploads and hide client IPs (VER-02/03). If Vercel is chosen anyway, the `/api` proxy is already configured in `vercel.json` (VER-03) and described in `docs/vercel-api-proxy.md`; its body-size limit is unverified and the API-side trust of forwarded addresses is still open (`NEW-135`). The split-domain alternative (UI on `example.com`, API on `api.example.com`: same site, different origins) is in `docs/custom-domain.md`, with a build guard (`scripts/site-guard.mjs`); the API-side CORS/cookie work is `NEW-136`. Reconsider if the project is non-commercial and previews matter more than a single origin.
- **Cloudflare Pages / Netlify.** Cheap static hosting with previews, but the same split-origin cost as above. Read their current commercial terms before choosing either.
- **Hybrid (C).** Keeps option A's server and adds a CDN for static files: the likely first scaling step (`docs/capacity.md` step 6), not a starting point.

## Consequences

- `DEP-17` is delivered as the front-end block of `deploy/Caddyfile` (SPA fallback, `/api/*` and legacy `/server/index.php` routing, cache headers, 16 MB body cap, `/health/*` hidden), checked against a real Caddy by `python3 scripts/smoke-caddy.py`; `DEP-04` adds HSTS, a real CSP and rate limits to the same file, and `docs/deploy.md` (`DEP-13`) documents it. No `_redirects` or `wrangler` file is needed. `vercel.json` (`VER-01`) is committed as the ready alternative; `VER-02` to `VER-05` apply only if this decision is reversed in favour of Vercel.
- Deep links such as `/jobs/12` survive a refresh because of the SPA fallback; test it in the post-deploy smoke test (`DEP-14`).
- Per-IP limits are meaningless behind the proxy unless `ForwardedHeaders:KnownNetworks` (or `KnownProxies`) names it. `NEW-133` is implemented and tested through the harness; do not go live before the production setting is made.
- The legacy `/server/index.php` route in the proxy is temporary and goes away with `NEW-134` and the PHP decommission.
- The operator owns OS patching, TLS renewal (Caddy), backups and monitoring (DEP-07, DEP-10, DEP-12, DEP-13).

## Open questions for the owner (answer these to accept the ADR)

1. Is JobHot commercial (real employers, ads, paid listings) or a non-commercial demo? This decides whether any "free" static plan is even allowed.
2. Which domain name will be used, and who controls its DNS?
3. Is running one VPS (patching, backups, monitoring) acceptable, or is a managed front-end host worth the split-origin work?
4. Which region matters most for users (default: Singapore for Vietnam)?
5. Is a per-PR preview deployment a requirement?

Accepting the ADR means changing the status line above to `accepted (<date>, <who>)` and recording the answers.
