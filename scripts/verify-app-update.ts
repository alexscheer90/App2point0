/**
 * Checks for the app update notice rules:
 * - version compare handles normal and unusual version strings;
 * - beta is the default: legacy requests get no version, no mandatory
 *   updates, and no public store links;
 * - APP_TESTER_VERSION is separate from the deployed server version;
 * - public store rules only start with APP_PUBLIC_STORE=true;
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
  isVersionOlder,
  parseAppVersion,
  updateDecision,
} from "../shared/appUpdate";
import { syncNativeVersions } from "./sync-app-version";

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

// Beta defaults: no install target, no mandatory update, no store links.
const defaults = buildAppUpdateNotice({}, "1.2.0", { testerRequest: true });
assert.equal(defaults.latestVersion, null, "the server version is not an install target");
assert.equal(defaults.serverVersion, "1.2.0");
assert.equal(defaults.testerVersion, null);
assert.equal(defaults.minVersion, null);
assert.equal(defaults.channel, "beta");
assert.equal(defaults.mandatoryUpdatesEnabled, false);
assert.equal(defaults.message, BETA_UPDATE_MESSAGE);
assert.equal(defaults.iosUrl, null);
assert.equal(defaults.androidUrl, null);

// Legacy builds do not get a version during beta, even when APP_LATEST_VERSION
// or APP_TESTER_VERSION is set. This stops old TestFlight pop-ups.
const legacy = buildAppUpdateNotice(
  { APP_LATEST_VERSION: " 1.3.0 ", APP_TESTER_VERSION: "1.3.0", APP_MIN_VERSION: "1.3.0" },
  "1.2.0",
);
assert.equal(legacy.latestVersion, null, "legacy requests get no notice during beta");
assert.equal(legacy.minVersion, null);
assert.equal(legacy.iosUrl, null);

// The beta client gets only the explicit tester version, never APP_LATEST_VERSION.
const betaTester = buildAppUpdateNotice(
  {
    APP_LATEST_VERSION: "9.9.9",
    APP_TESTER_VERSION: " 1.3.0 ",
    APP_MIN_VERSION: "1.3.0",
    APP_UPDATE_MESSAGE: "A new beta is in TestFlight.",
  },
  "1.2.0",
  { testerRequest: true },
);
assert.equal(betaTester.latestVersion, "1.3.0");
assert.equal(betaTester.serverVersion, "1.2.0", "server and tester versions stay separate");
assert.equal(betaTester.testerVersion, "1.3.0");
assert.equal(betaTester.minVersion, null, "mandatory updates are disabled in beta");
assert.equal(betaTester.mandatoryUpdatesEnabled, false);
assert.equal(betaTester.message, "A new beta is in TestFlight.");
assert.equal(betaTester.iosUrl, null);
assert.equal(betaTester.androidUrl, null);

// Empty strings fall back safely.
assert.equal(
  buildAppUpdateNotice({ APP_TESTER_VERSION: "   " }, "1.2.0", { testerRequest: true }).latestVersion,
  null,
);
assert.equal(
  buildAppUpdateNotice({ APP_MIN_VERSION: "  " }, "1.2.0", { testerRequest: true }).minVersion,
  null,
);

// Public store mode is opt-in. APP_MIN_VERSION works only there.
const publicNotice = buildAppUpdateNotice(
  {
    APP_PUBLIC_STORE: "true",
    APP_LATEST_VERSION: " 1.3.0 ",
    APP_MIN_VERSION: "1.2.0",
    APP_UPDATE_MESSAGE: "Please update to get the new scores.",
  },
  "1.2.0",
);
assert.equal(publicNotice.channel, "public");
assert.equal(publicNotice.latestVersion, "1.3.0");
assert.equal(publicNotice.minVersion, "1.2.0");
assert.equal(publicNotice.mandatoryUpdatesEnabled, true);
assert.equal(publicNotice.message, "Please update to get the new scores.");
assert.equal(publicNotice.iosUrl, IOS_STORE_URL);
assert.equal(publicNotice.androidUrl, ANDROID_STORE_URL);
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
  updateDecision("1.3.0", { latestVersion: "1.4.0", minVersion: "1.3.0" }),
  "optional",
  "a version at minVersion may still dismiss the prompt",
);

// The live server check must never send a beta client to a store.
const betaDecision = updateDecision("1.2.0", betaTester);
assert.equal(betaDecision, "optional");

// package.json is the one version source: the native projects must match it,
// so the store version and the version the app reports are the same number.
const real = syncNativeVersions();
assert.deepEqual(real.errors, [], "the native version files are present");
assert.deepEqual(real.outdated, [], "the native version files match package.json");

const tempRoot = mkdtempSync(path.join(tmpdir(), "maction-version-"));
try {
  mkdirSync(path.join(tempRoot, "ios/App/App.xcodeproj"), { recursive: true });
  mkdirSync(path.join(tempRoot, "android/app"), { recursive: true });
  const pbxPath = path.join(tempRoot, "ios/App/App.xcodeproj/project.pbxproj");
  const gradlePath = path.join(tempRoot, "android/app/build.gradle");
  const putFixture = (version: string, nativeVersion = "1.0.0", places = 2) => {
    writeFileSync(path.join(tempRoot, "package.json"), JSON.stringify({ version }));
    writeFileSync(
      pbxPath,
      Array.from({ length: places }, () => `MARKETING_VERSION = ${nativeVersion};`).join("\n") + "\n",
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
  ]);
  assert.match(readFileSync(pbxPath, "utf8"), /MARKETING_VERSION = 1\.0\.0;/, "a check does not write");

  const synced = syncNativeVersions({ root: tempRoot, write: true });
  assert.deepEqual(synced.errors, []);
  const pbx = readFileSync(pbxPath, "utf8");
  assert.equal((pbx.match(/MARKETING_VERSION = 2\.0\.0;/g) ?? []).length, 2);
  assert.doesNotMatch(pbx, /1\.0\.0/);
  assert.match(readFileSync(gradlePath, "utf8"), /versionName "2\.0\.0"/);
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
