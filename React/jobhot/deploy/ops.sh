#!/usr/bin/env bash
# What `make deploy`, `make rollback` and `make logs ENV=...` run (DEP-09). Use it through make:
#
#   make deploy   ENV=staging|prod [TAG=<image tag>] [CONFIRM=prod] [SMOKE_URL=https://...]
#   make rollback ENV=staging|prod [TAG=<earlier tag>] [CONFIRM=prod] [SMOKE_URL=...]
#   make logs     ENV=staging|prod [SERVICE=api] [TAIL=200]
#
# It drives the compose stack of DEP-03. That stack does not exist yet, so this script is written against a CONTRACT that DEP-03 must meet, and until then
# it stops with a message saying so (the same answer `make deploy` gave before). The contract:
#   - deploy/docker-compose.yml (and optionally deploy/docker-compose.<env>.yml on top of it) with the services `api` and `db` (names can be changed with
#     API_SERVICE / DB_SERVICE) and the proxy; the images are referenced as ${JOBHOT_TAG}, which this script sets from TAG.
#   - services with a healthcheck: `up --wait` returns only when they are healthy, and that is what decides a deploy worked.
#   - the one-shot `migrate` service of DEP-06 runs before `api` through depends_on, so a deploy migrates by itself.
#   - the environment's secrets are in deploy/<env>.env (DEP-05): never committed (.gitignore), mode 600 (this script refuses anything group/other can read).
#   - the compose project is named jobhot-<env>, so staging and prod can share one host without touching each other.
# Where it runs: on the server, or on a workstation with DOCKER_HOST=ssh://user@server (compose then talks to the server's Docker).
# Release history: deploy/.state/<env>.releases (one line per deploy or rollback: UTC time, kind, tag). Rollback goes to the tag before the current one.
# Not covered here: building and pushing images (DEP-01, DEP-02, DEP-08); the scripted full smoke test of DEP-14 (here: two curl checks on SMOKE_URL);
# undoing database migrations (never done: they only go forward; see `rollback` below); backups (`make backup`, scripts/db-backup.sh, DEP-07).
set -euo pipefail
cd "$(dirname "$0")/.."

die() { echo "ops: $*" >&2; exit 1; }
note() { echo ">> $*"; }

COMMAND="${1:-}"
[[ -n "$COMMAND" ]] || die "usage: ENV=staging|prod bash deploy/ops.sh deploy|rollback|logs"
case "$COMMAND" in deploy|rollback|logs) ;; *) die "unknown command '$COMMAND' (deploy, rollback, logs)" ;; esac
ENV_NAME="${ENV:-}"
case "$ENV_NAME" in staging|prod) ;; *) die "ENV must be staging or prod (got '${ENV_NAME}')" ;; esac

COMPOSE_FILE="${COMPOSE_FILE:-deploy/docker-compose.yml}"
OVERRIDE_FILE="${COMPOSE_OVERRIDE:-deploy/docker-compose.${ENV_NAME}.yml}"
ENV_FILE="${ENV_FILE:-deploy/${ENV_NAME}.env}"
STATE_DIR="${STATE_DIR:-deploy/.state}"
PROJECT="jobhot-${ENV_NAME}"
RELEASES="${STATE_DIR}/${ENV_NAME}.releases"

command -v docker >/dev/null || die "docker is not installed (or DOCKER_HOST points nowhere): install Docker with the compose plugin"
[[ -f "$COMPOSE_FILE" ]] || die "$COMPOSE_FILE not found: the compose files are DEP-03 and have not been written yet (see TODO.md), so there is nothing to deploy"
[[ -f "$ENV_FILE" ]] || die "$ENV_FILE not found: copy .env.example, fill in the real values for ${ENV_NAME} (docs/configuration.md) and chmod 600 it"
perm="$(stat -c '%a' "$ENV_FILE" 2>/dev/null || stat -f '%Lp' "$ENV_FILE")"
[[ "${perm: -2}" == "00" ]] || die "$ENV_FILE is readable by group or other (mode $perm): chmod 600 $ENV_FILE"

