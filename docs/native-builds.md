# Native app builds (GitHub Actions)

`.github/workflows/native-builds.yml` builds both phone shells on every push
to `main`, on every pull request and on manual runs. It uses Node 24 and Java
21 (Temurin).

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
  exists, packs it with `ditto` into `ios-simulator-app.zip` and uploads it.
  A missing app fails the step and the upload.

## Build types and the API address

| Build type | API address | How |
| --- | --- | --- |
| Compilation-only CI build | `https://example.invalid` | Default on push and pull request. Proves the code compiles; the app cannot reach an API. |
| Functional test build | A public testing or production API URL | Run the workflow by hand (`workflow_dispatch`) and set `api_base_url`. |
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

## Last verified run

- Run: https://github.com/alexscheer90/App2point0/actions/runs/51493577027
  (commit `6c80a0a`, December 24, 2026). Both jobs passed on the first try.
- Android: SDK Platform `android-37.0` and Build-Tools `37.0.0` installed;
  Gradle 9.8.2, Android Gradle Plugin 9.4.1 and Capacitor CLI 9.2.0 used
  with Java 21 and Node 24. `BUILD SUCCESSFUL`; `app-debug.apk` was 22.3 MB
  and holds the web files, manifest and dex files.
- iOS: Xcode 26.6, Simulator SDK 26.5. `BUILD SUCCEEDED`; `App.app`
  (`com.mobilemaction.app`, version 1.0) was packed into a 15.4 MB zip.
- The web CI workflow (typecheck, data check, service checks, build and smoke
test) also passed on the same commit.
- Note: `sdkmanager` prints a deprecation warning ("Use Android CLI
  instead") but still installs and verifies the packages. The runner also
  prints a Node 20 deprecation warning for `actions/checkout@v4`,
  `actions/setup-node@v4` and `actions/setup-java@v4`; the jobs run them on
  Node 24 and pass.
