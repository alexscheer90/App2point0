# Android native readiness audit (January 2, 2027)

Application ID: `com.mobilemaction.app`. Version: `2.2.0`, `versionCode 5`.
Target SDK: `37` (Android 17); compile SDK: `37`; minimum SDK: `26` (Android 8.0).
Production API origin: `https://mobile-maction-api.onrender.com`.

This audit covers the Android shell, its Capacitor plugins, Firebase Cloud
Messaging, live-score notifications, release signing and Play distribution
requirements. It does not replace physical-device testing or a signed Play
build.

## 1. Summary

| Area | Result | Notes |
| --- | --- | --- |
| Application ID | PASS (source) | `com.mobilemaction.app` unchanged in `android/app/build.gradle` and `capacitor.config.ts`. |
| Version sync | PASS (automated) | `npm run check:version` passes for `2.2.0`; `versionCode 5` is read by `scripts/native-build-number.ts`. |
| Target API for Google Play | PASS (source) | `targetSdk 37` is above the current Play minimum of API 36 for new apps and updates (required since August 31, 2026). |
| Release signing support | PASS (source), NOT VERIFIED (build) | `android/app/build.gradle` now reads `android/key.properties` or Codemagic `CM_KEYSTORE_*` / `ANDROID_KEYSTORE_*` variables. Release tasks fail with a clear message when signing or `google-services.json` is missing. |
| Firebase Cloud Messaging code | PASS (source), OWNER ACTION REQUIRED | `firebase-messaging:25.0.1`, `LiveScoreMessagingService`, conditional Google Services plugin and manifest entry exist. The owner must add `google-services.json` and Render FCM service-account credentials. |
| Notification permission | PASS (source), NOT VERIFIED (device) | `POST_NOTIFICATIONS` is declared and requested through `LiveActivityPlugin` / `@capacitor/push-notifications`. |
| Android Live Updates | PASS (source), NOT VERIFIED (device) | Android 16+ ongoing notification requests promotion with BOTH the documented `android.requestPromotedOngoing` extra and the API 36.1+ setter (by reflection), plus short critical text. Older versions show a silent ongoing notification. |
| Ongoing live notification | PASS (source), NOT VERIFIED (device) | Silent channel, `setOnlyAlertOnce(true)`, ongoing flag, stale warning, final-score ending, stable notification ID, new branded monochrome status-bar icon. |
| Android notification deep links | PASS (source), NOT VERIFIED (device) | Notification tap opens the game path through `MainActivity`; pending links survive cold start; native allowlist hardened to reject path traversal and unknown routes. |
| Hardware / gesture back | PASS (source), NOT VERIFIED (device) | `MainActivity` uses `OnBackPressedDispatcher` with `OnBackPressedCallback`: WebView history first, Today for cold deep links, then system Back. Manifest opts into predictive back. |
| Edge-to-edge and safe areas | PASS (source), NOT VERIFIED (device) | `EdgeToEdge.enable(this)` matches the Capacitor 9 template; Capacitor `SystemBars` supplies insets and the web app uses `viewport-fit=cover` plus safe-area padding. |
| Background audio and media controls | PASS (source), NOT VERIFIED (device) | Native audio plugin declares a Media3 `MediaSessionService` with `mediaPlayback` foreground type; notification, lock-screen and headset controls come from Media3; plugin handles audio focus, becoming-noisy and output changes. |
| Bluetooth and headphone controls | PASS (source), NOT VERIFIED (device) | Media button receiver and MediaSession are declared by the audio plugin. Physical Bluetooth/headset checks are required. |
| Native full-screen video | PASS (source), NOT VERIFIED (device) | `@capgo/capacitor-youtube-player` opens `YoutubePlayerActivity` with fullscreen/immersive playback and orientation config changes. It is a dedicated native full-screen player activity hosting the YouTube IFrame, not ExoPlayer. |
| TalkBack / system text scaling | PASS (browser/automated for web UI), NOT VERIFIED (device) | Web UI has accessible names, 44 px targets and scalable root text. Native TalkBack and Android font-size behavior need a real device. |
| Lifecycle and resumption | PASS (source), NOT VERIFIED (device) | Capacitor `BridgeActivity` forwards start/resume/pause/stop/destroy; audio runs in a foreground service; live notification state and pending links persist in `SharedPreferences`. |
| Merged manifest permission review | PASS (source), NOT VERIFIED (merged build) | Expected merged permissions: `INTERNET`, `POST_NOTIFICATIONS`, `POST_PROMOTED_NOTIFICATIONS`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `MODIFY_AUDIO_SETTINGS`. No location, contacts, camera, microphone, advertising ID or backup permissions are added by app source. Verify the merged manifest in CI before upload. |
| Native unit tests | ADDED, NOT VERIFIED (not run here) | `LiveActivityNotificationServiceTest` covers deep-link allowlist and notification IDs. This environment has no Java or Android SDK, so Gradle compilation and tests were not run locally. |

