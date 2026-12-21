/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Set for a debug build (VITE_DEBUG=1): see src/debug.ts and the pseudo-language in src/i18n. */
  readonly VITE_DEBUG?: string;
}
