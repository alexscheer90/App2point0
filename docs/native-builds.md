# Native app builds (GitHub Actions)

> For the January 2, 2027 native readiness work (version `2.2.0`), including
> the Codemagic `android-play-beta` signed App Bundle workflow, see
> `docs/native-readiness-2027-01-02.md`. The text below records the earlier
> 2.1.1 native build runs.

`.github/workflows/native-builds.yml` builds both phone shells on every push
to `main`, on every pull request and on manual runs. It uses Node 24 and Java
21 (Temurin).

Both apps use version `2.1.1` from `package.json` `version`. `npm run build:web`
runs `scripts/sync-app-version.ts`, which writes that version into the Android
and iOS projects (including the Live Activity widget `Info.plist`) before
`cap sync` and the native build.

Android app: version `2.1.1`, build number `4` (`com.mobilemaction.app`).
iOS app: version `2.1.1`, build number `1` in the Xcode project
(`CSC-POD.MAC-APP-Like-ESPN`) plus the embedded Live Activity widget extension
(`CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget`); Codemagic increments the
build number for each TestFlight upload.

**2.1.1 native build status: PASS for unsigned CI builds; signed Codemagic
build NOT VERIFIED.** GitHub Actions Native app builds run 52887476499 on
code commit `b6e04b3` passed both jobs on December 31, 2026. The unsigned iOS
Simulator app compiles with the embedded `LiveActivityWidgetExtension.appex`;
the downloaded artifact was checked for app and widget bundle IDs, version
`2.1.1`, build `1`, widget extension point `com.apple.widgetkit-extension`,
`NSSupportsLiveActivities = true` and a 3,546,968-byte widget `Assets.car`
that contains the bundled `teamlogolock_*` and `teamlogoisland_*` logo assets.
`App.debug.dylib` contains both `LiveActivityPlugin` and `SecurityChecksPlugin`.
The Android debug APK built (23,855,094 bytes). The signed Codemagic IPA (with
the Apple Distribution certificate and App Store profiles for both bundle
IDs) remains NOT VERIFIED; see
`docs/push-notifications-live-activities-setup.md` and
`docs/v2.1.1-verification-report.md`.

| Job | Runner | Result | Artifact |
| --- | --- | --- | --- |
| `android` | `ubuntu-latest` | Debug APK | `android-debug-apk` (zip with `app-debug.apk`) |
| `ios` | `macos-latest` | Unsigned iPhone Simulator app | `ios-simulator-app` (zip with `App.app`) |

## Android

- `android-actions/setup-android@v4.0.4` installs the command line tools
  (version 22.0), accepts the SDK licenses and installs `platform-tools`.
- `sdkmanager` then installs `platforms;android-37.0` and
  `build-tools;37.0.0`. API 37 is published with a minor version, so the
  package and the installed folder are `android-37.0`; there is no
  `platforms;android-37` package.
- The workflow checks that
  `$ANDROID_HOME/platforms/android-37.0/android.jar` and
  `$ANDROID_HOME/build-tools/37.0.0/aapt2` exist, then runs `npm ci`,
  `npm run build:web`, `npx cap sync android` and
  `./gradlew assembleDebug --no-daemon --stacktrace`.
- It checks that
  `android/app/build/outputs/apk/debug/app-debug.apk` exists before the upload
  step. A missing APK fails the job and the upload (`if-no-files-found:
  error`).
- Project versions are not changed to force a pass: Gradle wrapper 9.8.2,
  Android Gradle Plugin 9.4.1, Capacitor 9.2.0, `compileSdk` / `targetSdk`
  37, `minSdk` 26.

## iOS

- Runs on `macos-latest` with Xcode 26.6 (the runner default on
  December 24, 2026). The Xcode version is printed in the job log and added
  to the run summary.
- `npm ci`, `npm run build:web` and `npx cap sync ios` prepare the web files.
- `xcodebuild` builds the `App` scheme for `iphonesimulator` with
  `CODE_SIGNING_ALLOWED=NO`. A simulator build needs no Apple signing
  certificate or provisioning profile.
- The workflow checks that
  `$RUNNER_TEMP/AppDerivedData/Build/Products/Debug-iphonesimulator/App.app`
  exists, then verifies the embedded `PlugIns/LiveActivityWidgetExtension.appex`:
  widget bundle ID, version matching `package.json`, build matching the app,
  extension point `com.apple.widgetkit-extension`, app
  `NSSupportsLiveActivities = true` and widget `Assets.car`. It packs the app
  with `ditto` into `ios-simulator-app.zip` and uploads it. A missing app or
  failed widget check fails the job and the upload.

## Build types and the API address

| Build type | API address | How |
| --- | --- | --- |
| CI build (default) | `https://mobile-maction-api.onrender.com` | Default on push and pull request. Compiles with the production Render API. |
| Custom test build | A public testing API URL | Run the workflow by hand (`workflow_dispatch`) and set `api_base_url`. |
| Signed release build | Production API URL | Not part of this workflow. Needs a keystore for Android, an Apple distribution certificate and profile for iOS, and signing secrets in GitHub. Use the Android and iOS release flows in Android Studio and Xcode. |

