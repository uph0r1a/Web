// The one place that reads public, build-time settings (VER-04). Everything here ends up in the browser bundle, so only
// VITE_* values belong in it and never a secret: `scripts/env-guard.mjs` (the `prebuild` step) fails a build that tries.

/**
 * Legacy `?action=` endpoint (NEW-134: most pages still use it). A relative path, so the browser calls whatever origin served the
 * page: in dev the Vite proxy rewrites `/server/*` to JOBHOT_API, in production the reverse proxy (Caddy, see
 * docs/decisions/ADR-frontend-host.md) forwards it to the API's adapter. Set `VITE_API_URL` to a full URL to bypass that.
 */
const LEGACY_API_PATH = '/server/index.php';

/** The ASP.NET Core REST API (`/api/v1`), also relative by default. Set `VITE_API_BASE` to a full URL to bypass the proxy. */
const REST_API_PATH = '/api/v1';

// Callers append paths that start with "/" (`${REST_URL}/employer/jobs`), so a trailing slash in the setting
// ("https://api.example.com/api/v1/") would produce "//employer/jobs"; drop it here (VER-02).
const fromEnv = (value: string | undefined, fallback: string): string => {
    const trimmed = (value ?? '').trim().replace(/\/+$/, '');
    return trimmed === '' ? fallback : trimmed;
};

export const API_URL = fromEnv(import.meta.env.VITE_API_URL, LEGACY_API_PATH);

export const REST_URL = fromEnv(import.meta.env.VITE_API_BASE, REST_API_PATH);
