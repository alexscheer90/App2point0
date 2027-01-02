/**
 * Native readiness regression checks for the iOS and Android shells.
 *
 * These checks cover source and configuration that can be verified without
 * Xcode, Android SDK tools or physical devices. Simulator and device tests are
 * tracked separately in docs/native-readiness-2027-01-02.md.
 */
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  ANDROID_MAX_VERSION_CODE,
  calculateNextAndroidVersionCode,
  readAndroidVersionCode,
  writeAndroidVersionCode,
} from "./native-build-number";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string): string => readFileSync(path.join(root, relative), "utf8");
let checks = 0;
const check = (condition: unknown, message: string): void => {
  assert.ok(condition, message);
  checks += 1;
};
const includes = (label: string, source: string, needles: string[]): void => {
  for (const needle of needles) check(source.includes(needle), `${label} should include: ${needle}`);
};
const excludes = (label: string, source: string, needles: string[]): void => {
  for (const needle of needles) check(!source.includes(needle), `${label} should not include: ${needle}`);
};

const pkg = JSON.parse(read("package.json")) as {
  version: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
};

// Shared in-app publisher browser plugin is declared and synced into both shells.
check(Boolean(pkg.dependencies?.["@capacitor/browser"]), "package.json should depend on @capacitor/browser");
includes("iOS SPM package", read("ios/App/CapApp-SPM/Package.swift"), [
  "CapacitorBrowser",
  "@capacitor/browser",
]);
includes("Android plugin settings", read("android/capacitor.settings.gradle"), [
  "include ':capacitor-browser'",
  "node_modules/@capacitor/browser/android",
]);
includes("Android plugin build", read("android/app/capacitor.build.gradle"), [
  "implementation project(':capacitor-browser')",
]);

// ---------------------------------------------------------------------------
// iOS shell and Live Activity extension
// ---------------------------------------------------------------------------
const iosInfo = read("ios/App/App/Info.plist");
includes("iOS Info.plist", iosInfo, [
  "<key>NSSupportsLiveActivities</key>\n\t<true/>",
  "<key>NSSupportsLiveActivitiesFrequentUpdates</key>\n\t<true/>",
  "<string>audio</string>",
  "<string>remote-notification</string>",
  "<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>",
  "<key>CFBundleURLName</key>",
  "<string>mobilemaction</string>",
  "<key>UIApplicationSceneManifest</key>",
  "<string>UIInterfaceOrientationPortrait</string>",
  "<string>UIInterfaceOrientationLandscapeLeft</string>",
  "<string>UIInterfaceOrientationLandscapeRight</string>",
]);
excludes("iOS Info.plist", iosInfo, ["NSMicrophoneUsageDescription"]);

includes("iOS entitlements", read("ios/App/App/App.entitlements"), [
  "<key>aps-environment</key>\n\t<string>development</string>",
]);
includes("iOS release entitlements", read("ios/App/App/App.entitlements.release"), [
  "<key>aps-environment</key>\n\t<string>production</string>",
]);

const appDelegate = read("ios/App/App/AppDelegate.swift");
includes("iOS AppDelegate", appDelegate, [
  "capacitorDidRegisterForRemoteNotifications",
  "capacitorDidFailToRegisterForRemoteNotifications",
  "supportedInterfaceOrientationsFor",
]);
const livePlugin = read("ios/App/App/LiveActivityPlugin.swift");
includes("iOS Live Activity plugin", livePlugin, [
  "CAPPluginMethod(name: \"start\"",
  "CAPPluginMethod(name: \"end\"",
  "CAPPluginMethod(name: \"consumePendingLink\"",
  "pushType: .token",
  "handleOpenURL",
  "static let linkScheme = \"mobilemaction\"",
  "\"games\"",
]);
const widget = read("ios/App/LiveActivityWidget/LiveActivityWidget.swift");
includes("iOS Live Activity widget", widget, [
  "ActivityConfiguration(for: LiveActivityAttributes.self)",
  "DynamicIsland",
  "mobilemaction://games/",
  "widgetURL(gameDeepLinkURL(for: context.state))",
  "Score feed interrupted",
]);
const widgetInfo = read("ios/App/LiveActivityWidget/Info.plist");
includes("iOS widget Info.plist", widgetInfo, [
  "<key>NSExtensionPointIdentifier</key>\n\t\t<string>com.apple.widgetkit-extension</string>",
]);

