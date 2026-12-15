#!/usr/bin/env bash
# Start the local dev stack: MariaDB seed (imported + checked) -> PHP API on :8081 -> Vite on :5173 with a proxy.
# Requires: mariadb client + running MariaDB on localhost, php 8.x, node/npm, python3.  LOCALHOST ONLY — never deploy this stack.
# Usage: bash scripts/dev-up.sh [--reset]     (--reset drops and re-imports the local `jobhot` database)
set -euo pipefail
cd "$(dirname "$0")/.."

for t in mariadb php node npm python3; do command -v "$t" >/dev/null || { echo "missing tool: $t" >&2; exit 1; }; done
MDB=(mariadb -uroot --default-character-set=utf8mb4)
"${MDB[@]}" -e "select 1" >/dev/null 2>&1 || { echo "cannot connect to local MariaDB as root (is it running?)" >&2; exit 1; }

count() { "${MDB[@]}" -N -e "select count(*) from jobhot.$1" 2>/dev/null || echo 0; }
if [[ "${1:-}" == "--reset" ]]; then "${MDB[@]}" -e "DROP DATABASE IF EXISTS jobhot"; fi
if [[ "$(count jobs)" == "0" ]]; then
  echo ">> importing seed (scripts/check-seed.sh: drops jobhot, imports server/jobhot.sql, asserts counts + Vietnamese)"
  bash scripts/check-seed.sh
fi
J=$(count jobs); A=$(count applications); U=$(count users)
[[ "$J" == "10" && "$A" == "6" ]] || { echo "seed check failed: jobs=$J (want 10) applications=$A (want 6); run with --reset" >&2; exit 1; }
VN=$("${MDB[@]}" -N -e "select name from jobhot.categories where name like 'Công nghệ%' limit 1")
[[ "$VN" == "Công nghệ thông tin" ]] || { echo "Vietnamese round-trip failed (got: '$VN')" >&2; exit 1; }
echo ">> seed ok: users=$U jobs=$J applications=$A; Vietnamese round-trip ok"
echo ">> NOTE: seeded deadlines are in the past (NEW-107) — 'no open jobs' is a data issue, not a UI bug."

[[ -d node_modules ]] || npm ci
php -S 127.0.0.1:8081 -t server >/tmp/jobhot-php.log 2>&1 & PHP_PID=$!
trap 'kill $PHP_PID 2>/dev/null || true' EXIT
sleep 1
curl -fsS "http://127.0.0.1:8081/index.php?action=get-stats" >/dev/null || { echo "API did not start; see /tmp/jobhot-php.log" >&2; exit 1; }
echo ">> API  http://127.0.0.1:8081/index.php   |  App  http://localhost:5173   (Ctrl-C stops both)"
JOBHOT_API="${JOBHOT_API:-http://127.0.0.1:8081}" npx vite --port 5173 --strictPort   # this script starts PHP; the .NET API is the Vite default otherwise
