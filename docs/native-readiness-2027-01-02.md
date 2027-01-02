# Mobile #MACtion 2.2.0 — Native Functionality and Distribution Readiness

Date: January 2, 2027
Application version: `2.2.0` (iOS marketing version `2.2.0`, Android `versionName 2.2.0`)
Repository baseline inspected: `e53f04b` plus the native-readiness changes listed below.

Status labels used here: `PASS`, `FAIL`, `NOT VERIFIED`, `NOT SUPPORTED` and
`OWNER ACTION REQUIRED`.

## 1. Recommendation

**Beta distribution is ready after the owner setup steps and the native
compilation checks pass.** The repository now has the blocking iOS audio defect
fixed, native privacy manifests in both iOS targets, hardened Android back
navigation and Live Update fallback, push/lifecycle cleanup, a signed Android
App Bundle workflow, and updated build-number handling.

**This is not a declaration of full production readiness.** The following
items remain open and block public distribution:

- Physical-device verification (APNs/FCM delivery, Live Activity and Android
  Live Updates, background audio, Bluetooth, video, rotation, accessibility,
  offline and lifecycle recovery).
- A signed Android AAB and signed iOS IPA from Codemagic, and a Play Console
  upload.
- Production FCM credentials in Render (`/api/push/config` currently reports
  `android: false`).
- Store screenshots, Play feature graphic, Play testing-track requirements and
  owner App Privacy/Data Safety declarations.
- Legal and content-ownership review (MAC shield/name, logos, audio, news,
  historical content, data terms, repository licence).
- Render's free plan can sleep and its filesystem behaviour must be confirmed;
  real-time delivery is not promised while the service is asleep.

## 2. Commit and version

- Application version: `2.2.0` (single source: `package.json`).
- iOS bundle ID: `CSC-POD.MAC-APP-Like-ESPN` (unchanged).
- iOS widget ID: `CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget` (unchanged).
- App Store ID / SKU: `6463467308` / `111946` (unchanged).
- Android application ID: `com.mobilemaction.app` (unchanged).
- Android repository `versionName` / `versionCode`: `2.2.0` / `5`; release
  workflow computes a higher code before each build.
- Production API: `https://mobile-maction-api.onrender.com` (unchanged).
- Native readiness code commit: `962a209e9cf0a7ab6a0dfd5c1e18cc6c2acd57ed`
  (includes the earlier commit `749e022089c964cb1ab8338df6da4203099bc176`).
- This report is updated in the docs-only commit after `962a209`; the final
  delivery message gives that exact `main` HEAD.

## 3. Complete changelog (since `e53f04b`)

### 3.1 iOS native

- Added `scripts/patch-native-deps.mjs` and `npm postinstall` / `npm run
  patch:native`. It patches pinned `@smartcompanion/native-audio-player` 3.0.0
  so normal playback uses the `.playback` audio session and skips earpiece
  routing; `.playAndRecord` is used only when earpiece output is explicitly
  selected. The app never selects earpiece mode, so no microphone permission
  prompt or crash occurs. The patch is idempotent and fails if upstream source
  text changes.
- Added `ios/App/App/PrivacyInfo.xcprivacy`: no tracking, no tracking domains,
  no accessed API categories, and collected-data declarations matching the App
  Privacy worksheet (Device ID, Other User Content, Product Interaction, Crash
  Data; not linked, not used for tracking).
- Added `ios/App/LiveActivityWidget/PrivacyInfo.xcprivacy`: no tracking, no
  collected data and no accessed API categories.
- Registered both privacy manifests in `project.pbxproj` resource build phases.
- Added `ITSAppUsesNonExemptEncryption = false` to `ios/App/App/Info.plist`.
- Extended `codemagic.yaml` `ios-testflight` with native-readiness checks,
  privacy-manifest presence checks in the built app and widget, and a check
  that no microphone usage string was added. Existing bundle IDs, App Store
  Connect upload, TestFlight-only submission, MAC Chat group and build-number
  logic are preserved.
- Extended `.github/workflows/native-builds.yml` iOS job with privacy-manifest
  and no-microphone checks on the built simulator app and widget.

### 3.2 Android native

- Added release signing support in `android/app/build.gradle` from ignored
  `android/key.properties`, `ANDROID_KEYSTORE_*` or Codemagic `CM_KEYSTORE_*`
  variables. Release tasks fail clearly if signing or
  `android/app/google-services.json` is missing; debug builds still work
  without secrets.
