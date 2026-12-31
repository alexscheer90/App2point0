# Release process

Status: the production web app and API are live on Render at
`https://mobile-maction-api.onrender.com` and serve version `2.1.1`
(`/api/health` reports `storage.durable: true`). Code commit `b6e04b3` passed
GitHub Actions CI (run 52887476553) and Native app builds (run 52887476499:
Android debug APK and unsigned iOS Simulator app with the embedded Live
Activity widget and bundled team logos). The iOS app reuses the existing App Store Connect
application **Mobile #MACtion** (bundle ID `CSC-POD.MAC-APP-Like-ESPN`, Apple ID
`6463467308`, SKU `111946`). Codemagic is configured for signed TestFlight
builds; the owner starts the `ios-testflight` workflow from branch `main` after
adding the App Store Connect integration, the Apple Distribution certificate,
App Store provisioning profiles for both bundle IDs and `VITE_API_BASE_URL` in
the `production` group. Google Play signing still needs an upload keystore and
Play Console account (owner actions).

**2.1.1 patch release candidate:** fixes iOS Live Activities and Dynamic
Island by registering `LiveActivityPlugin()` beside `SecurityChecksPlugin()`,
bundling local team logos in the widget extension, and strengthening Live
Activity push token sync on start, rotation and launch. Automated checks,
GitHub CI, Android compilation and unsigned iOS Simulator compilation
(including the embedded 2.1.1 widget) pass on code commit `b6e04b3`. The
signed Codemagic IPA and TestFlight upload, real APNs Live Activity delivery,
and physical-device checks are **NOT VERIFIED** (see
`docs/v2.1.1-verification-report.md`). Production `/api/push/config` now
reports `ios: true` (APNs configured) and `android: false` (FCM not
configured). The workflow uploads with no `beta_groups` and does not mark the
build TestFlight Internal Only: it is for internal testing first but stays
eligible for external `MAC Chat` later. The existing `MAC Chat` group and
invitation link stay untouched. Setup and internal TestFlight steps are in
`docs/push-notifications-live-activities-setup.md`. **Observed owner action:**
the production Web Push public key changed again after the 2.1.1 Render deploy
(`BHTk…` to `BJG3…`), so verify the Render persistent disk and `DATA_DB_PATH`
before Live Activity testing; Live Activity rows and tokens would be lost on
each deploy until this is fixed.

## Version numbering

Current release candidate:

| Place | Version | Build number |
| --- | --- | --- |
| `package.json` `version` (single source: web `__APP_VERSION__`, server, iOS and Android) | `2.1.1` | n/a |
| Android: `android/app/build.gradle` | `versionName "2.1.1"` (written by `npm run sync:version`) | `versionCode 4` |
| Android application ID | `com.mobilemaction.app` | n/a |
| iOS: `ios/App/App.xcodeproj/project.pbxproj` | `MARKETING_VERSION = 2.1.1` (written by `npm run sync:version`) | `CURRENT_PROJECT_VERSION = 1` in the project; Codemagic sets the next TestFlight build number for each upload |
| iOS Live Activity widget | `ios/App/LiveActivityWidget/Info.plist` `CFBundleShortVersionString = 2.1.1` (written by `npm run sync:version`) | widget target `CURRENT_PROJECT_VERSION = 1`; inherits the build number passed by Codemagic |
| iOS bundle ID / App Store Connect | `CSC-POD.MAC-APP-Like-ESPN` (Apple ID `6463467308`, SKU `111946`) | n/a |
| Live Activity widget bundle ID | `CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget` | n/a |

The production service already serves 2.1.1. The version table above applies
to the 2.1.1 release candidate pending signed TestFlight and physical-device
verification.

Rules:

- Marketing versions use Semantic Versioning: `MAJOR.MINOR.PATCH`. Use patch
  for fixes, minor for compatible features, major for breaking changes.
- Change the marketing version in `package.json` `version` only. Run
  `npm run sync:version` (or `npm run build:web`, which runs it) to write the
  same version into the iOS `MARKETING_VERSION` and Android `versionName`. Do
  not edit those native values by hand. `npm run check:version` and
  `npm run test:services` fail when they differ.
- Increase Android `versionCode` by at least one for **every** upload to Play,
  even for the same marketing version. Store uploads reject a reused build
  number. Codemagic increments the iOS build number automatically from the
  latest TestFlight build before each upload.
