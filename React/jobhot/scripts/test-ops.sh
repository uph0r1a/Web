#!/usr/bin/env bash
# Tests of deploy/ops.sh (DEP-09) against a stand-in `docker` and `curl` that only record what they were asked to do. They prove the script's own logic
# (argument guards, the production gates, which tag goes to compose, the release history, rollback, the automatic rollback after a failed check).
# They do NOT prove that a real compose stack comes up: that needs DEP-01/02/03 and a Docker host, and is a separate step.
set -uo pipefail
cd "$(dirname "$0")/.."
OPS="$PWD/deploy/ops.sh"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
mkdir -p "$W/bin" "$W/state"
cat > "$W/bin/docker" <<'S'
#!/usr/bin/env bash
echo "docker $* [JOBHOT_TAG=${JOBHOT_TAG:-}]" >> "$SHIM_LOG"
if [[ "$*" == *" up "* && -n "${SHIM_UP_FAILS_FOR:-}" && "${JOBHOT_TAG:-}" == "$SHIM_UP_FAILS_FOR" ]]; then echo "service api is unhealthy" >&2; exit 1; fi
exit 0
S
cat > "$W/bin/curl" <<'S'
#!/usr/bin/env bash
echo "curl $*" >> "$SHIM_LOG"
[[ -f "$SHIM_CURL_FAIL" ]] && exit 22
exit 0
S
chmod +x "$W/bin/docker" "$W/bin/curl"
echo "services: {}" > "$W/compose.yml"
printf 'X=1\n' > "$W/staging.env"; chmod 600 "$W/staging.env"
cp "$W/staging.env" "$W/prod.env"; chmod 600 "$W/prod.env"
export SHIM_LOG="$W/log" SHIM_CURL_FAIL="$W/curl-fail" PATH="$W/bin:$PATH"
export COMPOSE_FILE="$W/compose.yml" STATE_DIR="$W/state" COMPOSE_OVERRIDE="$W/none.yml" NO_PULL=0