- Added `android:enableOnBackInvokedCallback="true"` and predictive/hardware
  Back handling in `MainActivity.java` (WebView history, cold-link return to
  Today, then system Back).
- Extended `LiveActivityNotificationService.java`: Android 16 promoted
  ongoing-notification extras key plus API 36.1+ setter by reflection, stable
  branded status-bar icon `ic_stat_maction`, stricter deep-link allowlist, and
  existing silent ongoing notification, stale-data warning and final-score
  ending behavior.
- Added `android/app/src/test/java/com/mobilemaction/app/LiveActivityNotificationServiceTest.java`
  for deep-link allowlist and stable notification IDs.
- Fixed `MainActivity.onResume` visibility to match the public
  `BridgeActivity.onResume` method after the first CI compile caught it.
- Added Codemagic `android-play-beta` signed App Bundle workflow (details in
  section 6). The existing GitHub Actions job remains the separate unsigned
  debug APK workflow and now runs `testDebugUnitTest assembleDebug` plus merged
  manifest and 16 KB library checks.
- Added Android readiness documentation in `docs/android-native-readiness.md`.

### 3.3 Push notifications and live-score tracking

- Added installation-scoped handling for denied/revoked notification permission
  and queued unsubscribe retries in `client/src/lib/pushAlerts.ts`; token
  rotation and server subscription updates clear matching pending removals.
- Added pending live-activity stop persistence and retry in
  `client/src/lib/liveActivities.ts`, so a manual stop while offline or an app
  kill during the request reaches the server on a later launch or reconnect.
- Updated `NotificationPreferencesCard.tsx` to refresh permission state and
  resync or withdraw the server copy when the reader returns from OS settings.
- Updated `server/services/pushStore.ts` for per-installation preference and
  subscription consistency.
- Extended `scripts/verify-notifications.ts`, `scripts/verify-live-activities.ts`
  and added `scripts/verify-native-readiness.ts` (161 assertions).
- Added a bounded warm-up wait in `scripts/smoke-api.mjs` before the strict
  full-news check. The route intentionally returns 503 with `Retry-After`
  during the 4.5-second cold wait; the smoke check still requires a 200 array.

### 3.4 Build numbers and workflows

- Extended `scripts/native-build-number.ts` with
  `calculateNextAndroidVersionCode`, `writeAndroidVersionCode`,
  `next-android` and `android-set`.
- Added the Codemagic `android-play-beta` workflow: validates production API
  URL, applies the audio patch with `npm ci`, runs dependency and native
  readiness checks, decodes `GOOGLE_SERVICES_JSON_BASE64`, resolves and writes
  the next `versionCode` before the web build, runs unit tests, builds a signed
  AAB, verifies signature/version/embedded build marker/merged release
  manifest/16 KB ELF alignment, and uploads artifacts without publishing.
- Added `verify-native-readiness.ts` to `npm run test:services`.

### 3.5 Documentation

- Added `docs/ios-native-readiness.md`, `docs/android-native-readiness.md`,
  `docs/store-readiness-2027-01-02.md`,
  `docs/google-play-onboarding.md` and this report.
- Updated `docs/app-updates.md` to version `2.2.0`, `versionCode 5` and the
  signed Android workflow behavior.
- Updated `docs/native-builds.md` to point to this report for 2.2.0.

## 4. iOS readiness summary

Full source report: `docs/ios-native-readiness.md`.

