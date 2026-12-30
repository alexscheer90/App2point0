/**
 * App update notice rules.
 *
 * A phone build carries its own copy of the app files. The server version
 * (package.json `version`) and the version that testers or readers can
 * install are different facts:
 * - serverVersion is the deployed server code version. It is never used as
 *   the version to install.
 * - latestVersion is the version actually available to install. It comes
 *   only from explicit release settings on the server.
 *
 * During beta (the default) the update check does not start a public store
 * redirect and mandatory updates are disabled:
 * - Legacy clients (no ?channel=beta) receive latestVersion: null, so old
 *   TestFlight builds do not show a pop-up that would open the App Store.
 * - Beta clients receive APP_TESTER_VERSION only when it is set. TestFlight
 *   sends its own update notice, so this is normally empty.
 * - APP_MIN_VERSION is ignored and minVersion is always null.
 * - Store links are null. The app never opens a public store page in beta.
 *
 * Set APP_PUBLIC_STORE=true only after the app is in the public stores.
 */

/** App Store listing for the iOS app, Mobile #MACtion (Apple ID 6463467308). */
export const IOS_STORE_URL = "https://apps.apple.com/app/id6463467308";

/** Google Play listing for the Android app (com.mobilemaction.app). */
export const ANDROID_STORE_URL =
  "https://play.google.com/store/apps/details?id=com.mobilemaction.app";

export const DEFAULT_UPDATE_MESSAGE =
  "A new version of Mobile #MACtion is ready. Update your app to keep using it.";

export const BETA_UPDATE_MESSAGE =
  "A new beta build of Mobile #MACtion is ready. Install it from TestFlight.";

export type UpdateChannel = "beta" | "public";

export interface AppUpdateNotice {
  /** The newest version available to install. Null when none is published. */
  latestVersion: string | null;
  /** The oldest version that can still run. Always null during beta. */
  minVersion: string | null;
  /** The deployed server code version. Never used as an install target. */
  serverVersion: string;
  /** The version currently offered to testers. Null during beta by default. */
  testerVersion: string | null;
  message: string;
  iosUrl: string | null;
  androidUrl: string | null;
  channel: UpdateChannel;
  mandatoryUpdatesEnabled: boolean;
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
 * - none: no version is offered, or the app is current.
 * - optional: a newer version exists; the reader may pick "Not now".
 * - required: the app is older than minVersion; the reader must update.
 */
export function updateDecision(
  current: string,
  notice: Pick<AppUpdateNotice, "latestVersion" | "minVersion">,
): UpdateDecision {
  if (!notice.latestVersion) return "none";
  if (!isVersionOlder(current, notice.latestVersion)) return "none";
  if (notice.minVersion && isVersionOlder(current, notice.minVersion)) return "required";
  return "optional";
}

/**
 * Build the notice for GET /api/app-version.
 *
 * APP_PUBLIC_STORE=true turns on public store rules. Any other value (or no
 * value) keeps beta rules. `testerRequest` is true only when the app sends
 * ?channel=beta. Legacy clients without that parameter never get a version
 * during beta, so an old build cannot open an unavailable App Store page.
 */
export function buildAppUpdateNotice(
  env: Record<string, string | undefined>,
  appVersion: string,
  options: { testerRequest?: boolean } = {},
): AppUpdateNotice {
  const publicStore = (env.APP_PUBLIC_STORE || "").trim().toLowerCase() === "true";
  const message = (env.APP_UPDATE_MESSAGE || "").trim();

  if (!publicStore) {
    const testerVersion = (env.APP_TESTER_VERSION || "").trim() || null;
    return {
      latestVersion: options.testerRequest === true ? testerVersion : null,
      minVersion: null,
      serverVersion: appVersion,
      testerVersion,
      message: message || BETA_UPDATE_MESSAGE,
      iosUrl: null,
      androidUrl: null,
      channel: "beta",
      mandatoryUpdatesEnabled: false,
    };
  }

  const latestVersion = (env.APP_LATEST_VERSION || "").trim() || null;
  const minVersion = (env.APP_MIN_VERSION || "").trim() || null;
  return {
    latestVersion,
    minVersion,
    serverVersion: appVersion,
    testerVersion: latestVersion,
    message: message || DEFAULT_UPDATE_MESSAGE,
    iosUrl: IOS_STORE_URL,
    androidUrl: ANDROID_STORE_URL,
    channel: "public",
    mandatoryUpdatesEnabled: true,
  };
}
