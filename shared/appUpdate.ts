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
 * Audience rules:
 * - Beta is the default. Legacy clients (no ?channel=beta) get no version.
 * - TestFlight (iOS beta) and Google Play testing (Android beta) clients get
 *   a tester version only when it is set. APP_IOS_TESTER_VERSION and
 *   APP_ANDROID_TESTER_VERSION let the owner announce one platform at a time;
 *   when a platform variable is absent, APP_TESTER_VERSION applies to both.
 *   They get a testing invite link only from APP_TESTFLIGHT_URL or
 *   APP_PLAY_TESTING_URL, never a public store link. Mandatory updates are
 *   always off during beta.
 * - Web beta clients get no update notice; a web deployment updates itself.
 * - Public store rules start only with APP_PUBLIC_STORE=true. Then
 *   APP_LATEST_VERSION is the install target, APP_MIN_VERSION is checked
 *   against it (a minimum above the latest version is ignored), and store
 *   links are platform-specific.
 * - Build numbers can also trigger a notice when the version is equal and the
 *   installed build is older than the offered build.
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
export type UpdatePlatform = "ios" | "android" | "web";
export type UpdateDistribution = "testflight" | "play-testing" | "public" | "web" | "beta";

export interface AppUpdateNotice {
  /** The newest version available to install. Null when none is published. */
  latestVersion: string | null;
  /** The oldest version that can still run. Always null during beta. */
  minVersion: string | null;
  /** The deployed server code version. Never used as an install target. */
  serverVersion: string;
  /** The version currently offered to testers. Null during beta by default. */
  testerVersion: string | null;
  /** Build number offered to testers, when set. */
  testerBuild: number | null;
  /** Build number offered to install (tester build in beta, store build in public). */
  latestBuild: number | null;
  /** Oldest build that may still run. Always null during beta. */
  minBuild: number | null;
  message: string;
  iosUrl: string | null;
  androidUrl: string | null;
  /** TestFlight or Google Play testing invite. Never a public store link. */
  testerUrl: string | null;
  channel: UpdateChannel;
  platform: UpdatePlatform | null;
  distribution: UpdateDistribution;
  mandatoryUpdatesEnabled: boolean;
}

/** Parse "1.2.3" into numeric parts. Returns null when it is not a version. */
export function parseAppVersion(value: string): number[] | null {
  const clean = value.trim().replace(/^v/i, "").split(/[-+]/)[0];
  if (!/^\d+(?:\.\d+)*$/.test(clean)) return null;
  return clean.split(".").map((part) => Number(part));
}

/** Remove a leading v and return the clean version when it is valid. */
export function cleanAppVersion(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!parseAppVersion(text)) return null;
  return text.replace(/^v/i, "");
}

/** Parse a positive whole build number. Returns null for anything else. */
export function parseBuildNumber(value: unknown): number | null {
  const text = String(value ?? "").trim();
  if (!/^\d+$/.test(text)) return null;
  const number = Number(text);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

/** Compare two versions: -1 when a is older, 0 when equal, 1 when newer. */
export function compareAppVersions(a: string, b: string): number | null {
  const left = parseAppVersion(a);
  const right = parseAppVersion(b);
  if (!left || !right) return null;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const l = left[i] ?? 0;
    const r = right[i] ?? 0;
    if (l !== r) return l < r ? -1 : 1;
  }
  return 0;
}

/** True when `current` is older than `latest`. Equal or bad values give false. */
export function isVersionOlder(current: string, latest: string): boolean {
  return compareAppVersions(current, latest) === -1;
}

function isDeliverableVersion(value: string | null): value is string {
  return Boolean(value && parseAppVersion(value));
}

/**
 * True when a beta invite link is safe for the platform. TestFlight links must
 * be on testflight.apple.com. Google Play testing links must be on
 * play.google.com under /apps/testing/. Public store pages are rejected.
 */
export function isAllowedTesterUrl(url: string | null | undefined, platform: UpdatePlatform): boolean {
  if (!url || platform === "web") return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== "443") return false;
    if (platform === "ios") {
      return parsed.hostname === "testflight.apple.com";
    }
    return (
      parsed.hostname === "play.google.com" &&
      parsed.pathname.startsWith("/apps/testing/")
    );
  } catch {
    return false;
  }
}

function normalizePlatform(value: UpdatePlatform | null | undefined): UpdatePlatform | null {
  return value === "ios" || value === "android" || value === "web" ? value : null;
}

/**
 * Read a beta tester setting for one platform.
 *
 * A platform variable that is present (even as an empty string) wins over the
 * shared APP_TESTER_* variable. This lets the owner turn a notice on or off
 * for iOS and Android separately, while older single-platform setups keep
 * working through the shared name.
 */
function testerSetting(
  env: Record<string, string | undefined>,
  platform: UpdatePlatform | null,
  name: "VERSION" | "BUILD",
): string | undefined {
  const platformKey =
    platform === "ios"
      ? `APP_IOS_TESTER_${name}`
      : platform === "android"
        ? `APP_ANDROID_TESTER_${name}`
        : null;
  if (
    platformKey &&
    Object.prototype.hasOwnProperty.call(env, platformKey) &&
    env[platformKey] !== undefined
  ) {
    return env[platformKey];
  }
  return env[`APP_TESTER_${name}`];
}

/**
 * Build the notice for GET /api/app-version.
 *
 * APP_PUBLIC_STORE=true turns on public store rules. Any other value keeps
 * beta rules. `testerRequest` is true only when the app sends ?channel=beta.
 * Legacy clients without that parameter never get a version during beta, so
 * an old build cannot open an unavailable public store page.
 */