| Area | Source / configuration | Automated checks | Simulator compile | Physical device |
| --- | --- | --- | --- | --- |
| APNs push notifications | PASS: alert entitlement/capability, `remote-notification` background mode, registration and token renewal code | PASS: push lifecycle tests; no microphone check | PASS: unsigned simulator compile in CI run 53238105677 | NOT VERIFIED |
| Live Activities | PASS: `NSSupportsLiveActivities`, frequent updates, ActivityKit bridge plugin, push-token registration/update | PASS: live-activity service and native checks | PASS: unsigned simulator compile in CI run 53238105677 | NOT VERIFIED |
| Dynamic Island and Lock Screen | PASS: widget extension views and bundled team logos present | PASS: widget bundle/project checks | PASS: embedded widget verified in CI simulator app | NOT VERIFIED |
| Notification and widget deep links | PASS: `mobilemaction://` scheme, validated allowlist, pending-link handling | PASS: allowlist and deep-link tests | PASS: unsigned simulator compile in CI run 53238105677 | NOT VERIFIED |
| Background audio and native media controls | PASS: `audio` background mode; patched plugin uses `.playback`; media controls from native audio plugin | PASS: multimedia playback regression checks; audio patch check | PASS: unsigned simulator compile in CI run 53238105677 | NOT VERIFIED |
| Bluetooth and headphone interactions | PASS (source): native audio plugin route/interruption handlers and remote commands | Automated source checks only | PASS: unsigned simulator compile in CI run 53238105677 | NOT VERIFIED |
| Native full-screen video | PASS (source): YouTube player plugin full-screen presentation | PASS: multimedia checks | PASS: unsigned simulator compile in CI run 53238105677 | NOT VERIFIED |
| Safe areas and rotation | PASS (source): safe-area CSS, portrait/landscape orientations in `Info.plist` | Static checks | PASS: unsigned simulator compile in CI run 53238105677 | NOT VERIFIED |
| VoiceOver and Dynamic Type | PASS (source/automated web checks): semantic controls and scalable text | Existing UX/accessibility checks | PASS: unsigned simulator compile in CI run 53238105677 | NOT VERIFIED |
| Lifecycle (minimize, resume, restart) | PASS (source): Capacitor lifecycle plus persisted preferences/activity state | Persistence/stabilization checks | PASS: unsigned simulator compile in CI run 53238105677 | NOT VERIFIED |
| Live Activity widget embedded and signed | PASS (source): widget target embedded in `Embed Foundation Extensions`; release signing checks in `codemagic.yaml` | PASS: project and Codemagic checks | PASS: embedded widget check in CI; signing NOT VERIFIED | Signed Codemagic IPA NOT VERIFIED |
| Privacy manifests | PASS: app and widget manifests present and registered | PASS: native readiness checks and CI file checks | PASS: simulator bundle file check in CI; archive privacy report NOT VERIFIED | App Store privacy report NOT VERIFIED |

Do not treat an unsigned simulator compile as physical-device verification.

## 5. Android readiness summary

Full source report: `docs/android-native-readiness.md`.

| Area | Source / configuration | Automated checks | Native compile | Physical device |
| --- | --- | --- | --- | --- |
| Firebase Cloud Messaging | PASS (source): `firebase-messaging:25.0.1`, `LiveScoreMessagingService`, conditional Google Services plugin and manifest service | Native checks; FCM credentials still missing in Render | PASS: debug APK + JUnit in CI run 53238105677 | NOT VERIFIED |
| Notification permission | PASS: `POST_NOTIFICATIONS`, runtime request through plugin/Follow Live | Notification tests | PASS: debug APK + JUnit in CI run 53238105677 | NOT VERIFIED |
| Preference synchronization | PASS: install-scoped prefs, queued unsubscribe, permission refresh | PASS: notification tests | PASS: debug APK + JUnit in CI run 53238105677 | NOT VERIFIED |
| Live-score tracking and Android Live Updates | PASS (source): silent ongoing notification, Android 16 promotion extras/setter by reflection, older-version fallback, stale warning, final ending | PASS: unit test source and native checks | PASS: debug APK + JUnit in CI run 53238105677 | NOT VERIFIED |
| Notification deep links | PASS: validated allowlist, pending link handling, cold-start return | PASS: unit test and TS tests | PASS: debug APK + JUnit in CI run 53238105677 | NOT VERIFIED |
| Background audio, lock screen, Bluetooth | PASS (source): Media3 `MediaSessionService`, `mediaPlayback` foreground type, media button receiver, audio focus/noisy handling | PASS: multimedia regression checks | PASS: debug APK + JUnit in CI run 53238105677 | NOT VERIFIED |
| Native video | PASS (source): native YouTube player activity, portrait/landscape | PASS: multimedia checks | PASS: debug APK + JUnit in CI run 53238105677 | NOT VERIFIED |
| Hardware and gesture Back | PASS (source): `OnBackPressedDispatcher`, predictive-back opt-in, cold-link handling | Native readiness check | PASS: debug APK + JUnit in CI run 53238105677 | NOT VERIFIED |
| Edge-to-edge and safe areas | PASS (source): `EdgeToEdge.enable`, Capacitor SystemBars, viewport-fit/safe-area CSS | Existing UX checks | PASS: debug APK + JUnit in CI run 53238105677 | NOT VERIFIED |
| TalkBack and system text scaling | PASS (browser/automated for web UI); native behavior unverified | Existing accessibility/UX checks | PASS: debug APK + JUnit in CI run 53238105677 | NOT VERIFIED |
| Lifecycle and resumption | PASS (source): persistent pending links/live state, foreground audio service | Persistence checks | PASS: debug APK + JUnit in CI run 53238105677 | NOT VERIFIED |
| Target API and Play floor | PASS: compile/target SDK 37, min SDK 26; above API 36 floor | `verify-native-readiness` check | N/A | N/A |
| Merged manifest / permissions / 16 KB | PASS (source checks): CI and Codemagic check merged manifest, backups off, sensitive permissions absent, and ELF alignment | Workflow checks present; not yet run on a signed AAB | NOT VERIFIED |
| Signed AAB | Configuration present; requires owner keystore and `GOOGLE_SERVICES_JSON_BASE64` | Workflow syntax checked locally | OWNER ACTION REQUIRED / NOT VERIFIED | N/A |