The API base URL is compiled into the app, so it is not a secret. Never put
private keys, administrative keys, passwords or tokens in it, in the
workflow or in the repository. The workflow rejects a URL that does not start
with `https://` or one that contains `@` (user credentials).

Artifacts are on the workflow run page under **Artifacts**:
`https://github.com/alexscheer90/App2point0/actions/workflows/native-builds.yml`.
They are kept for 90 days (GitHub's default). The `android-debug-apk`
artifact contains `app-debug.apk`. The `ios-simulator-app` artifact contains
`ios-simulator-app.zip`; unzip it to get `App.app` (GitHub wraps every upload
in its own zip file).

The signed iOS TestFlight build is made in Codemagic (`ios-testflight` in
`codemagic.yaml`). It resolves the next build number before the web build,
embeds and verifies the build marker, checks the signed IPA's `CFBundleVersion`
and uploads to TestFlight. For 2.1.1 it targets internal TestFlight only and
does not add the build to the external `MAC Chat` group. See
`docs/release-process.md`, `docs/app-updates.md` and
`docs/push-notifications-live-activities-setup.md`.

## Last verified run (2.1.1)

- Run: https://github.com/alexscheer90/App2point0/actions/runs/52887476499
  (code commit `b6e04b3c7abd60320785c2c81ad8d117abd66611`, version `2.1.1`,
  December 31, 2026). Both jobs passed: `ios` and `android`.
- Android: `assembleDebug` succeeded and uploaded `android-debug-apk`
  (23,855,094-byte `app-debug.apk` when downloaded), with `versionName 2.1.1`
  and `versionCode 4` in source. Physical Android testing is NOT VERIFIED.
- iOS: Xcode built the unsigned iPhone Simulator app with the embedded
  `LiveActivityWidgetExtension`. Downloaded artifact checks: `App.app` bundle
  `CSC-POD.MAC-APP-Like-ESPN`, version `2.1.1`, build `1`,
  `NSSupportsLiveActivities = true`; embedded widget bundle
  `CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget`, version `2.1.1`, build `1`,
  `NSExtensionPointIdentifier = com.apple.widgetkit-extension`, widget
  `Assets.car` 3,546,968 bytes with all bundled team logo assets;
  `App.debug.dylib` contains `LiveActivityPlugin` and `SecurityChecksPlugin`.
  This is an unsigned simulator build; signing, TestFlight upload and physical
  device behavior are NOT VERIFIED.
- GitHub Actions CI run 52887476553 also passed on `b6e04b3` (dependency check,
  generated-data validation, typecheck, service checks, production build and API
  smoke).

## Earlier verified run (2.1.0)

- Run: https://github.com/alexscheer90/App2point0/actions/runs/52846239750
  (release code commit `455fc9c8eaeb0bd69b7ba0f6e904f793740f45d1`, version
  `2.1.0`, December 30, 2026). Both jobs passed.
- Android `versionCode 3`; iOS app and widget version `2.1.0`, build `1` with
  `NSExtensionPointIdentifier = com.apple.widgetkit-extension`. This build
  lacked the `LiveActivityPlugin` bridge registration and bundled widget logos
  that 2.1.1 adds. GitHub Actions CI run 52846239718 also passed on `455fc9c`.

## Earlier verified run (2.0.2)

- Run: https://github.com/alexscheer90/App2point0/actions/runs/52799885417
  (commit `c10b4e2`, version `2.0.2`, December 30, 2026). Both jobs passed.
- Android: SDK Platform `android-37.0`, Build-Tools `37.0.0`, Java 21, Node 24,
  Gradle 9.8.2 and Capacitor 9.2.0. The workflow resolved `versionCode 2` with
  `scripts/native-build-number.ts android-version-code`, set `VITE_APP_BUILD=2`
  before the web build, checked the embedded web build marker in `dist/public`
  and `android/app/src/main/assets/public`, built `app-debug.apk` and uploaded it
  as `android-debug-apk`.
- iOS: Xcode 26.6 built the unsigned iPhone Simulator app. The workflow
  resolved the project build number `1` before the web build, checked the
  embedded web build marker in `dist/public` and `ios/App/App/public`, built
  `App.app`, verified that `CFBundleVersion` equals the resolved build number
  and that the copied web files carry the matching marker, then packed and
  uploaded `ios-simulator-app`.
- Earlier runs 51621549365 on `416e675`, 52676316490 on `71eeaa6` and
  51493577027 on `6c80a0a` also passed both jobs.
- Note: `sdkmanager` prints a deprecation warning ("Use Android CLI
  instead") but still installs and verifies the packages. The runner also
  prints a Node 20 deprecation warning for `actions/checkout@v4`,
  `actions/setup-node@v4` and `actions/setup-java@v4`; the jobs run on Node 24
  and pass. The workflow defaults to the production API
  `https://mobile-maction-api.onrender.com`; a manual run can override it with
  the `workflow_dispatch` input `api_base_url`.
