import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Native shell for the phone apps.
 *
 * The web build is copied into the app from dist/public. The app has no server
 * of its own, so set VITE_API_BASE_URL to the public server at build time (see
 * the README). iOS loads the files from capacitor://localhost and Android from
 * https://localhost.
 */
const config: CapacitorConfig = {
  appId: "com.mobilemaction.app",
  appName: "Mobile MACtion",
  webDir: "dist/public",
};

export default config;