const pbx = read("ios/App/App.xcodeproj/project.pbxproj");
includes("iOS project", pbx, [
  "PRODUCT_BUNDLE_IDENTIFIER = \"CSC-POD.MAC-APP-Like-ESPN\";",
  "PRODUCT_BUNDLE_IDENTIFIER = \"CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget\";",
  "CODE_SIGN_ENTITLEMENTS = App/App.entitlements.release;",
  "LiveActivityWidgetExtension.appex in Embed Foundation Extensions",
  "dstSubfolderSpec = 13;",
  "PrivacyInfo.xcprivacy in Resources",
  "IPHONEOS_DEPLOYMENT_TARGET = 16.2;",
]);
check(
  (pbx.match(/PrivacyInfo\.xcprivacy in Resources/g) ?? []).length >= 4,
  "both app and widget privacy manifests should be in Resources build phases",
);
for (const manifest of ["ios/App/App/PrivacyInfo.xcprivacy", "ios/App/LiveActivityWidget/PrivacyInfo.xcprivacy"]) {
  const source = read(manifest);
  includes(`${manifest} tracking and accessed APIs`, source, [
    "<key>NSPrivacyTracking</key>\n\t<false/>",
    "<key>NSPrivacyTrackingDomains</key>\n\t<array/>",
    "<key>NSPrivacyAccessedAPITypes</key>\n\t<array/>",
  ]);
}
includes("iOS app privacy manifest collected data", read("ios/App/App/PrivacyInfo.xcprivacy"), [
  "NSPrivacyCollectedDataTypeDeviceID",
  "NSPrivacyCollectedDataTypeOtherUserContent",
  "NSPrivacyCollectedDataTypeProductInteraction",
  "NSPrivacyCollectedDataTypeCrashData",
  "NSPrivacyCollectedDataTypePurposeAppFunctionality",
  "NSPrivacyCollectedDataTypePurposeAnalytics",
]);
check(
  read("ios/App/LiveActivityWidget/PrivacyInfo.xcprivacy").includes(
    "<key>NSPrivacyCollectedDataTypes</key>\n\t<array/>",
  ),
  "widget privacy manifest should not declare collected data (the widget does not collect data)",
);

// The audio plugin must use playback-only sessions unless the earpiece is
// selected. Apple terminates apps that activate .playAndRecord without a
// microphone usage description.
const audioPluginPath = path.join(
  root,
  "node_modules/@smartcompanion/native-audio-player/ios/Sources/NativeAudioPlayerPlugin/NativeAudioPlayer.swift",
);
const audioPlugin = readFileSync(audioPluginPath, "utf8");
includes("patched native audio plugin", audioPlugin, [
  "Playback-only sessions do not ask for microphone access",
  "if earpiece {",
  "try audioSession.setCategory(.playback, mode: .default, options: [.allowAirPlay])",
  "try audioSession.setCategory(.playAndRecord, mode: .default, options: [.allowAirPlay, .allowBluetoothA2DP])",
]);

// ---------------------------------------------------------------------------
// Android shell and Google Play release configuration
// ---------------------------------------------------------------------------
const gradle = read("android/app/build.gradle");
includes("Android build.gradle", gradle, [
  "namespace = \"com.mobilemaction.app\"",
  "applicationId \"com.mobilemaction.app\"",
  `versionName \"${pkg.version}\"`,
  "System.getenv('CM_KEYSTORE_PATH')",
  "System.getenv('CM_KEYSTORE_PASSWORD')",
  "System.getenv('CM_KEY_ALIAS')",
  "System.getenv('CM_KEY_PASSWORD')",
  "System.getenv('ANDROID_KEYSTORE_PATH')",
  "signingConfigs {",
  "signingConfig signingConfigs.release",
  "minifyEnabled true",
  "proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'",
  "com.google.firebase:firebase-messaging:$firebaseMessagingVersion",
  "com.google.gms.google-services",
  "testImplementation \"junit:junit:$junitVersion\"",
  "android/app/google-services.json is missing",
]);
excludes("Android build.gradle", gradle, ["storePassword \"", "keyPassword \""]);
const androidCode = readAndroidVersionCode(root);
check(androidCode >= 5, `Android versionCode should be at least 5, got ${androidCode}`);

