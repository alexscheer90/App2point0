# App update notice

A phone build keeps its own copy of the app files until the reader installs a
newer build from TestFlight, the App Store or Google Play. The app checks the
server at launch and shows a notice only when the server says a newer version
is actually available to install.

## One version source

`package.json` `version` is the only place to change the app version. The
current version is `2.0.1` on the web app, server, iOS and Android.

- The web app gets it as `__APP_VERSION__` at build time (`vite.config.ts`).
  This is the installed version the update check compares and the version shown
  in Settings.
- The server reads the same `package.json` `version` for `/api/health` and as
  `serverVersion` in `/api/app-version`. It is **not** used as the version to
  install.
- `scripts/sync-app-version.ts` (`npm run sync:version`) writes the same value
  into the iOS `MARKETING_VERSION` (`ios/App/App.xcodeproj/project.pbxproj`) and
  the Android `versionName` (`android/app/build.gradle`). `npm run build:web`
  runs it, so local, CI and Codemagic phone builds use it before `cap sync`.
  `npm run check:version` (and `npm run test:services`) fails when a native
  project has a different version.

Do not edit `MARKETING_VERSION` or `versionName` by hand.

## Beta rules (default)

Beta is the default and stays on until `APP_PUBLIC_STORE=true` is set on the
server. In beta:

- `GET /api/app-version?channel=beta` returns `channel: "beta"`,
  `serverVersion` (the deployed server code version), `testerVersion` (the
  version offered to testers, empty unless `APP_TESTER_VERSION` is set),
  `latestVersion` (same as `testerVersion` for this request), `minVersion: null`,
  `mandatoryUpdatesEnabled: false`, and `iosUrl: null`, `androidUrl: null`.
- `GET /api/app-version` without `channel=beta` is a legacy request from an
  older build. It gets `latestVersion: null` during beta, so an old TestFlight
  build does not show a pop-up that would open an unavailable public App Store
  page.
- TestFlight sends its own update notice for new builds, so
  `APP_TESTER_VERSION` is normally left empty during beta.
- `APP_MIN_VERSION` is ignored. Mandatory updates are disabled throughout beta.
- `client/src/components/UpdateDialog.tsx` sends `?channel=beta&platform=...`.
  In beta it never opens a store link. If a notice is shown, the dialog has one
  **OK** button.
- A failed check never blocks the app. A `dev` build never shows the notice.
- The check retries a sleeping Render server a few times, with no screen banner
  and no effect on launch.

## Public store rules (after release)

Set `APP_PUBLIC_STORE=true` on the server only after the app is live in the
public stores. Then:

- `latestVersion` comes from `APP_LATEST_VERSION` and defaults to `null` when
  it is not set. The server `package.json` version is never the default install
  target.
- `minVersion` comes from `APP_MIN_VERSION`. Older installs see **Your app
  needs an update** with no **Not now** button.
- `iosUrl` is `https://apps.apple.com/app/id6463467308` and `androidUrl` is
  `https://play.google.com/store/apps/details?id=com.mobilemaction.app`.
- On the website the button says **Refresh** and reloads the page.

| Variable | Meaning | Default |
| --- | --- | --- |
| `APP_PUBLIC_STORE` | Set `true` to turn on public store rules. | Off (beta rules) |
| `APP_TESTER_VERSION` | Beta build offered to clients that send `channel=beta`. | Empty (no notice) |
| `APP_LATEST_VERSION` | Public store version. Read only when `APP_PUBLIC_STORE=true`. | Empty (no notice) |
| `APP_MIN_VERSION` | Oldest version that may still run. Read only when `APP_PUBLIC_STORE=true`. | Empty (no mandatory update) |
| `APP_UPDATE_MESSAGE` | Notice text. | Beta: "A new beta build of Mobile #MACtion is ready. Install it from TestFlight." Public: "A new version of Mobile #MACtion is ready. Update your app to keep using it." |

## Release checklist

1. Raise `package.json` `version` only, for example
   `npm version 2.0.2 --no-git-tag-version`.
2. Run `npm run sync:version` (or `npm run build:web`, which runs it) and commit
   `package.json`, `package-lock.json`, `android/app/build.gradle` and
   `ios/App/App.xcodeproj/project.pbxproj`. `npm run check:version` must pass.
3. Build and upload the TestFlight or Google Play build. The Codemagic workflow
   increments the iOS build number from the latest App Store Connect
   TestFlight build, with the Codemagic build number as a fallback.
4. During beta, leave `APP_LATEST_VERSION`, `APP_TESTER_VERSION` and
   `APP_MIN_VERSION` unset. TestFlight notifies testers itself. Do not set
   `APP_PUBLIC_STORE=true` before the app is in the public stores.
5. When a public release exists, set `APP_PUBLIC_STORE=true` and
   `APP_LATEST_VERSION` to that store version. Set `APP_MIN_VERSION` only when
   an older install really cannot run.

`scripts/verify-app-update.ts` and `scripts/verify-release-readiness.ts` check
these rules and run in `npm run test:services`.
