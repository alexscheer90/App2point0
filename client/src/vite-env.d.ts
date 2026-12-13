/// <reference types="vite/client" />

/** Set at build time from package.json, so the About card can show a version. */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /** Where testers and readers send feedback. Empty or missing hides the link. */
  readonly VITE_SUPPORT_EMAIL?: string;
}