## 2. Changes made in this audit

- `android/app/build.gradle`
  - Reads release signing values from `android/key.properties` (ignored by
    Git) or environment variables `ANDROID_KEYSTORE_PATH`,
    `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`,
    or Codemagic's `CM_KEYSTORE_PATH`, `CM_KEYSTORE_PASSWORD`, `CM_KEY_ALIAS`,
    `CM_KEY_PASSWORD`.
  - Assigns the release signing config to the release build type.
  - Fails `bundleRelease` / `assembleRelease` with a clear message when
    signing is missing or `android/app/google-services.json` is absent.
    Debug APK builds stay available without secrets.
- `android/app/src/main/AndroidManifest.xml`
  - Adds `android:enableOnBackInvokedCallback="true"` for predictive back.
  - Keeps `allowBackup="false"`, data extraction exclusions, Firebase
    Messaging service replacement and `POST_PROMOTED_NOTIFICATIONS`.
- `android/app/src/main/java/com/mobilemaction/app/MainActivity.java`
  - Adds `OnBackPressedDispatcher` handling for hardware Back and predictive
    back. Goes back in WebView history, returns a cold deep link to Today,
    and exits at the app home screen.
- `android/app/src/main/java/com/mobilemaction/app/LiveActivityNotificationService.java`
  - Adds the `android.requestPromotedOngoing` extras key for Android 16.0+
    in addition to the API 36.1+ reflection setter.
  - Uses the app's own monochrome score notification icon.
  - Tightens the native pending-link allowlist to known app routes and
    rejects external links, fragments, backslashes and `..` traversal.
- `android/app/src/main/res/drawable/ic_stat_maction.xml`
  - Adds a white monochrome status-bar scoreboard icon.
- `android/app/src/test/java/com/mobilemaction/app/LiveActivityNotificationServiceTest.java`
  - Adds JUnit checks for deep links and stable notification IDs.

## 3. Platform behavior and limits

- **Android 16 Live Updates:** promotion is requested only for active live
  games. Android decides whether to promote the notification; users can
  dismiss or demote it. If promotion is unavailable, the same silent ongoing
  notification remains. Android 15 and older show only the standard ongoing
  notification. No fake Live Update controls are shown.
- **Permission denied or revoked:** `LiveActivityPlugin.start` rejects with a
  clear message; `post()` catches `SecurityException` if permission is
  revoked later. Standard notification controls follow the existing push
  permission state.
- **No team logos in the ongoing notification:** the notification uses the
  standard `BigTextStyle` and school names. Custom `RemoteViews` are
  intentionally not used because Android 16 promotion forbids custom content
  views and they are unreliable across OEMs. This is a known parity gap, not
  a broken control.
- **Background limits:** FCM data delivery is subject to Doze, OEM battery
  management, network availability and Render's free plan sleeping. Real-time
  delivery is not guaranteed. The server sends updates only when it has newer
  verified data and remains awake.