compose() {
  local files=(-f "$COMPOSE_FILE")
  [[ -f "$OVERRIDE_FILE" ]] && files+=(-f "$OVERRIDE_FILE")
  docker compose -p "$PROJECT" --env-file "$ENV_FILE" "${files[@]}" "$@"
}

# Production changes need a person to say so: CONFIRM=prod in the environment, or typing the word at a terminal.
confirm() {
  [[ "$ENV_NAME" == "prod" ]] || return 0
  [[ "${CONFIRM:-}" == "prod" ]] && return 0
  [[ -t 0 ]] || die "refusing to $1 PRODUCTION without CONFIRM=prod (there is no terminal to ask)"
  read -r -p "This will $1 PRODUCTION. Type 'prod' to continue: " answer
  [[ "$answer" == "prod" ]] || die "not confirmed"
}

current_tag() { if [[ -f "$RELEASES" ]]; then awk 'NF {t = $3} END {print t}' "$RELEASES"; fi; }
# The last tag that differs from the current one, in the order the stack actually ran them.
previous_tag() { if [[ -f "$RELEASES" ]]; then awk 'NF {if ($3 != last) {prev = last; last = $3}} END {print prev}' "$RELEASES"; fi; }
record() { mkdir -p "$STATE_DIR"; echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $1 $2" >> "$RELEASES"; }

# Bring the stack to one image tag and wait until every service with a healthcheck is healthy.
roll_to() {
  local tag="$1"
  [[ "$tag" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]] || die "'$tag' is not a valid image tag"
  export JOBHOT_TAG="$tag"
  if [[ "${NO_PULL:-}" != "1" ]]; then note "pulling the images for $tag"; compose pull; fi
  note "starting $PROJECT at $tag"
  compose up -d --remove-orphans --wait --wait-timeout "${WAIT:-180}"
}

# A deliberately small check on the PUBLIC address (the proxy hides /health/*). The scripted smoke test with a login is DEP-14.
smoke() {
  if [[ -z "${SMOKE_URL:-}" ]]; then note "SMOKE_URL is not set: no check after the start (set it to the site's address)"; return 0; fi
  local base="${SMOKE_URL%/}" path
  for path in / /api/v1/jobs; do
    curl -fsS -o /dev/null --max-time 10 --retry 8 --retry-delay 4 --retry-all-errors "${base}${path}" || { echo "ops: the check of ${base}${path} failed" >&2; return 1; }
  done
  note "the site answers (${base}/ and ${base}/api/v1/jobs)"
}

case "$COMMAND" in
  deploy)
    tag="${TAG:-}"
    if [[ -z "$tag" ]]; then
      [[ "$ENV_NAME" == "prod" ]] && die "prod needs an explicit TAG=<the tag staging already ran>, not whatever HEAD happens to be"
      tag="$(git rev-parse --short=12 HEAD 2>/dev/null)" || die "no TAG given and this is not a git checkout"
    fi
    confirm "deploy $tag to"
    previous="$(current_tag)"
    roll_to "$tag"
    if smoke; then
      record deploy "$tag"
      note "deployed $tag to ${ENV_NAME}${previous:+ (it was $previous; 'make rollback ENV=$ENV_NAME' goes back to it)}"
    else
      if [[ -n "$previous" ]]; then
        note "going back to $previous"
        roll_to "$previous"
        record rollback-auto "$previous"
        die "$tag failed its check after the start; the stack is back on $previous"
      fi
      die "$tag failed its check after the start and there is no earlier release to go back to: look at 'make logs ENV=$ENV_NAME'"
    fi
    ;;
  rollback)
    target="${TAG:-$(previous_tag)}"
    [[ -n "$target" ]] || die "no earlier release is recorded in $RELEASES: give TAG=<tag>"
    [[ "$target" != "$(current_tag)" ]] || die "$target is already the current release"
    confirm "roll back to $target on"
    roll_to "$target"
    smoke || die "now on $target, but it failed its check: look at 'make logs ENV=$ENV_NAME'"
    record rollback "$target"
    note "now on $target. Database migrations are NOT undone (they only go forward); if one of them does not suit this release, restore a backup (make restore) instead."
    ;;
  logs)
    compose logs -f --tail "${TAIL:-200}" ${SERVICE:+"$SERVICE"}
    ;;
esac
