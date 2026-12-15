# One-command entry points (DEP-09). `make` or `make help` lists them; each is a thin wrapper around a script you can also run directly.
# New contributors and agents should not need tribal knowledge: everything below is also in AGENTS.md.
SHELL := /bin/bash
# These reach deploy/ops.sh and the scripts when given on the command line (make deploy ENV=staging TAG=v1).
export TAG CONFIRM SMOKE_URL SERVICE TAIL WAIT NO_PULL
.DEFAULT_GOAL := help

.PHONY: help dev dev-reset test e2e check build web-image api-image seed-check reset-db backup backup-check restore logs deploy rollback

help: ## List the targets
	@awk 'BEGIN { FS = ":.*## " } /^[a-zA-Z0-9_-]+:.*## / { printf "  make %-13s %s\n", $$1, $$2 }' $(MAKEFILE_LIST)
	@echo
	@echo "  Variables: FILE=<backup.sql.gz> and CONFIRM=<database name> for restore; ENV=staging|prod, TAG, CONFIRM=prod and SMOKE_URL for deploy and rollback."

dev: ## Start the local stack: seed database + API + Vite (Ctrl-C stops it)
	bash scripts/dev-up.sh

dev-reset: ## Same as dev, after dropping and re-importing the local database
	bash scripts/dev-up.sh --reset

test: ## Unit tests: front end (Vitest), back end (xUnit, when the .NET SDK is installed) and the deploy script's logic
	npm test
	bash scripts/test-ops.sh
	@if command -v dotnet >/dev/null 2>&1; then dotnet test backend/JobHot.slnx -c Release; else echo "dotnet SDK not found: back-end unit tests skipped"; fi

e2e: ## Back-end end-to-end checks against the in-memory harness (needs the .NET SDK, curl, python3)
	bash backend/tests/run-e2e.sh

check: ## Every gate CI runs: typecheck, lint, format, tests, build, audit, back end
	bash scripts/check.sh

build: ## Production build of the front end (and the API, when the .NET SDK is installed)
	npm run build
	@if command -v dotnet >/dev/null 2>&1; then dotnet build backend/JobHot.slnx -c Release; else echo "dotnet SDK not found: API build skipped"; fi

web-image: ## Build the web image (Dockerfile) and check it: fallback, cache headers, CSP, hidden paths, contents (needs a Docker daemon)
	bash scripts/smoke-web-image.sh

api-image: ## Build the API image (backend/Dockerfile), run it against a throw-away MariaDB and check it (needs a Docker daemon)
	bash scripts/smoke-api-image.sh

seed-check: ## Import server/jobhot.sql as a fresh clone would and assert it (DROPS the local jobhot database)
	bash scripts/check-seed.sh

reset-db: ## Drop and re-import the local database, then apply backend/db/*.sql
	bash scripts/reset-db.sh

backup: ## Back up the database to backups/<db>-<stamp>.sql.gz (verified, mode 600, newest 14 kept)
	bash scripts/db-backup.sh

backup-check: ## Prove backup and restore round-trip (DROPS the local jobhot database)
	bash scripts/check-backup.sh

restore: ## Replace the database from a backup: make restore FILE=backups/jobhot-<stamp>.sql.gz CONFIRM=jobhot
	@test -n "$(FILE)" || { echo "usage: make restore FILE=backups/jobhot-<stamp>.sql.gz CONFIRM=<database name>" >&2; exit 2; }
	bash scripts/db-restore.sh "$(FILE)"

logs: ## Follow logs: make logs ENV=staging|prod [SERVICE=api] on a server stack, make logs alone for the local dev logs
	@if [ -n "$(ENV)" ]; then bash deploy/ops.sh logs; else bash scripts/logs.sh; fi

# deploy and rollback drive the compose stack through deploy/ops.sh. The stack (DEP-03) and the images (DEP-01, DEP-02, DEP-08) do not exist yet, so today they stop
# with a message saying that; the script's own logic is tested by scripts/test-ops.sh (part of `make test`) against a stand-in docker. Contract: header of deploy/ops.sh.
deploy: ## Deploy an image tag: make deploy ENV=staging|prod [TAG=...] [CONFIRM=prod] [SMOKE_URL=https://...]
	@case "$(ENV)" in staging|prod) ;; *) echo "usage: make deploy ENV=staging|prod [TAG=<image tag>] [CONFIRM=prod] [SMOKE_URL=<site address>]" >&2; exit 2;; esac
	@ENV="$(ENV)" bash deploy/ops.sh deploy

rollback: ## Go back to the release before the current one: make rollback ENV=staging|prod [TAG=...] [CONFIRM=prod]
	@case "$(ENV)" in staging|prod) ;; *) echo "usage: make rollback ENV=staging|prod [TAG=<earlier tag>] [CONFIRM=prod] [SMOKE_URL=<site address>]" >&2; exit 2;; esac
	@ENV="$(ENV)" bash deploy/ops.sh rollback
