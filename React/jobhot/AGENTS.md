# AGENTS.md — rules for every agent working on JobHot

Read this file first. It is short on purpose; the open work lives in `TODO.md` (its Appendix A is binding), finished work in `COMPLETE.md`, scan reports and measurements in `SCAN_RESULT.md`.

## Locked decisions
- Back end: **PHP → ASP.NET Core (.NET)**. Front end: **JavaScript → TypeScript**, keeping **React + Vite + Tailwind CSS v4**. Database: **MariaDB** (not MySQL — test migrations on a real MariaDB container).
- Design: **"Ember"** direction in `docs/design/` (brief → `direction.md`, tokens → `tokens.css`, reference frames → `frames/`) — **proposed, not yet approved** (DES-01 and the open owner questions in `direction.md` §12 are still open). Read the brief before starting pixels, but don't treat colours/type/logo as final until DES-01 is done; ask if a task depends on them.
- Work is tracked by item ID in `TODO.md` (`SEC-xx`, `BUG-xx`, `NEW-xx`, `DES-xx`, `DEP-xx`, `EDGE-xx`, `FEAT-xx`, `QOL-xx`, `PRAC-xx`, `TS-xx`, `MIG-xx`, `API-xx`, `UI-xx`, `GO-xx`, `VER-xx`). One item (or one tight group) per branch/PR. **`TODO.md` must be updated after every change — see "Keep `TODO.md` current" below.**