const variables = read("android/variables.gradle");
const compileSdk = Number(variables.match(/compileSdkVersion\s*=\s*(\d+)/)?.[1] ?? 0);
const targetSdk = Number(variables.match(/targetSdkVersion\s*=\s*(\d+)/)?.[1] ?? 0);
const minSdk = Number(variables.match(/minSdkVersion\s*=\s*(\d+)/)?.[1] ?? 0);
check(compileSdk >= 36, `compileSdkVersion must be at least 36, got ${compileSdk}`);
check(targetSdk >= 36, `targetSdkVersion must meet Google Play's API 36 floor, got ${targetSdk}`);
check(minSdk >= 26, `minSdkVersion should remain at least 26, got ${minSdk}`);

const androidManifest = read("android/app/src/main/AndroidManifest.xml");
includes("Android manifest", androidManifest, [
  "android:allowBackup=\"false\"",
  "android:dataExtractionRules=\"@xml/data_extraction_rules\"",
  "android:enableOnBackInvokedCallback=\"true\"",
  "android:launchMode=\"singleTask\"",
  "android:exported=\"true\"",
  "android:name=\".LiveScoreMessagingService\"",
  "android:exported=\"false\"",
  "com.google.firebase.MESSAGING_EVENT",
  "com.capacitorjs.plugins.pushnotifications.MessagingService",
  "tools:node=\"remove\"",
  "android.permission.INTERNET",
  "android.permission.POST_NOTIFICATIONS",
  "android.permission.POST_PROMOTED_NOTIFICATIONS",
]);
const permissionMatches = [...androidManifest.matchAll(/<uses-permission\s+android:name="([^"]+)"/g)].map(
  (match) => match[1],
);
assert.deepEqual(
  [...permissionMatches].sort(),
  [
    "android.permission.INTERNET",
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.POST_PROMOTED_NOTIFICATIONS",
  ],
  "Android source manifest should declare only the three expected permissions",
);
checks += 1;

const mainActivity = read("android/app/src/main/java/com/mobilemaction/app/MainActivity.java");
includes("Android MainActivity", mainActivity, [
  "registerPlugin(SecurityChecksPlugin.class)",
  "registerPlugin(LiveActivityPlugin.class)",
  "EdgeToEdge.enable(this)",
  "OnBackPressedCallback",
  "getOnBackPressedDispatcher().onBackPressed()",
  "webView.canGoBack()",
  "captureLiveLink",
]);
const androidPlugin = read("android/app/src/main/java/com/mobilemaction/app/LiveActivityPlugin.java");
includes("Android Live Activity plugin", androidPlugin, [
  "public void isSupported",
  "Build.VERSION.SDK_INT >= 36",
  "public void start",
  "public void update",
  "public void end",
  "public void endAll",
]);
const notificationService = read(
  "android/app/src/main/java/com/mobilemaction/app/LiveActivityNotificationService.java",
);
includes("Android live-score notifications", notificationService, [
  "android.requestPromotedOngoing",
  "R.drawable.ic_stat_maction",
  ".setOngoing(!endingFinal)",
  ".setContentIntent(contentIntent)",
]);
check(
  read("android/app/src/main/res/drawable/ic_stat_maction.xml").includes("<vector"),
  "Android live-score notification icon should be a vector drawable",
);
check(
  read("android/app/src/test/java/com/mobilemaction/app/LiveActivityNotificationServiceTest.java").includes(
    "acceptsAppDeepLinksOnly",
  ),
  "Android deep-link regression test should exist",
);

// Build-number helpers: version codes must always rise and the Gradle writer
// must update exactly one versionCode.
assert.equal(calculateNextAndroidVersionCode(12, 5, 7), 13);
assert.equal(calculateNextAndroidVersionCode("", 5, 9), 10);
assert.equal(calculateNextAndroidVersionCode(0, 5, 1), 6);
assert.throws(() => calculateNextAndroidVersionCode(ANDROID_MAX_VERSION_CODE, 5, 1));
checks += 4;
const tempRoot = mkdtempSync(path.join(os.tmpdir(), "maction-android-version-"));
try {
  mkdirSync(path.join(tempRoot, "android/app"), { recursive: true });
  writeFileSync(
    path.join(tempRoot, "android/app/build.gradle"),
    "android { defaultConfig { versionCode 5\nversionName \"2.2.0\" } }",
  );
  assert.equal(writeAndroidVersionCode(41, tempRoot), 41);
  const updated = readFileSync(path.join(tempRoot, "android/app/build.gradle"), "utf8");
  assert.ok(updated.includes("versionCode 41"));
  assert.ok(!updated.includes("versionCode 5"));
  assertsNoSecondMatch(updated);
  checks += 3;
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}
function assertsNoSecondMatch(content: string): void {
  assert.equal((content.match(/\bversionCode\s+\d+\b/g) ?? []).length, 1);
}