Known Android difference: the ongoing live-score notification shows school
names, scores and game text but not team logo images. This avoids unreliable
custom notification layouts across Android versions. Android 16+ Live Updates
also depend on system/OEM promotion; older versions use the standard silent
ongoing notification.

## 6. Google Play and Codemagic setup

Step-by-step owner guide: `docs/google-play-onboarding.md`.

### 6.1 Codemagic workflows

| Workflow | Purpose | Required setup | Publishing behavior |
| --- | --- | --- | --- |
| `ios-testflight` (existing) | Signed IPA for the existing App Store Connect record | Existing `Mobile MACtion` Apple integration, distribution certificate and profiles for app and widget; `VITE_API_BASE_URL` in `production` group | `submit_to_testflight: true`, no `beta_groups`, `expire_build_submitted_for_review: false`, `submit_to_app_store: false` |
| `android-play-beta` (new) | Signed AAB for manual Google Play internal/closed testing upload | Android keystore reference `mobile-maction-upload`; Codemagic secret `GOOGLE_SERVICES_JSON_BASE64`; `VITE_API_BASE_URL`; optional `GOOGLE_PLAY_SERVICE_ACCOUNT_CREDENTIALS` | No `publishing:` section; artifacts only |

`android-play-beta` performs these steps:

1. Checks `VITE_API_BASE_URL` equals
   `https://mobile-maction-api.onrender.com`.
2. Runs `npm ci`, `npm run verify:deps` and
   `npx tsx scripts/verify-native-readiness.ts`.
3. Decodes `GOOGLE_SERVICES_JSON_BASE64` into
   `android/app/google-services.json` and checks the package name
   `com.mobilemaction.app`.
4. Calculates next `versionCode` with
   `scripts/native-build-number.ts next-android` as one more than the highest
   of: latest Play `internal` track code when the optional service account is
   set and available, project `versionCode 5`, and `BUILD_NUMBER`. Writes it
   with `android-set` before `npm run build:web`.
5. Builds the web app with matching `VITE_APP_BUILD`, syncs Capacitor, runs
   `./gradlew testDebugUnitTest bundleRelease`, verifies the signed AAB,
   embedded build marker, merged release manifest and 16 KB ELF alignment, and
   uploads `app-release.aab` and R8 `mapping.txt`.

The GitHub Actions `.github/workflows/native-builds.yml` still builds the
unsigned debug APK and unsigned iOS simulator app for compilation checks. It
is not a Play release workflow.

### 6.2 Google Play testing flow

1. Build the AAB in Codemagic `android-play-beta`.
2. Download `app-release.aab` from the build artifacts.
3. In Play Console upload it to **Internal testing** first, then **Closed
   testing** with the required testers. Google Play App Signing manages the
   app signing key; the Codemagic keystore is the upload key.
4. Confirm the Play Console bundle version code rises on each upload. The
   workflow never submits or publishes to Google Play; the owner performs the
   upload and track promotion manually.

## 7. Update and migration behavior

Source of rules: `docs/app-updates.md`, `shared/appUpdate.ts`,
`scripts/verify-app-update.ts`. Covered by `npm run test:services`:

- Current marketing version is `2.2.0`; beta is the default server mode during
  testing and mandatory updates stay off in beta.
- Update notices distinguish `testflight`, `play-testing`, `public`, `web` and
  legacy `beta` requests. Web beta requests get no phone-style notice; public
  store links require `APP_PUBLIC_STORE=true`.
- Local preferences survive upgrades because storage keys are unchanged:
  favorite school, followed schools/sports, bottom navigation, notification
  preferences and quiet hours/frequency, pending queues, podcast playback
  progress, beta and security consent, and installation identifiers.
- Server push rows remain compatible with existing beta installs; invalid
  tokens, token rotation, pending unsubscribes and pending Live Activity stops
  recover on reconnect or next launch.
- Recovery from failed/interrupted notification migrations and push storage is
  checked by `verify-notification-migration.ts`, `verify-notifications.ts`,
  `verify-live-activities.ts`, `verify-persistence.ts` and
  `verify-database-recovery.ts`.
- Upgrade from an installed previous TestFlight/Play build is **NOT VERIFIED**
  on physical devices. The checklist in section 10 includes it.

## 8. Native performance and stability audit

Source and test findings:

- The client does not send keepalive traffic to prevent Render sleep. App
  update checks run at launch and on foreground return at most once every 15
  minutes.
- Server live-board polling is 30 seconds with a 15-second per-game refresh
  guard; provider news polling is 15 minutes. The client uses shared query
  caching, persistent cache for compatible data, WebSocket subscriptions and
  retry/backoff rather than per-screen duplicate polling.
- Live-score notifications use deduplication, quiet hours/frequency gates,
  stale-data handling and final/cancel/abandoned end events. Pending stop and
  unsubscribe queues retry on launch or reconnect without busy loops.
- Background audio runs in the platform foreground service/audio background
  mode only while playback is active; playback stops cleanly on pagehide or
  native stop events.
- Existing local production-server and preview-browser measurements are in
  `docs/v2.2.0-performance-report.md`. Production `/api/health` at
  2027-01-02 02:44 UTC reported version `2.2.0`, `storage.durable: true`,
  uptime about 1,193 seconds and `startupMs: 14006`.
- Cold/warm device startup, native memory, battery use during live tracking,
  background audio battery and Wi-Fi/cellular switching are **NOT VERIFIED**
  on physical devices. No native profiling tools are available in this
  environment.

### 8.1 Render hosting limitations (no hosting purchase made)

Production is on Render's free web-service plan as identified for this work.
The repository `render.yaml` describes a paid `1c-2g` plan with a 1 GB
persistent disk; it has not been applied or purchased. Known limitations:

- Free services spin down after about 15 minutes without traffic and take about
  a minute or more to wake. Requests and push delivery can fail or be late
  during spin-down/startup. No real-time delivery is promised while the server
  is asleep, or while the mobile OS suspends or restricts background work.
- A free service cannot attach a persistent disk. Although production
  currently reports `storage.durable: true`, the owner must confirm the actual
  Render plan and disk in the dashboard. If the service is on the free plan,
  SQLite data, push subscriptions, Live Activity rows, beta records and
  backups can be lost on deploy, restart or spin-down. Changing Web Push keys
  observed earlier are a warning sign to verify.
- Free monthly instance hours are limited; exhausting them suspends the service
  until the next month.
- Do not add artificial traffic to keep the service awake. The project keeps
  the existing single-instance SQLite design and does not upgrade hosting.

## 9. Verification matrix

Environment: Linux workspace without Java/Gradle/Android SDK or Xcode. Local
checks run against `2.2.0` with the audio patch applied.