PASS=0; FAIL=0
ok() { PASS=$((PASS + 1)); echo "ok   $1"; }
bad() { FAIL=$((FAIL + 1)); echo "FAIL $1"; [[ -n "${2:-}" ]] && echo "     $2"; }
reset() { : > "$SHIM_LOG"; rm -f "$W/curl-fail" "$W/state"/*; unset SHIM_UP_FAILS_FOR CONFIRM SMOKE_URL TAG SERVICE TAIL; }
has() { if grep -qF -- "$2" <<<"${3:-$LAST}"; then ok "$1"; else bad "$1" "missing: $2"; fi; }
hasnt() { if grep -qF -- "$2" <<<"${3:-$LAST}"; then bad "$1" "unexpected: $2"; else ok "$1"; fi; }
logtxt() { cat "$SHIM_LOG"; }

# ---- guards
reset
out="$(ENV=staging ENV_FILE="$W/staging.env" bash "$OPS" 2>&1 </dev/null)"; st=$?; [[ $st != 0 ]] && ok "no command is refused" || bad "no command accepted"
out="$(ENV=staging ENV_FILE="$W/staging.env" bash "$OPS" nonsense 2>&1 </dev/null)"; has "unknown command is named" "unknown command 'nonsense'" "$out"
out="$(bash "$OPS" deploy 2>&1 </dev/null)"; has "ENV is required" "ENV must be staging or prod" "$out"
out="$(ENV=dev bash "$OPS" deploy 2>&1 </dev/null)"; has "ENV must be staging or prod" "ENV must be staging or prod" "$out"
out="$(ENV=staging COMPOSE_FILE="$W/missing.yml" ENV_FILE="$W/staging.env" bash "$OPS" deploy 2>&1 </dev/null)"; has "a missing compose file says DEP-03 is not there" "DEP-03" "$out"
out="$(ENV=staging ENV_FILE="$W/nope.env" bash "$OPS" deploy 2>&1 </dev/null)"; has "a missing env file is named" "nope.env not found" "$out"
chmod 644 "$W/staging.env"; out="$(ENV=staging ENV_FILE="$W/staging.env" TAG=t1 bash "$OPS" deploy 2>&1 </dev/null)"; has "an env file others can read is refused" "chmod 600" "$out"; chmod 600 "$W/staging.env"
out="$(ENV=staging ENV_FILE="$W/staging.env" TAG='bad tag;rm' bash "$OPS" deploy 2>&1 </dev/null)"; has "a tag with spaces or shell characters is refused" "not a valid image tag" "$out"
[[ ! -s "$SHIM_LOG" ]] && ok "no docker call happened for any refused command" || bad "docker was called for a refused command" "$(logtxt)"

# ---- deploy and release history
reset
ENV=staging ENV_FILE="$W/staging.env" TAG=v1 bash "$OPS" deploy >/dev/null 2>&1 </dev/null
L="$(logtxt)"
has "pulls the images" "compose -p jobhot-staging --env-file $W/staging.env -f $W/compose.yml pull [JOBHOT_TAG=v1]" "$L"
has "starts the stack and waits for healthy services" "up -d --remove-orphans --wait --wait-timeout 180 [JOBHOT_TAG=v1]" "$L"
has "records the release" " deploy v1" "$(cat "$W/state/staging.releases")"
reset
NO_PULL=1 ENV=staging ENV_FILE="$W/staging.env" TAG=v1 bash "$OPS" deploy >/dev/null 2>&1 </dev/null
hasnt "NO_PULL=1 skips the pull" " pull" "$(logtxt)"
reset
ENV=staging ENV_FILE="$W/staging.env" TAG=v1 WAIT=30 bash "$OPS" deploy >/dev/null 2>&1 </dev/null
has "WAIT sets the health timeout" "--wait-timeout 30" "$(logtxt)"
reset
out="$(ENV=staging ENV_FILE="$W/staging.env" TAG=v1 bash "$OPS" deploy 2>&1 </dev/null)"; has "SMOKE_URL unset says so" "SMOKE_URL is not set" "$out"
hasnt "no curl without SMOKE_URL" "curl" "$(logtxt)"

# ---- rollback
reset
for t in v1 v2; do ENV=staging ENV_FILE="$W/staging.env" TAG=$t bash "$OPS" deploy >/dev/null 2>&1 </dev/null; done
: > "$SHIM_LOG"
out="$(ENV=staging ENV_FILE="$W/staging.env" bash "$OPS" rollback 2>&1 </dev/null)"; st=$?
[[ $st == 0 ]] && ok "rollback with no TAG succeeds" || bad "rollback exit $st" "$out"
has "rollback starts the previous tag" "up -d --remove-orphans --wait --wait-timeout 180 [JOBHOT_TAG=v1]" "$(logtxt)"
has "rollback says migrations are not undone" "NOT undone" "$out"
has "rollback is recorded" " rollback v1" "$(cat "$W/state/staging.releases")"
out="$(ENV=staging ENV_FILE="$W/staging.env" bash "$OPS" rollback 2>&1 </dev/null)"; has "a second rollback goes forward again (previous of v1 is v2)" "starting jobhot-staging at v2" "$out"
out="$(ENV=staging ENV_FILE="$W/staging.env" TAG=v2 bash "$OPS" rollback 2>&1 </dev/null)"; has "rolling back to the current tag is refused" "already the current release" "$out"
reset
out="$(ENV=staging ENV_FILE="$W/staging.env" bash "$OPS" rollback 2>&1 </dev/null)"; st=$?
[[ $st != 0 ]] && ok "rollback with no history fails" || bad "rollback with no history succeeded"; has "and says why" "no earlier release" "$out"
reset
ENV=staging ENV_FILE="$W/staging.env" TAG=v1 bash "$OPS" deploy >/dev/null 2>&1 </dev/null
out="$(ENV=staging ENV_FILE="$W/staging.env" bash "$OPS" rollback 2>&1 </dev/null)"; has "one release only: nothing to go back to" "no earlier release" "$out"
reset
for t in v1 v2; do ENV=staging ENV_FILE="$W/staging.env" TAG=$t bash "$OPS" deploy >/dev/null 2>&1 </dev/null; done
ENV=staging ENV_FILE="$W/staging.env" TAG=v1 bash "$OPS" rollback >/dev/null 2>&1 </dev/null
: > "$SHIM_LOG"
ENV=staging ENV_FILE="$W/staging.env" TAG=v1 bash "$OPS" deploy >/dev/null 2>&1 </dev/null
has "deploying the same tag again is allowed (and re-applies it)" "JOBHOT_TAG=v1" "$(logtxt)"

reset
for t in v1 v2 v2; do ENV=staging ENV_FILE="$W/staging.env" TAG=$t bash "$OPS" deploy >/dev/null 2>&1 </dev/null; done
out="$(ENV=staging ENV_FILE="$W/staging.env" bash "$OPS" rollback 2>&1 </dev/null)"; has "re-deploying the current tag does not hide the release before it" "starting jobhot-staging at v1" "$out"

# ---- the check after the start
reset
ENV=staging ENV_FILE="$W/staging.env" TAG=v1 SMOKE_URL=https://staging.example bash "$OPS" deploy >/dev/null 2>&1 </dev/null
has "checks the site and the API" "https://staging.example/api/v1/jobs" "$(logtxt)"
has "retries while the stack settles" "--retry 8" "$(logtxt)"
reset
ENV=staging ENV_FILE="$W/staging.env" TAG=v1 bash "$OPS" deploy >/dev/null 2>&1 </dev/null
touch "$W/curl-fail"; : > "$SHIM_LOG"
out="$(ENV=staging ENV_FILE="$W/staging.env" TAG=v2 SMOKE_URL=https://staging.example bash "$OPS" deploy 2>&1 </dev/null)"; st=$?
[[ $st != 0 ]] && ok "a failed check makes the deploy fail" || bad "a failed check did not fail the deploy"
has "and puts the previous tag back" "JOBHOT_TAG=v1" "$(logtxt)"
has "says so" "back on v1" "$out"
has "records the automatic rollback" " rollback-auto v1" "$(cat "$W/state/staging.releases")"
hasnt "the failed tag is not recorded as a release" " deploy v2" "$(cat "$W/state/staging.releases")"
reset; touch "$W/curl-fail"
out="$(ENV=staging ENV_FILE="$W/staging.env" TAG=v1 SMOKE_URL=https://staging.example bash "$OPS" deploy 2>&1 </dev/null)"; st=$?
[[ $st != 0 ]] && ok "a failed first deploy fails" || bad "failed first deploy succeeded"; has "and says there is nothing to go back to" "no earlier release" "$out"
reset
ENV=staging ENV_FILE="$W/staging.env" TAG=v1 bash "$OPS" deploy >/dev/null 2>&1 </dev/null
out="$(ENV=staging ENV_FILE="$W/staging.env" TAG=v2 SHIM_UP_FAILS_FOR=v2 bash "$OPS" deploy 2>&1 </dev/null)"; st=$?
[[ $st != 0 ]] && ok "compose failing to become healthy fails the deploy" || bad "unhealthy stack deployed"
hasnt "and nothing is recorded for it" " deploy v2" "$(cat "$W/state/staging.releases")"
reset
ENV=staging ENV_FILE="$W/staging.env" TAG=v1 bash "$OPS" deploy >/dev/null 2>&1 </dev/null
touch "$W/curl-fail"
out="$(ENV=staging ENV_FILE="$W/staging.env" TAG=v2 SMOKE_URL=https://x.example SHIM_UP_FAILS_FOR=none bash "$OPS" rollback 2>&1 </dev/null)"; st=$?
[[ $st != 0 ]] && ok "a rollback that fails its check says so" || bad "failed check after rollback succeeded"

# ---- production gates
reset
out="$(ENV=prod ENV_FILE="$W/prod.env" bash "$OPS" deploy 2>&1 </dev/null)"; has "prod needs an explicit TAG" "explicit TAG" "$out"
out="$(ENV=prod ENV_FILE="$W/prod.env" TAG=v1 bash "$OPS" deploy 2>&1 </dev/null)"; has "prod without confirmation and without a terminal is refused" "CONFIRM=prod" "$out"
[[ ! -s "$SHIM_LOG" ]] && ok "nothing was started" || bad "prod started without confirmation" "$(logtxt)"
out="$(ENV=prod ENV_FILE="$W/prod.env" TAG=v1 CONFIRM=staging bash "$OPS" deploy 2>&1 </dev/null)"; has "the wrong confirmation word is refused" "CONFIRM=prod" "$out"
out="$(ENV=prod ENV_FILE="$W/prod.env" TAG=v1 CONFIRM=prod bash "$OPS" deploy 2>&1 </dev/null)"; has "prod with CONFIRM=prod deploys into its own project" "starting jobhot-prod at v1" "$out"
ENV=prod ENV_FILE="$W/prod.env" TAG=v2 CONFIRM=prod bash "$OPS" deploy >/dev/null 2>&1 </dev/null
out="$(ENV=prod ENV_FILE="$W/prod.env" bash "$OPS" rollback 2>&1 </dev/null)"; has "prod rollback needs confirmation too" "CONFIRM=prod" "$out"
out="$(ENV=prod ENV_FILE="$W/prod.env" CONFIRM=prod bash "$OPS" rollback 2>&1 </dev/null)"; has "prod rollback with CONFIRM=prod works" "starting jobhot-prod at v1" "$out"
[[ ! -e "$W/state/staging.releases" ]] && ok "staging and prod keep separate histories" || bad "history shared between environments"

# ---- logs
reset
ENV=staging ENV_FILE="$W/staging.env" bash "$OPS" logs >/dev/null 2>&1 </dev/null
has "logs follows with a tail" "logs -f --tail 200" "$(logtxt)"
: > "$SHIM_LOG"
ENV=staging ENV_FILE="$W/staging.env" SERVICE=api TAIL=50 bash "$OPS" logs >/dev/null 2>&1 </dev/null
has "logs can pick a service and a length" "logs -f --tail 50 api" "$(logtxt)"
: > "$SHIM_LOG"
ENV=prod ENV_FILE="$W/prod.env" bash "$OPS" logs >/dev/null 2>&1 </dev/null
has "reading logs needs no confirmation, even for prod" "logs -f" "$(logtxt)"

echo
echo "$PASS passed, $FAIL failed"
[[ "$FAIL" == 0 ]]