- Add an entry to `CHANGELOG.md` when the version changes. During beta,
  TestFlight sends its own update notice; the server does not start a public
  App Store redirect and mandatory updates are disabled (see
  `docs/app-updates.md`). Leave `APP_PUBLIC_STORE`, `APP_TESTER_VERSION`,
  `APP_LATEST_VERSION` and `APP_MIN_VERSION` unset during beta.
- 2.1.0 is the feature release for personalized notifications and Live
  Activities. 2.1.1 is a patch release with iOS Live Activity fixes only.
  After 2.1.1, patch releases should stay fixes, deployment, compliance or
  validation only.

## Release verification at 2.1.1 (code commit `b6e04b3`)

- Local checks passed: `npm run check:version`, `npm run verify:deps` (0
  critical, 5 accepted high `domutils`/`cheerio`, 0 moderate/low production),
  `npm run verify:data`, `npm run check`, `npm run test:services` and
  `npm run build`. Local production-server API smoke passed 67 checks with 0
  failed and 0 skipped.
- GitHub Actions CI run
  [52887476553](https://github.com/alexscheer90/App2point0/actions/runs/52887476553)
  passed on `b6e04b3`.
- GitHub Actions Native app builds run
  [52887476499](https://github.com/alexscheer90/App2point0/actions/runs/52887476499)
  passed both jobs on `b6e04b3`. Downloaded artifacts: Android debug APK
  23,855,094 bytes; unsigned iOS Simulator `App.app` version `2.1.1` build `1`, widget extension `CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget` version
  `2.1.1` build `1` with `com.apple.widgetkit-extension` and a 3,546,968-byte
  `Assets.car` containing the bundled team logos.
- Production deploy health: `/api/health` returned `version: 2.1.1`,
  `storage.durable: true`; `/api/push/config` returned `web: true`,
  `ios: true`, `android: false`; production read-only smoke passed 47 checks,
  0 failed, 7 admin/write checks skipped.
- **NOT VERIFIED:** signed Codemagic IPA, TestFlight processing/installation,
  real APNs Live Activity token registration and updates, physical-device Lock
  Screen/Dynamic Island behavior, automatic end on hardware. **Owner action:**
  Render persistent storage is still recreating SQLite on deploy (Web Push
  public key changed again). See `docs/v2.1.1-verification-report.md`.

## Release verification at commit `c10b4e2`

The shipped `2.0.2` release commit is
`c10b4e234198bbf47525ccfdcedd808da0ee2277`.

- GitHub Actions CI run 52799885575 passed: dependency security check, data
  validation, typecheck, service checks, production build and API smoke.
- GitHub Actions Native app builds run 52799885417 passed: Android debug APK
  and iOS Simulator app built and uploaded with build-number and embedded
  web-build checks.
- Local checks passed: `npm ci`, `npm run check:version`, `npm run verify:deps`,
  `npm run verify:data`, `npm run check`, `npm run test:services`,
  `npm run build`; local API smoke passed 57 checks with 0 failed and 0 skipped.
- Production read-only smoke passed 39 checks with 0 failed and 7 admin/write
  checks skipped by design; `/api/health` reports version `2.0.2` and
  `storage.durable: true`.
- `docs/beta-readiness.md` records the full verification results and the
  physical-device and owner-action checklist.

## Release verification at 2.1.0 (release code commit `455fc9c`)

- GitHub Actions CI run 52846239718 passed on
  `455fc9c8eaeb0bd69b7ba0f6e904f793740f45d1`: dependency security check,
  generated-data validation, typecheck, service checks (including
  `scripts/verify-notification-migration.ts`), production build and API smoke.
- GitHub Actions Native app builds run 52846239750 passed both jobs. Android
  produced the debug APK after the `Notification.Builder.setSilent` fix. The
  unsigned iOS Simulator app artifact was downloaded and checked: `App.app` is
  bundle `CSC-POD.MAC-APP-Like-ESPN` version `2.1.0` build `1`;
  `PlugIns/LiveActivityWidgetExtension.appex` is bundle
  `CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget` version `2.1.0` build `1`
  with `NSExtensionPointIdentifier = com.apple.widgetkit-extension`, and the
  embedded web build marker is `1`.
- Local checks passed: `check:version`, `verify:deps` (0 critical, 5 accepted
  high `domutils`/`cheerio` chain), `verify:data`, `check`, `test:services`,
  `build`; local production-server API smoke passed 66 checks with 0 failed and
  0 skipped.
- Production read-only smoke passed 46 checks with 0 failed and 7 admin/write
  checks skipped by design; `/api/health` returned version `2.1.0` and
  `storage.durable: true`. The beta app-version check passes for both `2.0.2`
  and `2.1.0` clients.
- **FAIL / owner action — production storage did not survive the Render
  deploy:** `/api/push/config` returned a different `webPushPublicKey` after
  the `455fc9c` deploy. A local restart with the same SQLite file preserves the
  key, so production likely started with an empty database (for example, the
  persistent disk or `DATA_DB_PATH` is not attached in Render). Existing Web
  Push subscriptions then need to re-register and native alert/Live Activity
  rows are lost on deploy. Verify the Render disk (`/var/data`) and
  `DATA_DB_PATH=/var/data/mobile-maction.sqlite` before notification testing.
- **NOT VERIFIED:** signed Codemagic IPA, real APNs/FCM delivery (production
  `/api/push/config` currently reports `ios: false`, `android: false`), and all
  physical-device push and Live Activity checks.

## Reproducible checks before any build

Use Node 24 and Java 21 for Android. CI runs the same commands:

```bash
npm ci --no-audit --no-fund
npm run verify:deps
npm run verify:data
npm run check
npm run test:services
npm run build
```

`npm run verify:deps` runs `npm audit --omit=dev` and `npm audit`, fails on
any critical finding and on any high finding outside the documented accepted
`domutils`/`cheerio` chain in `docs/security-audit.md`, and prints
moderate/low findings for review. It runs in GitHub Actions CI and in
Codemagic before the web build.

Then run the API smoke test against a temporary production server:

```bash
DATA_DB_PATH=/tmp/maction-smoke.sqlite \
DATA_BACKUP_DIR=/tmp/maction-smoke-backups \
PUSH_STORE_PATH=/tmp/maction-smoke-push.json \
IMPORT_API_KEY=smoke-admin-key NODE_ENV=production PORT=3000 \
node dist/index.js

# In a second shell:
SMOKE_BASE_URL=http://127.0.0.1:3000 \
SMOKE_IMPORT_KEY=smoke-admin-key SMOKE_WRITE_SECURITY=1 \
node scripts/smoke-api.mjs
```

`npm run stress` repeats the HTTP, WebSocket, database-lock and provider
outage checks. See `docs/stress-test-report.md`.

## Web and backend build

- Source of truth: `main` on GitHub.
- Build: `npm ci --no-audit --no-fund && npm run build`. This writes the web app
  to `dist/public` and the server bundle to `dist/index.js`, including
  `dist/dbWorker.mjs`.
- Deploy target: Render Blueprint in `render.yaml`; see `docs/deployment.md`.
- Every production deploy uses a commit on `main`; do not deploy from an
  uncommitted workspace.

## Android builds

### Debug APK (works now)

`.github/workflows/native-builds.yml` builds on `ubuntu-latest` with Node 24,
Java 21 (Temurin), Android SDK Platform `android-37.0`, Build-Tools 37.0.0,
Gradle 9.8.2, AGP 9.4.1 and Capacitor 9.2.0. It uploads
`android-debug-apk` containing `app-debug.apk`.

Local equivalent:

```bash
VITE_API_BASE_URL=https://mobile-maction-api.onrender.com npm run cap:sync
cd android
./gradlew assembleDebug --no-daemon
```

The default CI build compiles the production API
`https://mobile-maction-api.onrender.com`. A manual workflow run can override
`api_base_url` with another public HTTPS test address.

### Signed Android App Bundle (needs keystore)

Owner action: create the upload keystore and Play Console account. Keep the
keystore and passwords out of Git and back them up safely (losing the upload
key blocks future updates unless Play App Signing key reset is used).

1. Create an upload keystore with `keytool` and store it outside the repository.
2. Add Android release signing support to `android/app/build.gradle` (or use
   Android Studio **Build → Generate Signed App Bundle / APK**). Do not commit
   `key.properties` or the keystore.
3. Build with the production API URL:

   ```bash
   VITE_API_BASE_URL=https://mobile-maction-api.onrender.com npm run cap:sync
   cd android
   ./gradlew bundleRelease --no-daemon
   ```

   Output: `android/app/build/outputs/bundle/release/app-release.aab`.
4. Verify the bundle is signed with `jarsigner -verify` or `apksigner`, install
   the debug build on a phone, and collect the Play Console app content forms
   (`docs/store-compliance.md`).
5. Create the app in Play Console, upload the AAB to **Internal testing**,
   add testers, then promote to **Closed testing**. Play requires new personal
   developer accounts to run a closed test before production; confirm current
   requirements in the console.

## iOS builds

### Unsigned Simulator build (works now)

`.github/workflows/native-builds.yml` runs on `macos-latest` with Xcode 26.6,
runs `npm run build:web` and `npx cap sync ios`, builds the `App` scheme for
`iphonesimulator` with `CODE_SIGNING_ALLOWED=NO`, and uploads
`ios-simulator-app` (zip with `App.app`). It needs no Apple certificate.

Local equivalent on a Mac with Xcode 26:

```bash
VITE_API_BASE_URL=https://mobile-maction-api.onrender.com npm run cap:sync
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -sdk iphonesimulator -destination "generic/platform=iOS Simulator" \
  CODE_SIGNING_ALLOWED=NO build
```

### Signed TestFlight build (Codemagic, existing App Store Connect app)

Codemagic uses the existing App Store Connect app **Mobile #MACtion**:

| Setting | Value |
| --- | --- |
| Bundle ID | `CSC-POD.MAC-APP-Like-ESPN` |
| Widget extension bundle ID | `CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget` |
| Apple App ID | `6463467308` |
| SKU | `111946` |
| Xcode project / scheme | `ios/App/App.xcodeproj` / `App` |
| Marketing version | `2.1.1` (from `package.json` `version`; `npm run build:web` runs `npm run sync:version` before `cap sync ios`; this also writes the widget `Info.plist` version) |
| Build number | calculated at the start of the Codemagic run from the latest TestFlight build (or `BUILD_NUMBER` when no build exists), then compiled into the web bundle through `VITE_APP_BUILD` before `npm run build:web` and verified against the signed app's `CFBundleVersion` |
| Distribution | Internal-first for 2.1.1: `submit_to_testflight: true`, `submit_to_app_store: false`, no `beta_groups`, and no `testFlightInternalTestingOnly` option. Assign processed builds to internal testers manually; the same build stays eligible for external `MAC Chat` after owner authorization. Earlier builds stay available (`expire_build_submitted_for_review: false`). The existing `MAC Chat` group and invitation link stay untouched. |

Owner setup before the first signed build: configure the Codemagic App Store
Connect integration named `Mobile MACtion`, the Apple Distribution certificate
and App Store provisioning profiles for both `CSC-POD.MAC-APP-Like-ESPN` and
`CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget`.

1. In Apple Developer, confirm the App ID `CSC-POD.MAC-APP-Like-ESPN` has
   **Push Notifications** enabled, then create or refresh an App Store
   provisioning profile for it that includes `aps-environment`. Register the
   widget App ID `CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget` and create an
   App Store provisioning profile for it too. Debug uses
   `ios/App/App/App.entitlements` (`development`) and Release uses
   `ios/App/App/App.entitlements.release` (`aps-environment = production`); the
   project embeds the widget extension.
2. In Codemagic, add the App Store Connect integration `Mobile MACtion`, upload
   or fetch the Apple Distribution certificate and the provisioning profiles
   for both bundle IDs (`CSC-POD.MAC-APP-Like-ESPN` and
   `CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget`), create the `production`
   variable group with `VITE_API_BASE_URL=https://mobile-maction-api.onrender.com`,
   and do not add server push keys to Codemagic or commit credentials.
3. In Codemagic select branch `main` and run the `iOS Signed Build and
   TestFlight` workflow (`ios-testflight`) manually. It runs `npm ci`,
   `npm run verify:deps`, calculates the next build number above the latest
   uploaded TestFlight build, builds the web app with `VITE_APP_BUILD`, runs
   `npx cap sync ios`, signs the app and embedded widget, and verifies the
   signed IPA before upload: widget present at
   `PlugIns/LiveActivityWidgetExtension.appex`, both bundle IDs and
   application identifiers, matching 2.1.1 version and build numbers,
   `NSExtensionPointIdentifier = com.apple.widgetkit-extension`, app
   `NSSupportsLiveActivities = true`, widget `Assets.car` with bundled logos,
   embedded web build marker, `aps-environment = production` and both
   signatures. It
   uploads with no `beta_groups`, does not set `testFlightInternalTestingOnly`,
   and does not add the build to `MAC Chat`.
4. In App Store Connect, wait for processing, complete Export Compliance and
   Test Information if asked, and assign the build to **internal testers only**
   under TestFlight → Internal Testing. Do not add it to `MAC Chat` yet and do
   not alter the existing `MAC Chat` group or its public invitation link. After
   internal physical-device checks pass and the owner authorizes rollout, add
   the build to `MAC Chat` manually in App Store Connect (or add
   `beta_groups: [MAC Chat]` to `codemagic.yaml`, update the temporary guard in
   `scripts/verify-release-readiness.ts`, and run the workflow).
5. Public App Store release is not automatic. Submit the approved TestFlight
   build for App Store review only when beta testing is complete.

For a local signed build on a Mac, keep the bundle ID
`CSC-POD.MAC-APP-Like-ESPN`, set the same production `VITE_API_BASE_URL`, and
increment the build number for each upload.

## Rollback procedure

### Backend

1. **Bad deploy, no data change:** in Render open **Deploys**, select the last
   known-good deploy and use **Rollback**. Because a persistent disk disables
   zero-downtime deploys, expect a short restart.
2. **Bad deploy with a broken schema or data write:** roll back the service to
   the previous deploy, restore the SQLite backup from before the deploy using
   `docs/deployment.md` (stop service, replace DB, remove `-wal`/`-shm`, start),
   then confirm `/api/health`, `/api/status` and admin reads.
3. **Code fix:** revert the bad commit on `main` with a new commit (prefer
   `git revert`), let CI pass, and redeploy. Do not rewrite shared `main`
   history.
4. After recovery, note the incident and affected time window in the known
   issues log or changelog.

### Phone apps

1. Halt a phased rollout in App Store Connect / Play Console if a bad build is
   detected; keep the previous build available to testers.
2. Installed apps cannot be force-downgraded. Ship a fixed build with a higher
   build number signed with the same keys.
3. If a server change breaks an old phone build, roll back the server first
   and only then ship the phone fix.
4. Keep old API routes compatible until testers have updated; do not remove
   routes used by the current beta build.

## Release checklist

- [ ] Version updated in `package.json` only, `npm run sync:version` run, and
      `CHANGELOG.md` updated together; `npm run check:version` passed.
- [ ] `npm run verify:deps` passed (`npm audit --omit=dev` and `npm audit`
      reviewed; any remaining findings documented in
      `docs/security-audit.md`).
- [ ] `npm run verify:data`, `npm run check`, `npm run test:services`,
      `npm run build` passed.
- [ ] CI workflow passed on `main`; Native app builds (Android + iOS simulator)
      passed on the same commit.
- [ ] Smoke test passed against a temporary production server.
- [ ] Backend deployed over HTTPS; `/api/health`, `/api/status`, `/privacy`,
      `/support` checked on the public URL.
- [ ] Functional phone build compiled with the production `VITE_API_BASE_URL`.
- [ ] Signed Android AAB uploaded to internal/closed testing (needs account).
- [ ] Signed iOS build uploaded to TestFlight by Codemagic for the existing app
      (needs signing assets and `VITE_API_BASE_URL` in Codemagic).
- [ ] Physical-device checks completed (install, push, deep links, background
      audio, layouts, offline recovery, update retention, and for 2.1.1 the
      notification and Live Activity checklist in
      `docs/push-notifications-live-activities-setup.md`).
- [ ] Store listings, privacy forms, screenshots and support contact checked.

## Known issues and deliverables

- Known issues, remaining limits and owner actions: `docs/beta-readiness.md`.
- 2.1.1 iOS Live Activity fix results: `docs/v2.1.1-verification-report.md`.
  Historical 2.1.0 notification/Live Activity results:
  `docs/v2.1.0-verification-report.md`. Credential setup and internal
  TestFlight steps: `docs/push-notifications-live-activities-setup.md`.
- Installable artifacts from run 52887476499: Android debug APK and unsigned
  iOS Simulator app (version `2.1.1`, build `1` with embedded widget and
  bundled logos), both compiled with the production API
  `https://mobile-maction-api.onrender.com`.
- Signed TestFlight build and upload: start the Codemagic `ios-testflight`
  workflow after adding the Apple signing assets and `VITE_API_BASE_URL` in the
  `production` group. The iOS app reuses the existing App Store Connect app
  `CSC-POD.MAC-APP-Like-ESPN`.
- Signed Android App Bundle and Play distribution: owner actions (upload
  keystore and Play Console account).