| Check | Source / automated result | Browser | Simulator runtime | Native compile | Physical device |
| --- | --- | --- | --- | --- | --- |
| Dependency security (`npm run verify:deps`) | PASS: 0 critical; 5 accepted documented high advisories (domutils/cheerio chain); 1 low `glob` noted | N/A | N/A | N/A | N/A |
| Version sync (`npm run check:version`) | PASS: native versions match `2.2.0` | N/A | N/A | N/A | N/A |
| Sports data validation (`npm run verify:data`) | PASS: generated data and coverage checks; warnings only | N/A | N/A | N/A | N/A |
| TypeScript (`npm run check`) | PASS | N/A | N/A | N/A | N/A |
| Service regression suite (`npm run test:services`, 32 scripts) | PASS, including notification, migration, Live Activity, multimedia, accessibility/UX, privacy, security, persistence, database recovery, app update and native readiness (161 assertions) | N/A | N/A | N/A | N/A |
| Production build (`npm run build`) | PASS | N/A | N/A | N/A | N/A |
| API smoke (`npm run smoke`) | PASS: 51 passed, 0 failed, 8 skipped (admin-import key not set) | N/A | N/A | N/A | N/A |
| YAML and plist syntax | PASS: `codemagic.yaml`, GitHub workflows parsed; all iOS plists parsed; Codemagic shell scripts pass `bash -n` | N/A | N/A | N/A | N/A |
| Production live endpoints | `/api/push/config` 200 with `android:false`; `/api/health` 200 with `2.2.0`, `startupMs:14006`; `/api/status` 200 | N/A | N/A | N/A | N/A |
| iOS simulator compile and embedded widget | PASS: GitHub Actions run 53238105677 (unsigned simulator build, embedded widget and privacy manifests checked); local compile NOT VERIFIED (no Xcode) | Not rerun | NOT VERIFIED (no simulator runtime) | PASS (CI, unsigned simulator compile) | NOT VERIFIED |
| Android debug compile and JUnit test | PASS: GitHub Actions run 53238105677 (`testDebugUnitTest assembleDebug`, merged manifest backup check, 16 KB check); local compile NOT VERIFIED (no Java/SDK) | Not rerun | NOT VERIFIED | PASS (CI, debug APK) | NOT VERIFIED |
| Signed iOS IPA / TestFlight | Configuration PASS; upload NOT VERIFIED (owner/Codemagic) | N/A | N/A | NOT VERIFIED | NOT VERIFIED |
| Signed Android AAB / Play upload | Configuration PASS; build and upload NOT VERIFIED (owner credentials/Codemagic) | N/A | N/A | NOT VERIFIED | NOT VERIFIED |
| Physical iOS and Android behavior | Checklist in section 10 | N/A | N/A | N/A | NOT VERIFIED |
| Browser preview UI run | Not run in this pass; notification card change is source/build checked only | NOT VERIFIED | N/A | N/A | N/A |

CI results for the pushed code commit are recorded in section 12.

## 10. Required owner actions in execution order

1. **Check CI on `main`** for the pushed commit. Confirm the Android debug
   compile/JUnit test and iOS simulator compile with embedded widget both pass.
   Do not treat these as physical-device tests.
2. **Apple Developer and App Store Connect:**
   - Confirm the App ID capabilities for `CSC-POD.MAC-APP-Like-ESPN` and the
     widget profile coverage.
   - Verify delivery with the current APNs key, then revoke the older key from
     the 2.1.0 setup that is recorded as potentially exposed.
   - Complete App Privacy answers using
     `docs/store-readiness-2027-01-02.md` §2 and confirm they match the app
     manifest declarations.
   - Keep the existing TestFlight app record and MAC Chat group; do not expire
     old builds or submit to the public App Store.
3. **Run Codemagic `ios-testflight`**, inspect the signed IPA and privacy
   report, and verify existing testers can update from the previous beta
   without losing preferences.
4. **Firebase and Render FCM:**
   - Create/confirm the Android Firebase app with package
     `com.mobilemaction.app`; download `google-services.json`.
   - Encode it as base64 and save as Codemagic secret
     `GOOGLE_SERVICES_JSON_BASE64`.
   - Create an FCM HTTP v1 service account and set
     `FCM_SERVICE_ACCOUNT_JSON` (or `FCM_SERVICE_ACCOUNT_FILE`) in Render only.
   - Confirm `/api/push/config` reports `android: true`.
5. **Android upload key and Play Console:**
   - Generate the upload keystore outside the repository, back it up, and add
     it to Codemagic with keystore reference `mobile-maction-upload`.
   - Create/confirm the Play Console app for `com.mobilemaction.app`, enable
     Play App Signing, complete Data Safety, content rating, privacy/support
     and review notes using `docs/store-readiness-2027-01-02.md` and
     `docs/google-play-onboarding.md`.
   - Run Codemagic `android-play-beta`, download the signed AAB and upload it
     to Internal testing first, then Closed testing. Confirm current Google
     requirements for new personal developer accounts (for example, 12 testers
     for 14 continuous days) at submission time. Do not promote to production
     without owner approval.