## Skills are mandatory — and already in the repo
The skills are **committed to this repository**; do not search the web or install anything to get them. Read the `SKILL.md` directly:
- `.agents/skills/<name>/SKILL.md` is the canonical copy; `.claude/skills/<name>/SKILL.md` is an identical copy that Claude Code auto-loads. Keep the two identical. `skills-lock.json` pins the source repo and commit of every vendored skill.
- Before writing code, load and follow the skills for the task (table below; rules and caveats: `TODO.md` Appendix A). If a required skill file is missing or unreadable, **stop and report it**; do not guess.
- Present and required (all 13): `coding-standards`, `frontend-patterns`, `react-patterns`, `react-performance`, `react-testing`, `vite-patterns`, `frontend-design-direction`, `dotnet-patterns`, `csharp-testing`, `mysql-patterns`, `agent-architecture-audit`, `security-review`, `frontend-design` (+ `security-review/cloud-infrastructure-security.md` for deployment work).
- `frontend-design` is vendored too, from a pinned upstream commit (its source repo has since deleted it, so `npx skills add` can't fetch it any more; provenance in `.agents/skills/frontend-design/SOURCE.md`, and it is not in `skills-lock.json`). **Precedence for UI work:** `docs/design/direction.md`, `docs/design/tokens.css` and the UI rules below win over this skill (its "atmosphere backgrounds" and "break the grid" advice does not override the Ember rules: solid content surfaces, glass only on floating chrome, one orange).
- Vendored but **optional**: `tdd-workflow` (use it for the "failing test first" rule), `strategic-compact` (context compaction between task phases), `find-skills`, and `backend-patterns` (written for Node/Express/Next.js — **do not apply it to the .NET API**).
- **Never install, update or remove a skill (`npx skills add|update`, `find-skills`) without the owner's approval.** Skills steer the agent that reads them, so they are pinned and reviewed like dependencies.
- Check presence with `bash scripts/check-agent-skills.sh` (exits 0 when all 13 are present; it proves files exist, not that the repo has a quality gate).

| Task | Load (in order) |
|---|---|
| Any task | `coding-standards` |
| React component / hook / page | `react-patterns` → `frontend-patterns` → `react-performance` → `react-testing` |
| Vite / Tailwind / tooling / env | `vite-patterns` → `coding-standards` |
| UI redesign (plan, then build) | `frontend-design-direction` → `frontend-design` → `react-patterns` → `react-testing` |
| .NET endpoint / service | `dotnet-patterns` → `coding-standards` → `csharp-testing` |
| DB schema / migration / query | `mysql-patterns` (MariaDB docs win on any difference) → `dotnet-patterns` |
| Auth, input, uploads, endpoints, secrets, email, infra | `security-review` **in addition to** the above |
| Writing or changing behaviour (any stack) | `tdd-workflow` (optional): failing test first |
| Changing these rules, CI or hooks | `agent-architecture-audit` |

Precedence when sources conflict: the Security flaws table in `TODO.md` → decisions above → `coding-standards` → stack skills. Record non-trivial conflicts as an ADR in `docs/decisions/`.

## State of the repo (verified; read before assuming anything is wired up)
- **The quality gate exists** (NEW-103): `npm run typecheck | lint | format:check | test | build`, `npm audit`, `dotnet build/test` and a gitleaks scan run in `.github/workflows/ci.yml`; `bash scripts/check.sh` runs the same locally. Two baselines are listed in code and only ever shrink: ESLint's `react-hooks/set-state-in-effect` file list in `eslint.config.mjs`, and the legacy-file list in `.prettierignore` (new and rewritten files must be Prettier-clean). Never write "CI passed" or "tests pass" unless you ran them.
- **`server/jobhot.sql` imports cleanly** (fixed 2026-12-05: NEW-97 column count, NEW-98 `SET NAMES utf8mb4`) and `bash scripts/check-seed.sh` proves it, so no repair step is needed. It still isn't idempotent (NEW-100): re-importing over existing data fails on duplicate keys, so `reset-db.sh` drops the DB first.
- **The PHP build is not safe to expose** (SEC-01: a forged, unsigned admin token is accepted — reproduced live). Run it on `localhost` only; do not deploy it, and do not add features to it beyond Phase 0 fixes.

## Run it before you edit (first session on this repo)
One command (localhost only; needs a running MariaDB, `php` 8.x, node, python3). **In a bare Debian/Ubuntu container with none of that installed** (no systemd — typical for sandboxes/CI), run `bash scripts/bootstrap-container.sh` first: it installs php-cli + MariaDB and starts MariaDB with `mysqld_safe`; it is idempotent.
```bash
bash scripts/dev-up.sh            # add --reset to drop and re-import the local `jobhot` DB
```
It imports the committed `server/jobhot.sql` with `scripts/check-seed.sh` (plain import with a latin1 client; asserts every table's row count, the exact UTF-8 bytes of the Vietnamese text and known job values), starts the API on `:8081`, then Vite on `:5173` with a proxy (`scripts/vite.dev.config.ts`). Manual equivalent:
```bash
mariadb -uroot < server/jobhot.sql        # the file sets utf8mb4 itself; or: bash scripts/check-seed.sh (drops `jobhot` first, then asserts)
php -S 127.0.0.1:8081 -t server
npm ci && npm run dev     # root `vite.config.ts` proxies /server/* and /api/* to $JOBHOT_API (default .NET :8082; old PHP :8081 via `JOBHOT_API`, which `dev-up.sh` sets). The employer jobs/candidates tabs and the admin dashboard call /api/v1, so they need JOBHOT_API=http://127.0.0.1:8082
```
Production build: `npm run build` → JS 329.10 kB (99.77 kB gzip), CSS 46.36 kB (9.11 kB gzip) after the TypeScript/Ember rebuild. Record measurements (build size, lint counts, `npm audit`) with the command that produced them; tag anything unmeasured `[estimate]`.

## Commands that exist today
| Purpose | Command | Note |
|---|---|---|
| Dev stack | `bash scripts/dev-up.sh` | verified; Ctrl-C stops API + Vite |
| Build | `npm run build` | uses the root `vite.config.ts` |
| Public env guard | `node scripts/env-guard.mjs` | runs as `prebuild`; fails the build when a `VITE_*` variable (it ships to the browser) looks like a secret or an API address is malformed; exceptions in `ALLOW_VITE_VARS`. Read API addresses only through `src/lib/config.ts` (VER-04) |
| Proxy routing check | `python3 scripts/smoke-caddy.py` | runs `deploy/Caddyfile` in a real Caddy against `dist/` and a stub API (needs the `caddy` binary or `CADDY_BIN`, and `npm run build`); 56 checks: SPA fallback, `/api` and legacy `/server/index.php` routing, caching, 404s, request-size limits (1 MB, 16 MB for the profile only), HSTS switch, the CSP and the other security headers, `CSP_REPORT_ONLY`, the optional `CADDY_CONF_DIR` snippet folder and the slow-client timeouts. Runs in CI (job `proxy`) and in `scripts/check.sh` when the caddy binary is present |
| CSP in a real browser | `python3 scripts/csp-browser-check.py` | starts `deploy/Caddyfile` in a real Caddy in front of `dist/` and a stub API, opens 11 routes in headless Chromium (Playwright) under the **enforced** production CSP and fails on any violation, a blank page, a missing font or logo, or a CSP that is not really enforced (injected inline script must be blocked). Skips with a reason when caddy/Chromium are missing; `REQUIRE_BROWSER=1` (CI) makes that a failure (DEP-04) |
| Glass safety | `python3 scripts/glass-check.py` and `scripts/glass-contrast.test.mjs` | the glass header / bottom nav / apply bar in headless Chromium (phone profile): solid with `prefers-reduced-transparency`, near-solid without `backdrop-filter`, and text/icon contrast measured on the rendered pixels over black, the ink band, ember and white (≥ 4.5:1 text, ≥ 3:1 icons); the `.test.mjs` does the arithmetic from `tokens.css` without a browser. Text on glass is `ink` or `muted` only. Needs `npm run build`, `pip install playwright pillow`; CI job `proxy` (DES-08). The scroll test on a real phone is manual: `docs/design/glass-device-test.md` |
| Theme tokens | `npx vitest run scripts/theme-tokens.test.mjs scripts/theme-usage.test.mjs` | light and dark contrast of every colour pair, dark blocks identical and complete, no colour in the source that would not follow the theme (part of `npm test`) |
| Web image | `bash scripts/smoke-web-image.sh` (`make web-image`) | builds the `Dockerfile` (Node build with `npm ci` → Caddy + `deploy/Caddyfile`), runs it and checks SPA fallback, `immutable` asset cache, revalidating `index.html`, CSP, hidden `/health` and `/server/*`, and that the image holds no source maps, `.env` or Node. Needs a Docker daemon; CI job `web-image` runs it. `scripts/web-image.test.mjs` (in `npm test`) checks the recipe statically. Not yet run on a Docker host (the sandbox had no daemon) |
| API image | `bash scripts/smoke-api-image.sh` (`make api-image`) | builds `backend/Dockerfile` (SDK build → Alpine ASP.NET runtime with ICU), starts it against a throw-away MariaDB and checks: non-root, `ASPNETCORE_URLS`, HEALTHCHECK on `/health/ready` (healthy with the database, unhealthy without), start-up refusal without configuration, no SDK/source/secrets in the image, no secret in the log, writable key-ring volume, size. Needs a Docker daemon; CI job `api-image` runs it. `scripts/api-image.test.mjs` (in `npm test`) checks the recipe statically, including that every project the API references is restored. Not yet run on a Docker host (the sandbox had no daemon, no .NET SDK, and could not reach mcr.microsoft.com, so the base-image tags are unverified) |
| No console in the bundle | `node scripts/check-no-console.mjs [dist]` | fails when the production bundle contains `console.*` or `debugger` (SEC-25); `vite.config.ts` drops them in production builds; runs in the image build, CI and `scripts/check.sh` |
| CSP fit check | `node scripts/check-csp.mjs [dist]` | reads the policy from `deploy/Caddyfile` and fails when the built app would be blocked by it: inline script/style, a stylesheet or font from another origin, a new external host in the bundle, the Maps embed not allowed. Runs in CI and `scripts/check.sh` after the build (SEC-18, DEP-04) |
| Deploy script tests | `bash scripts/test-ops.sh` | the logic of `deploy/ops.sh` (`make deploy`, `rollback`, `logs ENV=…`) against a stand-in docker: guards, prod needs `CONFIRM=prod`, tag and release history, rollback, automatic rollback after a failed check. 50 checks; part of `make test`, CI and `scripts/check.sh`. It does not start a real compose stack |
| Domain / DNS / TLS / mail check | `node scripts/domain-check.mjs --domain <name> [--dkim-selector <s>] [--expect-ip <ip>] [--skip-http]` | reads public DNS (A/AAAA, CAA, SPF, DMARC, DKIM) and the site's TLS certificate, http→https redirect and HSTS; exit 1 on a FAIL. Runbook: `docs/domain-dns-tls-mail.md` (DEP-11) |
| Typecheck | `npm run typecheck` (`tsc -b`) | strict + `noUncheckedIndexedAccess`; must stay at 0 errors |
| Backend (.NET) | `cd backend && dotnet run --project src/JobHot.Api` | see `backend/README.md`; PHP↔.NET parity: `backend/contract/compare_backends.py` |
| Bare container → php + MariaDB | `bash scripts/bootstrap-container.sh` | root + apt; idempotent; local scratch use only |
| Reset scratch DB | `bash scripts/reset-db.sh` | runs `check-seed.sh` (drop + import + assertions), then applies `backend/db/*.sql`; run before **and after** destructive probes |
| Seed gate | `bash scripts/check-seed.sh` | imports `server/jobhot.sql` as a fresh clone would (latin1 client) and asserts counts, Vietnamese bytes and column alignment; **drops the `jobhot` DB**, so scratch servers only (refuses non-loopback hosts); CI job `seed` runs it on a throwaway MariaDB (GO-09) |
| Probe the API | `python3 scripts/probe_api.py <action> [--json '{…}'] [--as admin\|user\|employer] [--qs '&id=1']` | UTF-8-safe output; forged-token mode (SEC-01) refuses any non-localhost URL; import `call`/`forge` in your own scripts |
| Skills present | `bash scripts/check-agent-skills.sh` | proves the 13 skill files exist, not a gate |
| Lint | `npm run lint` | ESLint 9 + typescript-eslint + react, react-hooks, jsx-a11y, `react/button-has-type`; `--max-warnings 0`. `no-explicit-any` and `no-floating-promises` (type-aware, `src/` only) are errors: await the promise, handle its rejection, or mark it `void` only when it cannot reject. typescript-eslint gets TypeScript 6 from `@typescript/typescript6` through a shim at the top of `eslint.config.mjs`, because TypeScript 7 (what `tsc` uses) ships no JS API |
| Format | `npm run format:check` / `npm run format` | Prettier; legacy files are listed in `.prettierignore` |
| Front-end tests | `npm test` (Vitest + Testing Library, jsdom) | `src/test/fetchMock.ts` stubs `fetch` by route |
| Pre-commit hook | `git config core.hooksPath .githooks` (once per clone) | runs typecheck, ESLint, Prettier check and Vitest from `.githooks/pre-commit`; the rest stays in CI / `scripts/check.sh` |
| Back-end end-to-end (no DB) | `bash backend/tests/run-e2e.sh` | real endpoints + services on in-memory repositories (`backend/tests/JobHot.Api.Harness`, never deployed), 157 + 25 checks over HTTP and 50 start-up scenarios (bad Cors / ForwardedHeaders / required-setting values must stop a non-Development start, `*_FILE` secrets); needs only the .NET SDK + python3, curl; the EF repositories are *not* covered |
| Back-end tests | `dotnet test backend/JobHot.slnx` | xUnit, `backend/tests/JobHot.Application.Tests` (services against in-memory fakes) and `backend/tests/JobHot.Api.Tests` (the rate-limit classes and limiter, API-04) |
| Every gate | `bash scripts/check.sh` | same steps as CI |
| One-command entry points | `make help` | thin wrappers over the scripts here: `make dev`, `test`, `e2e`, `check`, `build`, `seed-check`, `reset-db`, `backup`, `restore FILE=… CONFIRM=…`, `logs`. `make deploy ENV=staging|prod` / `make rollback ENV=…` / `make logs ENV=…` run `deploy/ops.sh` (contract in its header); they stop with an explanation until the compose files exist (DEP-03), and have not been run against a real compose stack |
| Backup / restore | `bash scripts/db-backup.sh` · `CONFIRM=jobhot bash scripts/db-restore.sh <file>` | verified, checksummed, mode-600 dumps in git-ignored `backups/`; restore needs the database name typed, checks the file first and takes a pre-restore copy. Proof: `bash scripts/check-backup.sh` (**drops the local `jobhot` DB**; also a CI step). Off-server, encrypted, scheduled copies are still DEP-07 |
| Configuration | `docs/configuration.md` + `.env.example` | every setting, who needs it, how to generate it, rotation. **Adding a setting to the backend means adding it to `.env.example`** (`scripts/env-example.test.mjs` fails otherwise). Outside Development the API stops at start-up on a missing or placeholder required value and lists them all; secrets can come from `Section__Key_FILE=/path` |
| Dependency audit | `npm audit --audit-level=high` | 0 findings after `npm audit fix` (lockfile only; vite 6.4.2 → 6.4.6) |

## Known traps (each verified by running the project)
- **Seeded deadlines are all in the past** (NEW-107): "no open jobs / 0 days left" is a data issue, not a UI bug. Use relative dates in any new seed.
- **The public API leaks `closed`/`pending` jobs** (SEC-05) and **returns the whole table unpaginated** (NEW-108: 219 MB at 200 k rows). Don't build features on `get-jobs` as is.
- **Search misses `đ`** typed as `d` (NEW-106): test search changes with `dao tao`, `duong`, `ĐÀO`, not only accented text.
- **A forged unsigned JWT is accepted** (SEC-01): never test auth "successes" against the PHP build as if they proved anything; write the test against the .NET policy.
- `vite.config.ts` is committed at the repo root (BUG-01 fixed); `.gitignore` no longer ignores it. Don't re-add a `vite.config.js` next to it.
- **Source files are mostly CRLF** (BUG-04): preserve line endings; don't reformat. Use Python (not `cut -c`/`head -c`) to truncate Vietnamese text — byte slicing corrupts UTF-8.
- **Admin write endpoints say "success" when nothing changed** (NEW-117/118): deleting/updating a non-existent id returns 200, and admin accounts cannot be edited, suspended or deleted through the API at all (`WHERE role != 'admin'`). Verify a mutation by re-reading the row, never by the response message; don't "fix" a test by editing admin rows.
- **Vietnamese text exists in two Unicode forms** (NEW-124): the same phrase typed as NFD finds 0 jobs where NFC finds 1, and NFD names are stored as typed. Put NFC *and* NFD fixtures next to the `dao tao` / `ĐÀO` ones, and normalise to NFC in new code.
- **Invalid or oversized input often returns HTTP 500 with an empty body** (NEW-111/121): `rating.comment`, `dob`, `phone`, category `icon`. Not a network error — don't copy the SPA's "cannot reach server" handling for it.
- **A tool error can hide side effects**: "output was not valid UTF-8" (or a timeout) means the command may already have run. Run `bash scripts/reset-db.sh`, then repeat with Python-side printing.
- **Tailwind v4 scans every file under the root**, including Markdown and `docs/` (NEW-116): keep planning/design files out of the CSS with `@source not`.

## Using `TODO.md`, `COMPLETE.md` and `SCAN_RESULT.md` (`TODO.md` is ~150 KB — do not load it whole)
- `TODO.md` holds **open work only**, as one table per category (Migration, Features to add, Bugs & things that need fixing, Security flaws, Niche & edge cases, Quality-of-life, Practices to adopt), each sorted longest → fastest to complete (`Effort`: XL > 2 weeks, L 1–2 weeks, M 2–5 days, S ½–2 days, XS < ½ day). Appendix A = binding agent rules; Appendix B = reference material.
- Find work by ID: `grep -n "NEW-106" TODO.md COMPLETE.md SCAN_RESULT.md`; read only the rows/sections you need. Rows are tagged `[verify]` (reproduce first) and `P0–P3`.
- `COMPLETE.md` holds finished items plus the delivery log. `SCAN_RESULT.md` holds scan scope, measurements, "verified correct" and "checked and disproved" notes, and reproduction commands — put new scan output there, not in `TODO.md`.

## Keep `TODO.md` current (mandatory)
If you change, add, move or delete **any file in the project** while doing a task (code, config, scripts, SQL, tests, docs), you must update `TODO.md` **in the same change, before you report the task as done**:
- Edit or remove the row you worked on. A row that is **fully** finished moves to `COMPLETE.md` (same ID, with the date and the command you ran to verify it). A **partly** finished row stays in `TODO.md`; write what is done and what is left in its description.
- Add every new finding or follow-up as a new row in the right category, with the next free ID (grep all three files first), a name, a description and an `Effort`, and keep each table sorted longest → fastest.
- Put scan output, measurements and "verified correct" notes in `SCAN_RESULT.md`.
- If your change affects no row, say so explicitly in your report. A task that touched files but left `TODO.md` untouched is not finished.

## Non-negotiables
- **No secrets in the repo** (keys, passwords, SMTP credentials, connection strings, JWT secrets). Use env vars / user-secrets and a committed `.env.example`.
- **TypeScript:** `strict`; no `any` without a justified comment; no `@ts-ignore` (use `@ts-expect-error` + reason). **C#:** nullable on, warnings as errors, `CancellationToken` through async chains, no `.Result` / `.Wait()`.
- Every behaviour change ships with a test; every bug fix ships with a regression test that failed before the fix.
- Every endpoint: authorised by policy, input validated, lists paginated, errors as ProblemDetails, integration-tested.
- Every UI change: keyboard-operable, labelled, visible focus (`focus-ring`), contrast ≥ 4.5:1 text / 3:1 control boundaries, usable at 360/768/1024/1440, Tailwind tokens only (no inline `style`, no emoji icons). Orange (`ember`) is a fill with `ink` text — never white text on it.
- **Colours come from the tokens, and the tokens have a dark theme (UI-02):** no `text-white`/`bg-white`, no hex or `rgb()`, no `dark:` class in `src/`. Text on `bg-ember` is `text-on-ember` (ink flips to light in dark mode), text on a footer-style band is `text-on-band` on `bg-band`, a solid destructive/checked fill is `bg-danger-solid` / `bg-ember-solid` with `text-on-solid`, a dialog backdrop is `backdrop:bg-scrim`. A new colour token needs a dark value in both blocks of `docs/design/tokens.css` (or a place in the FIXED list of `scripts/theme-tokens.test.mjs`) and its contrast pairs in that test; `scripts/theme-usage.test.mjs` fails on the mistakes above. Force the dark theme with `<html data-theme="dark">` when you look at a page.
- DB changes only through migrations; review the generated SQL; index new filters/joins.
- A red gate blocks merge (typecheck, ESLint incl. `jsx-a11y`, Prettier, Vitest, `dotnet build -warnaserror`, `dotnet test`, secret scan, dependency audit). **Never weaken or bypass a gate to get green.**
- PRs touching auth/input/uploads/endpoints/secrets/email/infra include a completed `security-review` checklist (each item ticked or N/A with reason). Failures become `SEC-xx` items.
- **Reproduce first:** a `[verify]` item gets a failing test or a written repro before it is fixed; keep the repro in the PR. Don't report a finding or a fix as verified unless you ran it.
- **Seed and migration files are code:** import them into a throwaway MariaDB and assert row counts and a Vietnamese round-trip before committing.
- Don't touch unrelated files; line-ending normalisation is its own PR (BUG-04). If the code and `TODO.md` disagree, or an item is ambiguous, **stop and ask**.
- In the PR description state which skills were applied.

- **Frames and code stay in sync (DES-09):** if you change how the Home, Jobs or Job-detail screen (or the shared header/footer/tokens/primitives) looks, update the matching file in `docs/design/frames/` in the same PR; if the change doesn't affect a frame, say so with one PR line, `Design sync: frames updated` or `Design sync: not needed: <reason>`. Frames are reference, not the source of truth for behaviour. Enforced by `scripts/check-design-sync.sh` (CI job `design-sync`); the table of which code each frame shows is in `docs/design/README.md`.

- **State-changing endpoints (new .NET code) return non-2xx when nothing changed**: unknown id → 404, forbidden/protected target → 403/409 with a reason; assert the affected-row count in the integration test (NEW-117, NEW-131). Never answer "success" for a no-op.
- **Normalise incoming text to NFC** (client and server) before validating, storing or searching it (NEW-124).

## Enforce in code, not only in prose
Anything above that a script can check should be a CI step or hook (see `TODO.md` → Practices to adopt, Appendix A.3 rule 3). If you find a rule that exists only here, add the check.
