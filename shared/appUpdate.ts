/**
 * App update notice rules.
 *
 * A phone build carries its own copy of the app files. It keeps that old copy
 * until the reader installs a newer build from the App Store or Google Play.
 * The server says which version is newest. When the installed version is older,
 * the app shows an update pop-up.
 */

/** App Store listing for the iOS app, Mobile #MACtion (Apple ID 6463467308). */
export const IOS_STORE_URL = "https://apps.apple.com/app/id6463467308";

/** Google Play listing for the Android app (com.mobilemaction.app). */
export const ANDROID_STORE_URL =
  "https://play.google.com/store/apps/details?id=com.mobilemaction.app";

export const DEFAULT_UPDATE_MESSAGE =
  "A new version of Mobile #MACtion is ready. Update your app to keep using it.";

export interface AppUpdateNotice {
  /** The newest version in the stores. */
  latestVersion: string;
  /** The oldest version that can still run. When set, older versions must update. */
  minVersion: string | null;
  message: string;
  iosUrl: string;
  androidUrl: string;
}

/** Parse "1.2.3" into numeric parts. Returns null when it is not a version. */
export function parseAppVersion(value: string): number[] | null {
  const clean = value.trim().replace(/^v/i, "").split(/[-+]/)[0];
  if (!/^\d+(?:\.\d+)*$/.test(clean)) return null;
  return clean.split(".").map((part) => Number(part));
}

/** True when `current` is older than `latest`. Equal or bad values give false. */
export function isVersionOlder(current: string, latest: string): boolean {
  const a = parseAppVersion(current);
  const b = parseAppVersion(latest);
  if (!a || !b) return false;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    const left = a[i] ?? 0;
    const right = b[i] ?? 0;
    if (left !== right) return left < right;
  }
  return false;
}

export type UpdateDecision = "none" | "optional" | "required";

/**
 * What the pop-up should do for the installed version.
 * - none: the app is current.
 * - optional: a newer version exists; the reader may pick "Not now".
 * - required: the app is older than minVersion; the reader must update.
 */
export function updateDecision(
  current: string,
  notice: Pick<AppUpdateNotice, "latestVersion" | "minVersion">,
): UpdateDecision {
  if (!isVersionOlder(current, notice.latestVersion)) return "none";
  if (notice.minVersion && isVersionOlder(current, notice.minVersion)) return "required";
  return "optional";
}

/**
 * Read the update settings from environment variables.
 * APP_LATEST_VERSION sets the newest version (default: the server's
 * package.json version, the same version the app reports as installed).
 * APP_MIN_VERSION makes older versions update before they can continue.
 * APP_UPDATE_MESSAGE replaces the default pop-up text.
 */
export function buildAppUpdateNotice(
  env: Record<string, string | undefined>,
  appVersion: string,
): AppUpdateNotice {
  const latestVersion = (env.APP_LATEST_VERSION || "").trim() || appVersion;
  const minVersion = (env.APP_MIN_VERSION || "").trim() || null;
  const message = (env.APP_UPDATE_MESSAGE || "").trim() || DEFAULT_UPDATE_MESSAGE;
  return {
    latestVersion,
    minVersion,
    message,
    iosUrl: IOS_STORE_URL,
    androidUrl: ANDROID_STORE_URL,
  };
}
