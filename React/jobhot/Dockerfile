# syntax=docker/dockerfile:1
# The web image (DEP-02): the Vite build served by Caddy with deploy/Caddyfile. Two stages, so Node and node_modules never reach the image that runs.
#
#   docker build -t jobhot-web .                                       same-origin API (the Caddyfile routes /api/* and /server/index.php to the API)
#   docker build -t jobhot-web --build-arg VITE_API_BASE=https://api.example.com/api/v1 --build-arg VITE_API_URL=https://api.example.com/index.php .
#   docker build -t jobhot-web --build-arg PROXY_IMAGE=jobhot-proxy .  on top of the image with proxy rate limits (deploy/caddy/Dockerfile, DEP-18)
#
# Only the two PUBLIC build arguments exist: every VITE_* value is copied into the browser bundle, and build arguments stay readable in `docker history`
# (scripts/env-guard.mjs refuses secret-looking VITE_* values, and scripts/web-image.test.mjs refuses any other ARG). Runtime settings (SITE_ADDRESS,
# API_UPSTREAM, HSTS_VALUE, ...) are environment variables of the container, see the header of deploy/Caddyfile.
#
# What the build proves before an image exists: `npm ci` from the lockfile, the prebuild guards, a production bundle without console output (SEC-25) and
# one that fits the Content-Security-Policy of deploy/Caddyfile (SEC-18). Caching, SPA fallback, headers and the API routes are the Caddyfile's job.
# NOT BUILT in the sandbox that wrote it (no Docker daemon there): scripts/smoke-web-image.sh builds and checks it, and CI runs that (job `web-image`).
ARG NODE_VERSION=22
ARG PROXY_IMAGE=caddy:2.10.0

# ---- build: dependencies from the lockfile, then the production bundle ----
# Debian-based on purpose: the lockfile carries the glibc native packages (esbuild, rollup, lightningcss, tailwind oxide), the same ones CI uses.
FROM node:${NODE_VERSION}-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY index.html vite.config.ts tsconfig.json tsconfig.app.json tsconfig.node.json ./
COPY public ./public
COPY src ./src
COPY scripts ./scripts
COPY deploy/Caddyfile ./deploy/Caddyfile
ARG VITE_API_URL
ARG VITE_API_BASE
# An argument that was passed empty must behave like one that was not passed: the app then uses its same-origin defaults.
RUN if [ -z "${VITE_API_URL:-}" ]; then unset VITE_API_URL; fi; \
    if [ -z "${VITE_API_BASE:-}" ]; then unset VITE_API_BASE; fi; \
    npm run build \
    && node scripts/check-csp.mjs \
    && node scripts/check-no-console.mjs

# ---- web: Caddy and the build, nothing else ----
FROM ${PROXY_IMAGE} AS web
LABEL org.opencontainers.image.title="jobhot-web" \
      org.opencontainers.image.description="JobHot front end served by Caddy (SPA fallback, immutable asset cache, security headers, API routing)"
COPY --from=build /app/dist /srv
COPY deploy/Caddyfile /etc/caddy/Caddyfile
# Ports 80 and 443 and the /data (certificates) and /config volumes come from the Caddy base image; mount /data on a named volume so certificates survive a redeploy.
