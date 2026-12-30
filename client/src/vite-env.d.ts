/// <reference types="vite/client" />

/** Set at build time from package.json, so the About card can show a version. */
declare const __APP_VERSION__: string;
declare const __APP_BUILD__: string;

interface ImportMetaEnv {
  /** Where testers and readers send feedback. Overrides the default address. */
  readonly VITE_SUPPORT_EMAIL?: string;
  /** Public server origin for the phone apps, for example https://api.example.com. */
  readonly VITE_API_BASE_URL?: string;
  /** Public website origin for share links. Falls back to VITE_API_BASE_URL. */
  readonly VITE_PUBLIC_WEB_URL?: string;
}
