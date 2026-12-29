# App update pop-up

A phone build keeps its own copy of the app files until the reader installs a
newer build from the App Store or Google Play. The app checks the server at
launch and shows an update pop-up when its installed version is older than the
newest version.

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

1. Raise `package.json` `version` for the new build (and the native version
   numbers as described in `docs/release-process.md`).
2. Deploy the server so `/api/app-version` serves the new version, or set
   `APP_LATEST_VERSION` in the host environment.
3. To force the update, set `APP_MIN_VERSION` to that version.
4. After the new build is public, old installs show the pop-up on their next
   launch.

Store links:

- iOS: `https://apps.apple.com/app/id6463467308` (App Store ID `6463467308`)
- Android: `https://play.google.com/store/apps/details?id=com.mobilemaction.app`

The Android button opens the Google Play page. Until the app is published on
Google Play, that page is not live, so Android testers still install new builds
directly.
