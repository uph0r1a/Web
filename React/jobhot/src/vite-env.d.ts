/// <reference types="vite/client" />

// Typed `import.meta.env` — add every VITE_* variable the app reads here.
interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