6. **Render infrastructure:** confirm the current plan, disk attachment,
   `DATA_DB_PATH` and backups in the dashboard. Do not upgrade hosting without
   owner approval. If staying on the free plan, accept spin-down and possible
   ephemeral storage and do not promise continuous real-time alerts or Live
   Activity updates.
7. **Legal and content rights:** resolve or decide the items in
   `docs/store-readiness-2027-01-02.md` §12 (MAC shield/name, team logos,
   news/podcast/radio/fight-song/photo rights, data-provider terms, repository
   licence, operator identity/contact, DMCA process and support-mailbox
   monitoring) before public distribution.
8. **Store assets:** capture real app screens for the required iPhone Dynamic
   Island, iPad 13-inch and Google Play phone sizes; create the 1024×500 Play
   feature graphic. No store screenshots exist in the repository.
9. **Physical-device testing:** run the checklist in section 11 on at least one
   current iPhone, one iPad if supported, one Android 16+ device and one older
   supported Android device. Record device model, OS version, old/new build and
   result.
10. **Public-release gate:** only after the above pass, decide whether to set
    `APP_PUBLIC_STORE=true` and public version values in Render. Keep mandatory
    updates disabled during beta.

## 11. Physical-device testing checklist

### iOS (iPhone and iPad)

- [ ] Fresh install opens Today and the production API loads.
- [ ] Upgrade from the previous TestFlight build preserves favorite school,
      followed teams/sports, bottom tabs, notification preferences, podcast
      progress and consent settings.
- [ ] APNs permission prompt appears only after enabling notifications; allow
      and deny paths work; revoking permission in iOS Settings is reflected
      when returning to the app.
- [ ] Standard alerts arrive in foreground, background and after force-quit;
      tapping each opens the correct game/news/school destination, including
      cold start.
- [ ] Follow Live starts a Live Activity; Lock Screen and Dynamic Island show
      verified scores and status; updates continue while backgrounded subject
      to iOS limits; final, canceled and abandoned games end tracking; manual
      stop removes server and device tracking.
- [ ] Widget and notification deep links open the correct screen from cold and
      warm starts.
- [ ] Podcast/radio playback continues with screen locked; Lock Screen,
      headphone and Bluetooth controls work; calls/Siri/other audio interrupt
      and resume correctly; route changes behave.
- [ ] Native highlight video opens full-screen in portrait and landscape,
      closes to the same screen and does not overlap audio.
- [ ] Safe areas around notch/Dynamic Island and home indicator are correct in
      portrait and landscape.
- [ ] VoiceOver labels and reading order are usable; Dynamic Type at large
      sizes does not clip controls.
- [ ] Minimize, resume, lock and relaunch preserve app state and active
      tracking.
- [ ] Wi-Fi/cellular switching, slow network, offline launch and temporary
      server outage show honest cached/stale/disclosure states and recover.

### Android (Android 16+ and an older supported version)

- [ ] Fresh install opens Today and the production API loads.
- [ ] Upgrade from the previous Play testing build preserves favorite school,
      followed teams/sports, bottom tabs, notification preferences, podcast
      progress and consent settings.
- [ ] Android 13+ permission prompt appears only after enabling notifications;
      deny and later revoke in Settings; the app explains the blocked state.
- [ ] FCM alerts arrive in foreground, background and after app kill; tapping
      opens the correct destination from cold start.
- [ ] Follow Live starts the ongoing notification; updates arrive while
      backgrounded; Android 16+ promotion appears when the system allows it and
      falls back to the standard ongoing notification when not; final, canceled
      and abandoned games end tracking; manual stop removes it.
- [ ] Lock-screen and notification playback controls work; Bluetooth and wired
      headset play/pause work; unplugging headphones pauses; calls/other audio
      interrupt and resume.
- [ ] Native highlight video opens full-screen in landscape and portrait and
      closes cleanly without overlapping audio.
- [ ] Hardware Back and gesture Back navigate WebView history, return cold deep
      links to Today, and exit only from home.
- [ ] Edge-to-edge layout keeps header and bottom bar clear of status bar,
      cutout and gesture bar in portrait and landscape.
- [ ] TalkBack reads controls, tabs and cards; system font scale 130%+ does not
      clip controls.