- **16 KB page size:** the app adds no native `.so` libraries of its own;
  Capacitor and its Java/Kotlin plugins do not ship app native libraries.
  Verify the final App Bundle with Play Console's 16 KB page-size check before
  each upload.
- **Play test requirement:** personal Play developer accounts created after
  November 13, 2023 must run a closed test with at least 12 testers opted in
  continuously for 14 days before applying for production access. Confirm
  the current rule in Play Console for the owner's account type.

## 4. Owner actions for Google Play

1. **Firebase:** create or open the Firebase project, add the Android app with
   package `com.mobilemaction.app`, and download `google-services.json`.
   Encode it as base64 and store the output as the Codemagic secret variable
   `GOOGLE_SERVICES_JSON_BASE64` (exact name used by the workflow); never
   commit the file or the secret. Create a Firebase service account for FCM
   HTTP v1 and set `FCM_SERVICE_ACCOUNT_JSON` (or `FCM_SERVICE_ACCOUNT_FILE`)
   in Render.
2. **Upload keystore:** create a dedicated upload keystore outside the
   repository. Store the keystore and passwords in a password manager and in
   Codemagic under the keystore reference `mobile-maction-upload` (the exact
   reference used by `codemagic.yaml`). Do not use a debug key for Play
   uploads.
3. **Play Console:** create the app with package `com.mobilemaction.app`,
   enable Play App Signing (Google manages the app signing key; the upload key
   signs each AAB), and complete the app content, Data Safety, content rating,
   support email and privacy URL forms.
4. **Testing track:** upload a signed AAB to Internal testing first, then
   Closed testing. If the account is a new personal account, keep at least 12
   testers opted in for 14 continuous days before requesting production
   access.
5. **Physical device tests:** run the checklist below on at least one Android
   16+ device and one older supported Android device.

## 5. Physical-device testing checklist

- [ ] Fresh install opens Today and the production API responds.
- [ ] Notification permission prompt appears on Android 13+; denying shows a
      clear message and no live tracking starts.
- [ ] Standard game alert arrives with the app open, backgrounded and closed;
      tapping opens the correct game.
- [ ] Follow Live starts an ongoing notification; updates arrive while the app
      is backgrounded and when reopened.
- [ ] Android 16.0 and 16.1+ devices: promoted Live Update appears when the
      system allows it; fallback ongoing notification works when denied.
- [ ] Final, canceled and abandoned games stop tracking; manual Stop removes
      the notification and server row.
- [ ] Lock-screen and notification controls play/pause audio; Bluetooth and
      wired headset play/pause work; unplugging headphones pauses playback.
- [ ] Incoming call or another audio app pauses playback and the app reports
      the pause.
- [ ] Full-screen highlights open in landscape and portrait; closing returns
      to the same screen and audio does not overlap video.
- [ ] Hardware Back and gesture Back navigate within the app, return cold
      links to Today, and exit only from Today.
- [ ] Edge-to-edge layout keeps the header below the status bar/cutout and the
      bottom bar above the gesture bar in portrait and landscape.
- [ ] TalkBack reads buttons, tabs, scores and cards; system font scale 130%+
      does not clip controls.
- [ ] Minimize, lock, resume and force-stop/relaunch preserve favorites, tabs,
      notification preferences, podcast progress and active live tracking.

## 6. Not verified in this audit

- No Java, Gradle or Android SDK is available in this workspace. Native
  compilation, the JUnit test, merged manifest output and a signed AAB were
  not run locally here.
- After push, GitHub Actions run 53238105677 on commit `962a209` passed the
  Android debug job: `testDebugUnitTest assembleDebug`, merged manifest backup
  check and debug APK upload. This is an unsigned debug APK, not the signed
  AAB; Codemagic `android-play-beta` and Play upload remain unverified.
- No physical Android device, FCM credentials, Play Console account, upload
  keystore or Codemagic Android run was available.
- The existing GitHub Actions debug APK build and the new Codemagic Android
  release workflow must be run after the owner adds secure signing and
  Firebase files.
