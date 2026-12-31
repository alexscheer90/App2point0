/**
 * Checks for the app update notice rules:
 * - version and build compare handle normal and unusual strings;
 * - beta is the default: legacy requests get no version, no mandatory
 *   updates, and no public store links;
 * - TestFlight and Google Play testing clients get tester builds and invite
 *   links only, never a public store page;
 * - web beta clients get no phone-style notice;
 * - public store rules only start with APP_PUBLIC_STORE=true, and a minimum
 *   version or build above the latest offered version is ignored;
 * - package.json remains the one version source for the native projects.
 *
 * Run with `npm run test:services`.
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  ANDROID_STORE_URL,
  BETA_UPDATE_MESSAGE,
  IOS_STORE_URL,
  buildAppUpdateNotice,
  compareAppVersions,
  isAllowedTesterUrl,
  isVersionOlder,
  parseAppVersion,
  parseBuildNumber,
  updateDecision,
} from "../shared/appUpdate";
import { syncNativeVersions } from "./sync-app-version";
import {
  calculateNextIosBuildNumber,
  readAndroidVersionCode,
  readIosProjectBuildNumbers,
} from "./native-build-number";
import {
  readEmbeddedBuildTags,
  verifyEmbeddedBuildInDirectory,
} from "./verify-native-build";

const TESTFLIGHT_URL = "https://testflight.apple.com/join/AbCdEf12";
const PLAY_TESTING_URL = "https://play.google.com/apps/testing/com.mobilemaction.app";

assert.deepEqual(parseAppVersion("1.2.3"), [1, 2, 3]);
assert.deepEqual(parseAppVersion("v2.0"), [2, 0]);
assert.equal(parseAppVersion("dev"), null);
assert.equal(parseAppVersion("1.2.x"), null);

assert.equal(isVersionOlder("1.0.0", "1.0.1"), true);
assert.equal(isVersionOlder("1.0.0", "1.0.0"), false);
assert.equal(isVersionOlder("1.0.1", "1.0.0"), false);
assert.equal(isVersionOlder("1.9.0", "1.10.0"), true, "numeric parts compare as numbers");
assert.equal(isVersionOlder("2.0", "2.0.0"), false);
assert.equal(isVersionOlder("dev", "1.0.1"), false, "a dev build never asks to update");
assert.equal(isVersionOlder("1.0.0", "1.0.1-beta"), true, "a suffix does not hide a newer version");
assert.equal(compareAppVersions("2.0.2", "2.0.1"), 1);
assert.equal(compareAppVersions("2.0.2", "2.0.2"), 0);

assert.equal(parseBuildNumber("42"), 42);
assert.equal(parseBuildNumber(" 7 "), 7);
assert.equal(parseBuildNumber("0"), null);
assert.equal(parseBuildNumber("-3"), null);
assert.equal(parseBuildNumber("1.5"), null);
assert.equal(parseBuildNumber(""), null);
assert.equal(parseBuildNumber(undefined), null);

assert.equal(isAllowedTesterUrl(TESTFLIGHT_URL, "ios"), true);
assert.equal(isAllowedTesterUrl(PLAY_TESTING_URL, "android"), true);
assert.equal(isAllowedTesterUrl(IOS_STORE_URL, "ios"), false, "public store links are not tester links");
assert.equal(isAllowedTesterUrl(ANDROID_STORE_URL, "android"), false);
assert.equal(isAllowedTesterUrl(PLAY_TESTING_URL, "ios"), false);
assert.equal(isAllowedTesterUrl(TESTFLIGHT_URL, "android"), false);
assert.equal(isAllowedTesterUrl("http://testflight.apple.com/join/x", "ios"), false);
assert.equal(isAllowedTesterUrl("https://testflight.apple.com.evil.test/join/x", "ios"), false);
assert.equal(isAllowedTesterUrl("https://play.google.com/store/apps/details?id=x", "android"), false);
assert.equal(isAllowedTesterUrl(null, "ios"), false);

// Beta defaults: no install target, no mandatory update, no store links.
const defaults = buildAppUpdateNotice({}, "1.2.0", { testerRequest: true });
assert.equal(defaults.latestVersion, null, "the server version is not an install target");
assert.equal(defaults.serverVersion, "1.2.0");
assert.equal(defaults.testerVersion, null);
assert.equal(defaults.testerBuild, null);
assert.equal(defaults.latestBuild, null);
assert.equal(defaults.minVersion, null);
assert.equal(defaults.minBuild, null);
assert.equal(defaults.channel, "beta");
assert.equal(defaults.distribution, "beta");
assert.equal(defaults.platform, null);
assert.equal(defaults.mandatoryUpdatesEnabled, false);
assert.equal(defaults.message, BETA_UPDATE_MESSAGE);
assert.equal(defaults.iosUrl, null);
assert.equal(defaults.androidUrl, null);
assert.equal(defaults.testerUrl, null);

// Legacy builds do not get a version during beta, even when APP_LATEST_VERSION
// or APP_TESTER_VERSION is set. This stops old TestFlight pop-ups.
const legacy = buildAppUpdateNotice(
  {
    APP_LATEST_VERSION: " 1.3.0 ",
    APP_TESTER_VERSION: "1.3.0",
    APP_MIN_VERSION: "1.3.0",
    APP_TESTFLIGHT_URL: TESTFLIGHT_URL,
  },
  "1.2.0",
);
assert.equal(legacy.latestVersion, null, "legacy requests get no notice during beta");
assert.equal(legacy.minVersion, null);
assert.equal(legacy.iosUrl, null);
assert.equal(legacy.testerUrl, null, "legacy requests get no tester link");
assert.equal(legacy.distribution, "beta");

// The iOS beta client gets the tester version and build, a TestFlight invite
// only, and never APP_LATEST_VERSION or a public App Store link.
const betaTester = buildAppUpdateNotice(
  {
    APP_LATEST_VERSION: "9.9.9",
    APP_TESTER_VERSION: " 1.3.0 ",
    APP_TESTER_BUILD: "42",
    APP_MIN_VERSION: "1.3.0",
    APP_MIN_BUILD: "40",
    APP_TESTFLIGHT_URL: TESTFLIGHT_URL,
    APP_PLAY_TESTING_URL: PLAY_TESTING_URL,
    APP_UPDATE_MESSAGE: "A new beta is in TestFlight.",
  },
  "1.2.0",
  { testerRequest: true, platform: "ios" },
);
assert.equal(betaTester.latestVersion, "1.3.0");
assert.equal(betaTester.serverVersion, "1.2.0", "server and tester versions stay separate");
assert.equal(betaTester.testerVersion, "1.3.0");
assert.equal(betaTester.testerBuild, 42);
assert.equal(betaTester.latestBuild, 42);
assert.equal(betaTester.minVersion, null, "mandatory updates are disabled in beta");
assert.equal(betaTester.minBuild, null, "minimum build checks are disabled in beta");
assert.equal(betaTester.mandatoryUpdatesEnabled, false);
assert.equal(betaTester.channel, "beta");
assert.equal(betaTester.distribution, "testflight");
assert.equal(betaTester.platform, "ios");
assert.equal(betaTester.message, "A new beta is in TestFlight.");
assert.equal(betaTester.iosUrl, null, "no public App Store link during beta");
assert.equal(betaTester.androidUrl, null);
assert.equal(betaTester.testerUrl, TESTFLIGHT_URL);

// Android beta client gets only the Google Play testing invite.
const androidTester = buildAppUpdateNotice(
  {
    APP_TESTER_VERSION: "1.3.0",
    APP_TESTER_BUILD: "17",
    APP_TESTFLIGHT_URL: TESTFLIGHT_URL,
    APP_PLAY_TESTING_URL: PLAY_TESTING_URL,
  },
  "1.2.0",
  { testerRequest: true, platform: "android" },
);
assert.equal(androidTester.distribution, "play-testing");
assert.equal(androidTester.latestVersion, "1.3.0");
assert.equal(androidTester.latestBuild, 17);
assert.equal(androidTester.testerUrl, PLAY_TESTING_URL);
assert.equal(androidTester.iosUrl, null);
assert.equal(androidTester.androidUrl, null);

// An invalid tester invite is dropped, and none is ever sent to the wrong platform.
assert.equal(
  buildAppUpdateNotice(
    { APP_TESTER_VERSION: "1.3.0", APP_PLAY_TESTING_URL: TESTFLIGHT_URL },
    "1.2.0",
    { testerRequest: true, platform: "android" },
  ).testerUrl,
  null,
);
assert.equal(
  buildAppUpdateNotice(
    { APP_TESTER_VERSION: "1.3.0", APP_TESTFLIGHT_URL: IOS_STORE_URL },
    "1.2.0",
    { testerRequest: true, platform: "ios" },
  ).testerUrl,
  null,
  "a public store URL is rejected as a tester invite",
);

// Web beta updates itself on deploy and gets no phone-style notice.
const webBeta = buildAppUpdateNotice(
  { APP_TESTER_VERSION: "1.3.0", APP_TESTFLIGHT_URL: TESTFLIGHT_URL },
  "1.2.0",
  { testerRequest: true, platform: "web" },
);
assert.equal(webBeta.latestVersion, null);
assert.equal(webBeta.testerVersion, "1.3.0");
assert.equal(webBeta.testerUrl, null);
assert.equal(webBeta.distribution, "web");
assert.equal(updateDecision("1.2.0", webBeta), "none");

// Empty strings fall back safely.
assert.equal(
  buildAppUpdateNotice({ APP_TESTER_VERSION: "   " }, "1.2.0", {
    testerRequest: true,
    platform: "ios",
  }).latestVersion,
  null,
);
assert.equal(
  buildAppUpdateNotice({ APP_MIN_VERSION: "  " }, "1.2.0", { testerRequest: true }).minVersion,
  null,
);

// Public store mode is opt-in. APP_MIN_VERSION works only there and is ignored
// when it is above APP_LATEST_VERSION.
const publicNotice = buildAppUpdateNotice(
  {
    APP_PUBLIC_STORE: "true",
    APP_LATEST_VERSION: " 1.3.0 ",
    APP_LATEST_BUILD: "50",
    APP_MIN_VERSION: "1.2.0",
    APP_MIN_BUILD: "40",
    APP_UPDATE_MESSAGE: "Please update to get the new scores.",
  },
  "1.2.0",
  { platform: "ios" },
);
assert.equal(publicNotice.channel, "public");
assert.equal(publicNotice.distribution, "public");
assert.equal(publicNotice.platform, "ios");
assert.equal(publicNotice.latestVersion, "1.3.0");
assert.equal(publicNotice.latestBuild, 50);
assert.equal(publicNotice.testerVersion, "1.3.0");
assert.equal(publicNotice.testerBuild, 50);
assert.equal(publicNotice.minVersion, "1.2.0");
assert.equal(publicNotice.minBuild, null, "a minimum build applies only on the same version");
assert.equal(publicNotice.mandatoryUpdatesEnabled, true);
assert.equal(publicNotice.message, "Please update to get the new scores.");
assert.equal(publicNotice.iosUrl, IOS_STORE_URL);
assert.equal(publicNotice.androidUrl, null, "iOS gets only the App Store link");
assert.equal(publicNotice.testerUrl, null);

const androidPublic = buildAppUpdateNotice(
  { APP_PUBLIC_STORE: "true", APP_LATEST_VERSION: "1.3.0" },
  "1.2.0",
  { platform: "android" },
);
assert.equal(androidPublic.iosUrl, null);
assert.equal(androidPublic.androidUrl, ANDROID_STORE_URL);

const publicAnyPlatform = buildAppUpdateNotice(
  { APP_PUBLIC_STORE: "true", APP_LATEST_VERSION: "1.3.0" },
  "1.2.0",
);
assert.equal(publicAnyPlatform.iosUrl, IOS_STORE_URL);
assert.equal(publicAnyPlatform.androidUrl, ANDROID_STORE_URL);
assert.equal(publicAnyPlatform.distribution, "public");

const publicWeb = buildAppUpdateNotice(
  { APP_PUBLIC_STORE: "true", APP_LATEST_VERSION: "1.3.0" },
  "1.2.0",
  { platform: "web" },
);
assert.equal(publicWeb.iosUrl, null, "web gets no store links");
assert.equal(publicWeb.androidUrl, null);
assert.equal(publicWeb.distribution, "web");
assert.equal(updateDecision("1.2.0", publicWeb), "optional", "web never forces an update");

const badMin = buildAppUpdateNotice(
  {
    APP_PUBLIC_STORE: "true",
    APP_LATEST_VERSION: "1.3.0",
    APP_MIN_VERSION: "1.4.0",
  },
  "1.2.0",
);
assert.equal(badMin.latestVersion, "1.3.0");
assert.equal(badMin.minVersion, null, "a minimum above the latest version is ignored");
assert.equal(badMin.mandatoryUpdatesEnabled, false, "forced updates cannot run without a valid minimum");
assert.equal(updateDecision("1.2.0", badMin), "optional");

const badMinBuild = buildAppUpdateNotice(
  {
    APP_PUBLIC_STORE: "true",
    APP_LATEST_VERSION: "1.3.0",
    APP_LATEST_BUILD: "50",
    APP_MIN_VERSION: "1.3.0",
    APP_MIN_BUILD: "60",
  },
  "1.3.0",
);
assert.equal(badMinBuild.minBuild, null, "a minimum build above the latest build is ignored");

const sameVersionMin = buildAppUpdateNotice(
  {
    APP_PUBLIC_STORE: "true",
    APP_LATEST_VERSION: "1.3.0",
    APP_LATEST_BUILD: "50",
    APP_MIN_VERSION: "1.3.0",
    APP_MIN_BUILD: "40",
  },
  "1.3.0",
);
assert.equal(sameVersionMin.minBuild, 40, "a minimum build on the same version is kept");

assert.equal(
  buildAppUpdateNotice({ APP_PUBLIC_STORE: "true", APP_LATEST_VERSION: "   " }, "1.2.0").latestVersion,
  null,
  "public mode also needs an explicit store version",
);

assert.equal(updateDecision("1.2.0", { latestVersion: null, minVersion: null }), "none");
assert.equal(updateDecision("1.2.0", { latestVersion: "1.2.0", minVersion: null }), "none");
assert.equal(updateDecision("1.2.0", { latestVersion: "1.3.0", minVersion: null }), "optional");
assert.equal(
  updateDecision("1.2.0", { latestVersion: "1.3.0", minVersion: "1.3.0" }),
  "required",
);
assert.equal(
  updateDecision("1.1.0", { latestVersion: "1.3.0", minVersion: "1.2.0" }),
  "required",
  "a version below the valid minimum is required",
);
assert.equal(
  updateDecision("1.3.0", { latestVersion: "1.4.0", minVersion: "1.3.0" }),
  "optional",
  "a version at minVersion may still dismiss the prompt",
);
assert.equal(
  updateDecision("1.2.0", { latestVersion: "1.3.0", minVersion: "1.4.0" }),
  "optional",
  "an invalid minimum never forces an update",
);

// Build-number comparisons apply when the marketing version is equal.
assert.equal(
  updateDecision("1.3.0", { latestVersion: "1.3.0", minVersion: null, latestBuild: 50 }, 45),
  "optional",
);
assert.equal(
  updateDecision("1.3.0", { latestVersion: "1.3.0", minVersion: null, latestBuild: 50 }, 50),
  "none",
);
assert.equal(
  updateDecision("1.3.0", { latestVersion: "1.3.0", minVersion: null, latestBuild: 50 }, 55),
  "none",
);
assert.equal(
  updateDecision(
    "1.3.0",
    { latestVersion: "1.3.0", minVersion: "1.3.0", latestBuild: 50, minBuild: 40 },
    35,
  ),
  "required",
  "a build below the minimum build is required",
);
assert.equal(
  updateDecision(
    "1.3.0",
    { latestVersion: "1.3.0", minVersion: "1.3.0", latestBuild: 50, minBuild: 40 },
    40,
  ),
  "optional",
);
assert.equal(
  updateDecision(
    "1.2.0",
    { latestVersion: "1.3.0", minVersion: "1.3.0", latestBuild: 50, minBuild: 40 },
    10,
  ),
  "required",
  "build checks do not hide a required version update",
);

// iOS and Android testing notices are controlled separately. A platform
// variable applies only to its platform, so a TestFlight build can be offered
// before the Android build (or the other way round). The shared APP_TESTER_*
// variables still work when no platform variable is present.
const iosOnlyEnv = {
  APP_IOS_TESTER_VERSION: " 1.3.0 ",
  APP_IOS_TESTER_BUILD: "42",
  APP_TESTFLIGHT_URL: TESTFLIGHT_URL,
  APP_PLAY_TESTING_URL: PLAY_TESTING_URL,
  APP_MIN_VERSION: "1.3.0",
};
const iosOnlyNotice = buildAppUpdateNotice(iosOnlyEnv, "1.2.0", {
  testerRequest: true,
  platform: "ios",
});
assert.equal(iosOnlyNotice.latestVersion, "1.3.0");
assert.equal(iosOnlyNotice.testerVersion, "1.3.0");
assert.equal(iosOnlyNotice.testerBuild, 42);
assert.equal(iosOnlyNotice.latestBuild, 42);
assert.equal(iosOnlyNotice.distribution, "testflight");
assert.equal(iosOnlyNotice.testerUrl, TESTFLIGHT_URL);
assert.equal(iosOnlyNotice.minVersion, null, "forced updates stay off for platform beta notices");
assert.equal(iosOnlyNotice.mandatoryUpdatesEnabled, false);
const androidWithoutNotice = buildAppUpdateNotice(iosOnlyEnv, "1.2.0", {
  testerRequest: true,
  platform: "android",
});
assert.equal(androidWithoutNotice.latestVersion, null, "an iOS-only notice is not announced to Android");
assert.equal(androidWithoutNotice.testerVersion, null);
assert.equal(androidWithoutNotice.testerBuild, null);
assert.equal(androidWithoutNotice.latestBuild, null);
assert.equal(androidWithoutNotice.testerUrl, null);
assert.equal(androidWithoutNotice.distribution, "play-testing");
assert.equal(updateDecision("1.2.0", androidWithoutNotice), "none");

const androidOnlyEnv = {
  APP_ANDROID_TESTER_VERSION: "2.0.0",
  APP_ANDROID_TESTER_BUILD: "7",
  APP_TESTFLIGHT_URL: TESTFLIGHT_URL,
  APP_PLAY_TESTING_URL: PLAY_TESTING_URL,
};
const androidOnlyNotice = buildAppUpdateNotice(androidOnlyEnv, "1.2.0", {
  testerRequest: true,
  platform: "android",
});
assert.equal(androidOnlyNotice.latestVersion, "2.0.0");
assert.equal(androidOnlyNotice.testerBuild, 7);
assert.equal(androidOnlyNotice.distribution, "play-testing");
assert.equal(androidOnlyNotice.testerUrl, PLAY_TESTING_URL);
assert.equal(
  buildAppUpdateNotice(androidOnlyEnv, "1.2.0", { testerRequest: true, platform: "ios" }).latestVersion,
  null,
  "an Android-only notice is not announced to iOS",
);

// A platform variable set to an empty string turns that platform off even when
// the shared variable is set; the other platform can still use a build override.
const splitEnv = {
  APP_TESTER_VERSION: "1.3.0",
  APP_TESTER_BUILD: "9",
  APP_IOS_TESTER_VERSION: "",
  APP_ANDROID_TESTER_BUILD: "12",
  APP_TESTFLIGHT_URL: TESTFLIGHT_URL,
  APP_PLAY_TESTING_URL: PLAY_TESTING_URL,
};
const splitIos = buildAppUpdateNotice(splitEnv, "1.2.0", {
  testerRequest: true,
  platform: "ios",
});
assert.equal(splitIos.latestVersion, null, "an empty iOS variable disables the iOS notice");
assert.equal(splitIos.testerVersion, null);
assert.equal(splitIos.testerBuild, null);
assert.equal(splitIos.testerUrl, null);
const splitAndroid = buildAppUpdateNotice(splitEnv, "1.2.0", {
  testerRequest: true,
  platform: "android",
});
assert.equal(splitAndroid.latestVersion, "1.3.0");
assert.equal(splitAndroid.testerBuild, 12, "the Android build override applies only to Android");
assert.equal(splitAndroid.testerUrl, PLAY_TESTING_URL);
// Web falls back to the shared variable and still gets no phone-style notice.
const splitWeb = buildAppUpdateNotice(splitEnv, "1.2.0", {
  testerRequest: true,
  platform: "web",
});
assert.equal(splitWeb.latestVersion, null);
assert.equal(splitWeb.testerVersion, "1.3.0");
assert.equal(splitWeb.distribution, "web");

// The live server check must never send a beta client to a store or force an update.
const betaDecision = updateDecision("1.2.0", betaTester, 10);
assert.equal(betaDecision, "optional");
const betaCurrent = updateDecision("1.3.0", betaTester, 42);
assert.equal(betaCurrent, "none");
const betaOlderBuild = updateDecision("1.3.0", betaTester, 41);
assert.equal(betaOlderBuild, "optional", "an older beta build gets an optional notice, not a forced one");

// Native build numbers: the iOS build number is calculated before the web
// build, and the embedded frontend marker must match the app build number.
assert.equal(calculateNextIosBuildNumber("12", "5"), 13);
assert.equal(calculateNextIosBuildNumber(5, 10), 10, "the fallback wins when it is above the latest build");
assert.equal(calculateNextIosBuildNumber("", ""), 1);
assert.equal(calculateNextIosBuildNumber("0", "0"), 1);
assert.equal(calculateNextIosBuildNumber(undefined, "7"), 7);
assert.equal(calculateNextIosBuildNumber("41", "1"), 42);
assert.equal(calculateNextIosBuildNumber(10, 10), 11);
assert.equal(calculateNextIosBuildNumber("abc", "xyz"), 1);
assert.throws(() => calculateNextIosBuildNumber(Number.MAX_SAFE_INTEGER, 1), /positive whole number/);
assert.deepEqual(
  readIosProjectBuildNumbers(),
  [1, 1, 1, 1],
  "the App target and Live Activity widget target share one default build number",
);
assert.equal(readAndroidVersionCode(), 4, "the Android versionCode is bumped for 2.1.1");

assert.deepEqual(
  readEmbeddedBuildTags('var build = "mobile-maction-build:42";'),
  ["42"],
);
const buildMarkerRoot = mkdtempSync(path.join(tmpdir(), "maction-build-marker-"));
try {
  const assetsDir = path.join(buildMarkerRoot, "assets");
  mkdirSync(assetsDir, { recursive: true });
  const markerFile = path.join(assetsDir, "UpdateDialog-test.js");
  writeFileSync(markerFile, 'var tag = "mobile-maction-build:42";');
  const verified = verifyEmbeddedBuildInDirectory(buildMarkerRoot, "42");
  assert.equal(verified.matches, 1);
  assert.equal(verified.filesScanned, 1);
  assert.throws(
    () => verifyEmbeddedBuildInDirectory(buildMarkerRoot, 43),
    /does not match the expected build 43/,
    "a stale embedded build number fails the check",
  );
  writeFileSync(markerFile, 'var tag = "mobile-maction-build:";');
  assert.throws(
    () => verifyEmbeddedBuildInDirectory(buildMarkerRoot, 42),
    /has no build number/,
    "a missing VITE_APP_BUILD value fails the check",
  );
  writeFileSync(markerFile, 'var tag = "no marker";');
  assert.throws(
    () => verifyEmbeddedBuildInDirectory(buildMarkerRoot, 42),
    /No embedded app build marker/,
    "a bundle without the marker fails the check",
  );
  writeFileSync(markerFile, 'var tag = "mobile-maction-build:42";');
  writeFileSync(path.join(assetsDir, "UpdateDialog-other.js"), 'var tag = "mobile-maction-build:41";');
  assert.throws(
    () => verifyEmbeddedBuildInDirectory(buildMarkerRoot, 42),
    /does not match the expected build 42/,
    "conflicting embedded build numbers fail the check",
  );
} finally {
  rmSync(buildMarkerRoot, { recursive: true, force: true });
}

// package.json is the one version source: the native projects must match it,
// so the store version and the version the app reports are the same number.
const real = syncNativeVersions();
assert.deepEqual(real.errors, [], "the native version files are present");
assert.deepEqual(real.outdated, [], "the native version files match package.json");

const tempRoot = mkdtempSync(path.join(tmpdir(), "maction-version-"));
try {
  mkdirSync(path.join(tempRoot, "ios/App/App.xcodeproj"), { recursive: true });
  mkdirSync(path.join(tempRoot, "ios/App/LiveActivityWidget"), { recursive: true });
  mkdirSync(path.join(tempRoot, "android/app"), { recursive: true });
  const pbxPath = path.join(tempRoot, "ios/App/App.xcodeproj/project.pbxproj");
  const widgetPlistPath = path.join(tempRoot, "ios/App/LiveActivityWidget/Info.plist");
  const gradlePath = path.join(tempRoot, "android/app/build.gradle");
  const putFixture = (version: string, nativeVersion = "1.0.0", places = 2) => {
    writeFileSync(path.join(tempRoot, "package.json"), JSON.stringify({ version }));
    writeFileSync(
      pbxPath,
      Array.from({ length: places }, () => `MARKETING_VERSION = ${nativeVersion};`).join("\n") + "\n",
    );
    writeFileSync(
      widgetPlistPath,
      `<key>CFBundleShortVersionString</key>\n\t<string>${nativeVersion}</string>\n`,
    );
    writeFileSync(gradlePath, `versionName "${nativeVersion}"\nversionCode 1\n`);
  };

  putFixture("2.0.0");
  const dryRun = syncNativeVersions({ root: tempRoot, write: false });
  assert.equal(dryRun.version, "2.0.0");
  assert.deepEqual(dryRun.errors, []);
  assert.deepEqual(dryRun.outdated, [
    "ios/App/App.xcodeproj/project.pbxproj",
    "android/app/build.gradle",
    "ios/App/LiveActivityWidget/Info.plist",
  ]);
  assert.match(readFileSync(pbxPath, "utf8"), /MARKETING_VERSION = 1\.0\.0;/, "a check does not write");

  const synced = syncNativeVersions({ root: tempRoot, write: true });
  assert.deepEqual(synced.errors, []);
  const pbx = readFileSync(pbxPath, "utf8");
  assert.equal((pbx.match(/MARKETING_VERSION = 2\.0\.0;/g) ?? []).length, 2);
  assert.doesNotMatch(pbx, /1\.0\.0/);
  assert.match(readFileSync(gradlePath, "utf8"), /versionName "2\.0\.0"/);
  assert.match(
    readFileSync(widgetPlistPath, "utf8"),
    /<key>CFBundleShortVersionString<\/key>\s*<string>2\.0\.0<\/string>/,
    "the widget plist version follows package.json too",
  );
  assert.deepEqual(syncNativeVersions({ root: tempRoot }).outdated, []);

  putFixture("2.0.1", "1.0.0", 1);
  assert.equal(
    syncNativeVersions({ root: tempRoot }).errors.length,
    1,
    "a missing version place is an error",
  );

  writeFileSync(path.join(tempRoot, "package.json"), JSON.stringify({ version: "dev" }));
  assert.throws(() => syncNativeVersions({ root: tempRoot }), /not a version/);
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}

console.log("All app update checks passed.");