- [ ] Minimize, resume, force-stop and relaunch preserve state; pending
      notification/live-activity cleanup completes on next launch.
- [ ] Wi-Fi/cellular switching, offline launch and temporary backend outage
      recover without duplicate notifications.

## 12. CI and final verification record

Verified on code commit `962a209e9cf0a7ab6a0dfd5c1e18cc6c2acd57ed`
(pushed to `main` on January 2, 2027):

- **CI:** run [53238105709](https://github.com/alexscheer90/App2point0/actions/runs/53238105709)
  — `success`. Steps passed: dependency security check, generated data
  validation, TypeScript, all 32 service check scripts, production build and
  API smoke test. The earlier run `53237814505` on `749e022` failed the smoke
  test on a cold `/api/news` 503 at 4.5 seconds; the bounded warm-up wait added
  in `962a209` resolved the timing without weakening the 200 array check.
- **Native app builds:** run [53238105677](https://github.com/alexscheer90/App2point0/actions/runs/53238105677)
  — `success` for both jobs:
  - `android`: `testDebugUnitTest assembleDebug`, merged manifest backup check,
    debug APK verification and upload; artifact `android-debug-apk`
    (25,399,725 zipped bytes). Unit test passed. This is an unsigned debug APK,
    not the Play App Bundle.
  - `ios`: unsigned iPhone Simulator build, build-number and embedded web
    marker checks, embedded Live Activity widget check, privacy-manifest check
    and upload; artifact `ios-simulator-app` (20,756,528 zipped bytes). This is
    an unsigned simulator build, not a signed IPA or physical-device test.
- **Not verified by CI:** Codemagic signed IPA/TestFlight upload, Codemagic
  `android-play-beta` signed AAB, Google Play upload, App Store archive privacy
  report, simulator runtime behavior and all physical-device behavior.

A docs-only report commit follows `962a209`; the final delivery message gives
its exact hash and re-run status.

## 13. Remaining security, infrastructure and commercial limitations

### Security and credentials

- No signing files, private keys, service-account JSON, keystores or secrets
  are tracked in the repository. `.env.example` is the only environment
  template.
- The earlier APNs key from 2.1.0 setup is recorded as potentially exposed and
  must be revoked after confirming the current key works.
- Configure credentials only in the owning service:
  - Apple Developer: APNs auth key, distribution certificate, App IDs,
    provisioning profiles.
  - Firebase: `google-services.json` (encoded to Codemagic secret
    `GOOGLE_SERVICES_JSON_BASE64`), FCM HTTP v1 service account.
  - Render: `APNS_KEY` / `APNS_KEY_FILE`, `APNS_KEY_ID`, `APNS_TEAM_ID`,
    `FCM_SERVICE_ACCOUNT_JSON` / `FCM_SERVICE_ACCOUNT_FILE`, optional
    `IMPORT_API_KEY` and VAPID configuration.
  - Codemagic: Android keystore reference `mobile-maction-upload` (exposes
    `CM_KEYSTORE_*`), optional `GOOGLE_PLAY_SERVICE_ACCOUNT_CREDENTIALS`, and
    existing Apple integration. Never put private keys in chat messages.
- Confirm whether the production SQLite database is persistent; changing Web
  Push public keys after deploys suggest possible storage resets.

### Infrastructure

- Render free-plan spin-down, cold-start latency (production health reported
  `startupMs: 14006`), possible ephemeral storage, instance-hour limits and
  single-instance SQLite remain. No paid plan was purchased.
- APNs, FCM and OS background limits can delay or stop delivery while the
  server or device is unavailable; the app shows stale/delayed states but
  cannot guarantee uninterrupted real-time updates.
- No native device profiling has measured cold/warm startup, memory, battery
  during live tracking or background audio.

### Commercial and distribution

- App is free with no accounts, ads, purchases or subscriptions. No revenue
  change was made.
- Play Console, Apple Developer and Firebase owner accounts, store assets and
  review submissions remain owner actions.
- Repository `package.json` declares MIT while there is no `LICENSE` file and
  Terms grant a narrow personal licence; resolve before public distribution.
- Content-ownership and legal items listed in
  `docs/store-readiness-2027-01-02.md` §12 remain unresolved by this work.
- This report does not claim full production readiness until the signed builds,
  physical-device tests, store forms and legal checks are complete.
