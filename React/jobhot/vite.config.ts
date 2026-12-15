import { fileURLToPath, URL } from 'node:url'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Dev proxy (src/lib/api.ts): `/server/index.php?action=...` (legacy contract) and `/api/v1/...` (REST) on the SPA's own origin.
// JOBHOT_API picks the back end: the ASP.NET Core API on :8082 (default; serves both contracts) or the old PHP `php -S` on :8081 (serves only
// the legacy routes; `scripts/dev-up.sh` sets it). The employer jobs/candidates tabs and the admin dashboard use /api/v1, so they need the .NET API.
// For a deployed build set VITE_API_URL / VITE_API_BASE instead (see .env.example); the proxy is dev-only.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const target = process.env['JOBHOT_API'] ?? env['JOBHOT_API'] ?? 'http://127.0.0.1:8082'

  return {
    plugins: [react(), tailwindcss()],
    // SEC-25 / DEP-02: a production bundle carries no console output and no debugger statements (API responses and user data must not end up in a
    // visitor's console). Development and tests keep them. scripts/check-no-console.mjs proves it on the built files.
    esbuild: mode === 'production' ? { drop: ['console', 'debugger'] } : {},
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.mjs'],
      css: false,
      restoreMocks: true,
    },
    server: {
      proxy: {
        '/server': { target, changeOrigin: true, rewrite: (p: string) => p.replace(/^\/server/, '') },
        '/api': { target, changeOrigin: true },
      },
    },
  }
})
