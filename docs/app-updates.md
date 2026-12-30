# App update notice

A phone build keeps its own copy of the app files until the reader installs a
newer build from TestFlight, Google Play testing, the App Store or Google Play.
The app checks the server at launch and when it returns to the foreground after
15 minutes or more, and shows a notice only when the server says a newer build
is actually available for that platform and audience.

## One version source

`package.json` `version` is the only place to change the app version. The
current version is `2.0.2` on the web app, server, iOS and Android.

- The web app gets it as `__APP_VERSION__` at build time (`vite.config.ts`).
  `__APP_BUILD__` comes from `VITE_APP_BUILD` when a numeric build is set.
- The server reads the same `package.json` `version` for `/api/health` and as
  `serverVersion` in `/api/app-version`. It is **not** used as the version to
  install.
- `scripts/sync-app-version.ts` (`npm run sync:version`) writes the same value
  into iOS `MARKETING_VERSION` (`ios/App/App.xcodeproj/project.pbxproj`) and
  Android `versionName` (`android/app/build.gradle`). `npm run check:version`
  fails when a native project has a different version. Build numbers
  (`CURRENT_PROJECT_VERSION` on iOS, `versionCode` on Android) are separate and
  increase for each upload.

Do not edit `MARKETING_VERSION` or `versionName` by hand.

## Request fields

`GET /api/app-version` accepts:

- `channel=beta`: the request comes from an app build that knows about beta
  rules. Requests without this parameter are treated as legacy builds.
- `platform=ios|android|web`: the installed platform.
- `version=<current version>` and `build=<current build>`: optional installed
  values used by the client for comparison.

The client sends `?channel=beta&platform=<platform>&version=<installed>&build=<installed build>`.

## Audience and distribution rules

The server returns `distribution` as one of `testflight`, `play-testing`,
`public`, `web` or `beta` (legacy/unspecified beta request).

### Beta rules (default)

Beta is the default and stays on until `APP_PUBLIC_STORE=true` is set on the
server. In beta:

- `GET /api/app-version?channel=beta&platform=ios` returns
  `distribution: "testflight"`; Android returns `"play-testing"`; web returns
  `"web"`. A beta request with no platform returns `"beta"`.
- `testerVersion` comes from `APP_TESTER_VERSION`, and `testerBuild` from
  `APP_TESTER_BUILD`. `latestVersion` equals `testerVersion` only for iOS and
  Android tester requests when a valid tester version is set.
- `minVersion: null`, `minBuild: null`, `mandatoryUpdatesEnabled: false`.
  Forced updates are always off during beta.
- `iosUrl: null`, `androidUrl: null`: no beta tester ever receives a public
  store link.
- `testerUrl` is an invite for the matching platform only. iOS accepts an
  HTTPS `testflight.apple.com` URL from `APP_TESTFLIGHT_URL`. Android accepts an
  HTTPS `play.google.com/apps/testing/...` URL from `APP_PLAY_TESTING_URL`.
  Public store URLs, other hosts, non-default ports and credentials are
  rejected.
- A web beta request gets no phone-style notice (`latestVersion: null`,
  `testerUrl: null`) because the web app updates on deploy.
- `GET /api/app-version` without `channel=beta` is a legacy request from an
  older build. It gets `latestVersion: null` during beta, so an old TestFlight
  build cannot open an unavailable public App Store page.
- `APP_TESTER_VERSION` is normally left empty during beta because TestFlight
  and Play testing notify testers about new builds themselves.
- Build numbers can trigger an optional notice when the marketing version is
  equal and the installed build is older than the offered tester build. Beta
  never forces an update even when `minBuild` is supplied.

### Public store rules

Set `APP_PUBLIC_STORE=true` on the server only after the app is live in the
public stores. Then:

- `latestVersion` comes from `APP_LATEST_VERSION` and defaults to `null` when
  unset. `latestBuild` comes from `APP_LATEST_BUILD` when it is a positive whole
  number. The server `package.json` version is never the default install
  target.
- `minVersion` comes from `APP_MIN_VERSION`. It is ignored when it is above
  `APP_LATEST_VERSION` or when no latest version is set.
- `minBuild` comes from `APP_MIN_BUILD`. It applies only when `minVersion`
  equals `latestVersion` and `minBuild` is not above `latestBuild`.
- `mandatoryUpdatesEnabled` is true only when a valid minimum version is in
  effect. Installations below the minimum version (or below the minimum build
  on the same version) see **Your app needs an update** without **Not now**.
- `iosUrl` is `https://apps.apple.com/app/id6463467308` for iOS and
  `androidUrl` is
  `https://play.google.com/store/apps/details?id=com.mobilemaction.app` for
  Android. A platform-specific request gets only its platform's store link.
  Web requests get no store links and never force an update; the button says
  **Refresh** and reloads the page.

| Variable | Meaning | Default |
| --- | --- | --- |
| `APP_PUBLIC_STORE` | Set `true` to turn on public store rules. | Off (beta rules) |
| `APP_TESTER_VERSION` | Beta version offered to clients that send `channel=beta`. | Empty (no notice) |
| `APP_TESTER_BUILD` | Beta build number offered with `APP_TESTER_VERSION`. | Empty (version only) |
| `APP_TESTFLIGHT_URL` | TestFlight public invite link (`https://testflight.apple.com/...`). | Empty |
| `APP_PLAY_TESTING_URL` | Google Play testing opt-in link (`https://play.google.com/apps/testing/...`). | Empty |
| `APP_LATEST_VERSION` | Public store version. Read only when `APP_PUBLIC_STORE=true`. | Empty (no notice) |
| `APP_LATEST_BUILD` | Public store build number. | Empty |
| `APP_MIN_VERSION` | Oldest version that may still run. Ignored above latest. | Empty (no mandatory update) |
| `APP_MIN_BUILD` | Oldest build on the same version that may still run. | Empty |
| `APP_UPDATE_MESSAGE` | Notice text. | Platform-neutral beta or public default |

## Failure behaviour

- If `/api/app-version` is slow or unavailable, the check retries a few times
  and then gets out of the way. It never blocks launch or locks a reader out.
- A `dev` build never shows the notice.
- The recheck on returning to the foreground runs at most once every 15 minutes
  and does not interrupt an update prompt already on screen.

## Release checklist

1. Raise `package.json` `version` only, for example
   `npm version 2.0.2 --no-git-tag-version --ignore-scripts`.
2. Run `npm run sync:version` and commit `package.json`, `package-lock.json`,
   `android/app/build.gradle` and `ios/App/App.xcodeproj/project.pbxproj`.
   `npm run check:version` must pass.
3. Build and upload the TestFlight or Google Play testing build. Codemagic
   increments the iOS build number from the latest App Store Connect
   TestFlight build, with the Codemagic build number as a fallback.
4. During beta, leave `APP_LATEST_VERSION`, `APP_TESTER_VERSION` and
   `APP_MIN_VERSION` unset. TestFlight and Play testing notify testers
   themselves. Do not set `APP_PUBLIC_STORE=true` before public release.
5. When a public release exists, set `APP_PUBLIC_STORE=true` and
   `APP_LATEST_VERSION` to that store version. Set `APP_MIN_VERSION` (and
   `APP_MIN_BUILD` only with `APP_LATEST_BUILD`) only when an older install
   really cannot run.

`scripts/verify-app-update.ts` and `scripts/verify-release-readiness.ts` check
these rules and run in `npm run test:services`.
