/**
 * Checks for the app update pop-up rules:
 * - version compare handles normal and unusual version strings;
 * - the server notice reads the environment variables and falls back safely;
 * - a newer version gives an optional prompt, and minVersion makes it required.
 *
 * Run with `npm run test:services`.
 */
import assert from "node:assert/strict";
import {
  ANDROID_STORE_URL,
  DEFAULT_UPDATE_MESSAGE,
  IOS_STORE_URL,
  buildAppUpdateNotice,
  isVersionOlder,
  parseAppVersion,
  updateDecision,
} from "../shared/appUpdate";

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

const defaults = buildAppUpdateNotice({}, "1.2.0");
assert.equal(defaults.latestVersion, "1.2.0");
assert.equal(defaults.minVersion, null);
assert.equal(defaults.message, DEFAULT_UPDATE_MESSAGE);
assert.equal(defaults.iosUrl, IOS_STORE_URL);
assert.equal(defaults.androidUrl, ANDROID_STORE_URL);

const configured = buildAppUpdateNotice(
  {
    APP_LATEST_VERSION: " 1.3.0 ",
    APP_MIN_VERSION: "1.2.0",
    APP_UPDATE_MESSAGE: "Please update to get the new scores.",
  },
  "1.2.0",
);
assert.equal(configured.latestVersion, "1.3.0");
assert.equal(configured.minVersion, "1.2.0");
assert.equal(configured.message, "Please update to get the new scores.");
assert.equal(buildAppUpdateNotice({ APP_LATEST_VERSION: "   " }, "1.2.0").latestVersion, "1.2.0");
assert.equal(buildAppUpdateNotice({ APP_MIN_VERSION: "  " }, "1.2.0").minVersion, null);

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

console.log("All app update checks passed.");