// ---------------------------------------------------------------------------
// CI/CD workflows and secret handling
// ---------------------------------------------------------------------------
const codemagic = read("codemagic.yaml");
includes("Codemagic iOS TestFlight workflow", codemagic, [
  "ios-testflight:",
  "bundle_identifier: \"CSC-POD.MAC-APP-Like-ESPN\"",
  "APP_STORE_APPLE_ID: \"6463467308\"",
  "submit_to_testflight: true",
  "expire_build_submitted_for_review: false",
  "submit_to_app_store: false",
  "PlugIns/LiveActivityWidgetExtension.appex",
  "test \"$APS_ENVIRONMENT\" = \"production\"",
  "test -f \"$APP_PATH/PrivacyInfo.xcprivacy\"",
  "test -f \"$WIDGET_PATH/PrivacyInfo.xcprivacy\"",
  "npx tsx scripts/verify-native-readiness.ts",
]);
includes("Codemagic Android Play workflow", codemagic, [
  "android-play-beta:",
  "android_signing:",
  "- mobile-maction-upload",
  "GOOGLE_SERVICES_JSON_BASE64",
  "npx tsx scripts/native-build-number.ts android-set --code \"$NEXT_VERSION_CODE\"",
  "./gradlew testDebugUnitTest bundleRelease --no-daemon --stacktrace",
  "jarsigner -verify -verbose -certs \"$AAB\"",
  "verify-native-build.ts --web-dir \"$EXTRACT_DIR/base/assets/public\" --expect \"$NEXT_VERSION_CODE\"",
  "android/app/build/outputs/bundle/release/*.aab",
  "16 KB page support",
]);
const androidWorkflow = codemagic.slice(codemagic.indexOf("  android-play-beta:"));
excludes("Codemagic Android Play workflow", androidWorkflow, [
  "track: production",
  "publishing:",
  "GOOGLE_SERVICES_JSON=",
  "CM_KEYSTORE_PASSWORD=",
]);
excludes("Codemagic file", codemagic, [
  "BEGIN PRIVATE KEY",
  "BEGIN RSA PRIVATE KEY",
  "ghp_",
  "AIza",
]);
const nativeWorkflow = read(".github/workflows/native-builds.yml");
includes("GitHub native build workflow", nativeWorkflow, [
  "mobile-maction-api.onrender.com",
  "./gradlew testDebugUnitTest assembleDebug --no-daemon --stacktrace",
  "test -f \"$app/PrivacyInfo.xcprivacy\"",
  "test -f \"$widget/PrivacyInfo.xcprivacy\"",
  "android.permission.POST_PROMOTED_NOTIFICATIONS",
  "Merged manifest keeps allowBackup=false",
]);
const gitignore = read(".gitignore");
includes(".gitignore", gitignore, [
  "android/app/google-services.json",
  "android/key.properties",
  "*.jks",
  "*.keystore",
  "*.p8",
  "*.p12",
  "*.mobileprovision",
]);
const scripts = pkg.scripts ?? {};
check(
  scripts.postinstall === "node scripts/patch-native-deps.mjs",
  "npm postinstall should apply the native audio patch",
);
check(
  String(scripts["test:services"] ?? "").includes("verify-native-readiness.ts"),
  "test:services should run verify-native-readiness.ts",
);
check(
  String(scripts["test:services"] ?? "").includes("verify-publisher-browser.ts"),
  "test:services should run verify-publisher-browser.ts",
);
check(
  String(scripts["test:services"] ?? "").includes("verify-rivalries.ts"),
  "test:services should run verify-rivalries.ts",
);

console.log(`Native readiness checks passed (${checks} assertions).`);