export function buildAppUpdateNotice(
  env: Record<string, string | undefined>,
  appVersion: string,
  options: {
    testerRequest?: boolean;
    platform?: UpdatePlatform | null;
  } = {},
): AppUpdateNotice {
  const publicStore = (env.APP_PUBLIC_STORE || "").trim().toLowerCase() === "true";
  const message = (env.APP_UPDATE_MESSAGE || "").trim();
  const platform = normalizePlatform(options.platform);

  if (!publicStore) {
    const testerVersionRaw = cleanAppVersion(testerSetting(env, platform, "VERSION"));
    const testerVersion = isDeliverableVersion(testerVersionRaw) ? testerVersionRaw : null;
    const testerBuild = testerVersion ? parseBuildNumber(testerSetting(env, platform, "BUILD")) : null;
    const testerRequest = options.testerRequest === true;
    // Web apps update with a normal deploy. Do not show a phone-style notice.
    const offerTesterVersion = testerRequest && platform !== "web" && testerVersion !== null;
    const testerUrl = offerTesterVersion && platform
      ? isAllowedTesterUrl(
          platform === "ios" ? env.APP_TESTFLIGHT_URL : env.APP_PLAY_TESTING_URL,
          platform,
        )
        ? (platform === "ios" ? env.APP_TESTFLIGHT_URL : env.APP_PLAY_TESTING_URL)!.trim()
        : null
      : null;
    const distribution: UpdateDistribution =
      testerRequest && platform === "ios"
        ? "testflight"
        : testerRequest && platform === "android"
          ? "play-testing"
          : platform === "web"
            ? "web"
            : "beta";

    return {
      latestVersion: offerTesterVersion ? testerVersion : null,
      minVersion: null,
      serverVersion: appVersion,
      testerVersion,
      testerBuild,
      latestBuild: offerTesterVersion ? testerBuild : null,
      minBuild: null,
      message: message || BETA_UPDATE_MESSAGE,
      iosUrl: null,
      androidUrl: null,
      testerUrl,
      channel: "beta",
      platform,
      distribution,
      mandatoryUpdatesEnabled: false,
    };
  }

  const latestVersion = cleanAppVersion(env.APP_LATEST_VERSION);
  const latestBuild = isDeliverableVersion(latestVersion)
    ? parseBuildNumber(env.APP_LATEST_BUILD)
    : null;

  // A minimum above the latest offered version is invalid. Ignoring it keeps
  // the app usable and avoids a forced update that has no target.
  let minVersion = cleanAppVersion(env.APP_MIN_VERSION);
  if (
    !isDeliverableVersion(latestVersion) ||
    !isDeliverableVersion(minVersion) ||
    isVersionOlder(latestVersion, minVersion)
  ) {
    minVersion = null;
  }

  // A minimum build only applies when it is on the same version as the latest
  // build, and it cannot be above the latest build.
  let minBuild = parseBuildNumber(env.APP_MIN_BUILD);
  if (
    !minVersion ||
    !latestBuild ||
    minVersion !== latestVersion ||
    latestBuild === null ||
    minBuild === null ||
    minBuild > latestBuild
  ) {
    minBuild = null;
  }

  const storeUrlsForPlatform = platform === null || platform === "ios" || platform === "android";
  const iosUrl =
    storeUrlsForPlatform && (platform === null || platform === "ios") ? IOS_STORE_URL : null;
  const androidUrl =
    storeUrlsForPlatform && (platform === null || platform === "android")
      ? ANDROID_STORE_URL
      : null;
  const distribution: UpdateDistribution =
    platform === "web" ? "web" : "public";

  return {
    latestVersion: isDeliverableVersion(latestVersion) ? latestVersion : null,
    minVersion,
    serverVersion: appVersion,
    testerVersion: isDeliverableVersion(latestVersion) ? latestVersion : null,
    testerBuild: latestBuild,
    latestBuild,
    minBuild,
    message: message || DEFAULT_UPDATE_MESSAGE,
    iosUrl,
    androidUrl,
    testerUrl: null,
    channel: "public",
    platform,
    distribution,
    mandatoryUpdatesEnabled: minVersion !== null,
  };
}

export type UpdateDecision = "none" | "optional" | "required";

/**
 * What the pop-up should do for the installed version and build.
 * - none: no version is offered, the app is current, or the values are invalid.
 * - optional: a newer version or build exists and the reader may dismiss it.
 * - required: the app is below a valid minVersion (or minBuild) and the update
 *   has a real target. This never becomes "required" without a latest target.
 */
export function updateDecision(
  current: string,
  notice: Pick<AppUpdateNotice, "latestVersion" | "minVersion"> & {
    latestBuild?: number | null;
    minBuild?: number | null;
  },
  currentBuild?: number | null,
): UpdateDecision {
  const latest = notice.latestVersion;
  if (!isDeliverableVersion(latest)) return "none";
  const comparison = compareAppVersions(current, latest);
  if (comparison === null || comparison === 1) return "none";

  if (comparison === -1) {
    const min = isDeliverableVersion(notice.minVersion ?? null)
      ? notice.minVersion ?? null
      : null;
    const validMin = min !== null && !isVersionOlder(latest, min);
    return validMin && isVersionOlder(current, min) ? "required" : "optional";
  }

  // Same marketing version: compare build numbers when both are known.
  const latestBuild = parseBuildNumber(notice.latestBuild);
  const installedBuild = parseBuildNumber(currentBuild);
  if (latestBuild === null || installedBuild === null || installedBuild >= latestBuild) {
    return "none";
  }
  const minBuild = parseBuildNumber(notice.minBuild);
  if (minBuild !== null && minBuild <= latestBuild) {
    const minVersion = notice.minVersion ?? null;
    if (minVersion === latest && installedBuild < minBuild) return "required";
  }
  return "optional";
}
