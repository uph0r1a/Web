#!/usr/bin/env bash
# Runs every gate CI runs (.github/workflows/ci.yml). Run it before you push; paste its tail into the PR.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== front end =="
npm run typecheck
npm run lint
npm run format:check
npm test
bash scripts/test-ops.sh
npm run build
node scripts/check-csp.mjs
node scripts/check-no-console.mjs
# The two proxy checks need the caddy binary (and, for the browser one, Playwright + Chromium); CI always runs them, here they run when present.
if command -v caddy >/dev/null 2>&1 || [ -n "${CADDY_BIN:-}" ]; then
  python3 scripts/smoke-caddy.py
  python3 scripts/csp-browser-check.py
else
  echo "caddy not found: smoke-caddy.py and csp-browser-check.py skipped (CI still runs them)"
fi
# The glass safety check (DES-08) needs Playwright with a Chromium and Pillow; CI always runs it.
if python3 -c "import playwright, PIL" >/dev/null 2>&1; then
  python3 scripts/glass-check.py
else
  echo "playwright/pillow not installed: glass-check.py skipped (CI still runs it)"
fi
# The web image (DEP-02) needs a Docker daemon; CI always builds and checks it, here it runs when a daemon is reachable.
if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  bash scripts/smoke-web-image.sh
  bash scripts/smoke-api-image.sh
else
  echo "no Docker daemon: smoke-web-image.sh and smoke-api-image.sh skipped (CI still runs them)"
fi
npm audit --audit-level=high

echo "== back end =="
if command -v dotnet >/dev/null 2>&1; then
  dotnet build backend/JobHot.slnx -c Release
  dotnet test backend/JobHot.slnx -c Release --no-build
else
  echo "dotnet SDK not found: skipped (CI still runs it)"
fi

echo "All gates passed."
