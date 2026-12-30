# App update pop-up

A phone build keeps its own copy of the app files until the reader installs a
newer build from the App Store or Google Play. The app checks the server at
launch and shows an update pop-up when its installed version is older than the
newest version.

## One version source

`package.json` `version` is the only place to change the app version. The
current version is `2.0.1` on the web app, server, iOS and Android.

- The web app gets it as `__APP_VERSION__` at build time (`vite.config.ts`).
  This is the installed version the update check compares and the version shown
  in Settings.
- The server reads the same `package.json` `version` for `/api/app-version`
  (the default newest version) and `/api/health`.
- `scripts/sync-app-version.ts` (`npm run sync:version`) writes the same value
  into the iOS `MARKETING_VERSION` (`ios/App/App.xcodeproj/project.pbxproj`) and
  the Android `versionName` (`android/app/build.gradle`). `npm run build:web`
  runs it, so local, CI and Codemagic phone builds use it before `cap sync`.
  `npm run check:version` (and `npm run test:services`) fails when a native
  project has a different version.

Do not edit `MARKETING_VERSION` or `versionName` by hand.

## How it works

- `GET /api/app-version` returns the newest version, an optional minimum
  version, the pop-up text, and the store links
  (`shared/appUpdate.ts`, route in `server/routes.ts`).
- `client/src/components/UpdateDialog.tsx` compares the installed version
  (`__APP_VERSION__`, from `package.json`) with the notice.
- If the installed version is older, the app shows **Update available** with
  **Update now** (opens the App Store on iOS or Google Play on Android) and
  **Not now**. On the website, the button says **Refresh** and reloads the page.
- If the installed version is older than `minVersion`, the pop-up says **Your
  app needs an update** and has no **Not now** button.
- A failed check never blocks the app. A `dev` build never shows the pop-up.

## Changing the newest version

The defaults come from `package.json` (`version`), which is also the version
shown in Settings and sent by the app. Set these environment variables on the
server host (for example, Render) to change the notice without a new server
deploy:

| Variable | Meaning | Default |
| --- | --- | --- |
| `APP_LATEST_VERSION` | Newest version in the stores. | Server `package.json` version |
| `APP_MIN_VERSION` | Oldest version that may still run. Older builds must update. Leave empty for a dismissible prompt. | Empty (prompt can be dismissed) |
| `APP_UPDATE_MESSAGE` | Pop-up text. | "A new version of Mobile #MACtion is ready. Update your app to keep using it." |

## Release checklist

1. Raise `package.json` `version` only, for example
   `npm version 2.0.2 --no-git-tag-version`.
2. Run `npm run sync:version` (or `npm run build:web`, which runs it) and commit
   `package.json`, `package-lock.json`, `android/app/build.gradle` and
   `ios/App/App.xcodeproj/project.pbxproj`. `npm run check:version` must pass.
3. Build and upload the TestFlight or Google Play build. The build shows the
   same version in the store and reports the same version to the update check.
4. After the new build is available in TestFlight or the store, make sure the
   server reports the new version: deploy the server, or set
   `APP_LATEST_VERSION` in the host environment. Until then, keep
   `APP_LATEST_VERSION` at the version that is live. Older installs then show
   the pop-up on their next launch.
5. To force the update, set `APP_MIN_VERSION` to that version.

For example, `2.0.1` builds are current now. When `package.json` becomes
`2.0.2` and the server reports `2.0.2`, installed `2.0.1` builds show the
pop-up.

Store links:

- iOS: `https://apps.apple.com/app/id6463467308` (App Store ID `6463467308`)
- Android: `https://play.google.com/store/apps/details?id=com.mobilemaction.app`

The Android button opens the Google Play page. Until the app is published on
Google Play, that page is not live, so Android testers still install new builds
directly.
