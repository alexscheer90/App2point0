# Device security checks

The iPhone and Android apps run basic checks at launch for signs of a
jailbreak, root access and an attached debugger. When a check fails, the app
sends one flag to the server with the time and a random app device ID. When
all checks pass, nothing is sent. The website does not run these checks.

A flag is an indicator for review, not proof of misuse. It does not block the
app or change what the reader sees. Rooted phones are normal for some readers.
The checks stop casual tampering, not an expert: the app's code is inside the
app package and can always be read.

## What runs

- `client/src/lib/securityChecks.ts` runs once at app launch on iOS and
  Android. It calls the native `SecurityChecks` plugin, and sends a flag only
  for the checks that fail.
- Android: `android/app/src/main/java/com/mobilemaction/app/SecurityChecksPlugin.java`
  checks for common `su` and root manager paths, a `su` program in a `PATH`
  folder, and `Debug.isDebuggerConnected()` / `Debug.waitingForDebugger()`.
  It is registered in `MainActivity.onCreate` before `super.onCreate`.
- iOS: `ios/App/App/SecurityChecksPlugin.swift` checks for common jailbreak
  files, jailbreak app URL schemes (`cydia`, `sileo`, `zbra`, `undecimus`),
  writing outside the app sandbox, and a traced process with `sysctl`
  (`P_TRACED`). The whole jailbreak check is compiled out in simulator builds,
  because the simulator runs on a Mac where files such as `/bin/bash` exist.
  Only the debugger check runs in the simulator. The plugin is registered by
  `AppBridgeViewController` in `CapacitorView.swift` and listed in the Xcode
  project. The URL schemes are declared in `Info.plist`.
- Both native plugins also report `debugBuild`: true for a debug or
  development build (Android `FLAG_DEBUGGABLE`, iOS `#if DEBUG`), false for a
  release build. The server keeps debug reports apart from release reports.

## Flag format

`POST /api/security/flags` accepts:

```json
{
  "deviceId": "random-app-id",
  "platform": "ios",
  "appVersion": "1.0.0",
  "debugBuild": false,
  "findings": [
    { "check": "jailbreak", "detectedAt": "2026-12-21T18:00:00.000Z" }
  ]
}
```

- `deviceId` is a random ID the app creates with `crypto.randomUUID()` and
  keeps in local storage (`mac-device-id-v1`). It is not a phone, hardware or
  advertising ID. Clearing app data or reinstalling makes a new ID.
- `platform` is `ios` or `android`.
- `debugBuild` (optional) marks a debug or development build. Missing means a
  release build.
- `check` is `jailbreak`, `root` or `debugger`. Each check may appear once.
- `detectedAt` is the time the app ran the check. The server keeps it only
  when it is real and not more than five minutes in the future; otherwise it
  stores the time it received the flag.

## Duplicate reports and retry

- The app remembers when it last sent each failed check
  (`mac-security-sent-v1` in local storage) and does not send the same check
  again for 24 hours.
- The server also ignores a repeat of the same check from the same device and
  platform inside 24 hours. Such a request answers `200` with
  `{ "ok": true, "ids": [], "duplicate": true, "receivedAt": "..." }`. A
  request with at least one new finding answers `201` with the saved ids.
  This keeps a launch loop from flooding the table.
- If a flag cannot reach the server (network error, `429` or a `5xx` answer),
  the app keeps it in a small outbox in local storage
  (`mac-security-outbox-v1`). It tries again on the next launch and when the
  `online` event fires. A `4xx` answer other than `429` drops the flag, since
  sending it again cannot help. The outbox is never sent when all checks pass.
- Nothing in this path blocks the app or changes what the reader sees.

## Server

- `server/routes/security.ts` validates the body, saves the flag and writes a
  `[security-flag]` line to the server log with the platform, checks, app
  version, build type and time. The log line holds no device ID; the admin
  list does.
- `server/services/securityFlagStore.ts` stores one row per failed check in
  the `security_flags` table of `data/mobile-maction.sqlite`. Each row holds
  the random app device ID, platform, check, app version, debug flag,
  detected time and received time. When the database is not available, recent
  flags stay in memory only.
- Expired flags (older than 30 days) are hidden from every read at once. A
  maintenance task runs at server start and every six hours to delete expired
  rows and cap the table at 20,000 rows, out of the request path. The cap
  limit is intentionally high; duplicate suppression keeps normal use small.
- `GET /api/security/flags` returns recent flags and a count summary for an
  admin. It uses `IMPORT_API_KEY` with `x-import-key` or a Bearer token, the
  same as the import routes. In production it returns 404 when no key is set;
  in local development it is open when no key is set. Each flag includes
  `debugBuild`; the summary holds `total`, `devices`, `lastFlagAt`,
  `production` (release builds) and `debug` (development builds).
- `GET /api/status` intentionally does not include `securityFlags` counts or
  any security data. Public status output holds no security identifiers or
  totals; the admin `/api/security/flags` route and the admin diagnostics view
  are the only places that show them.
- `server/routes.ts` mounts the routes at `/api/security` with a rate limit of
  30 requests per minute per caller.
- The request logger in `server/index.ts` never writes the response body of
  `/api/security` routes to the log. It still logs method, path, status and
  time. Request bodies are not logged for any route.

## Backups and retention

The durable store takes a daily backup with `VACUUM INTO` and keeps the last
seven copies (`data/backups`). Before a backup is written,
`server/lib/sqliteDb.ts` deletes security flags older than 30 days, so an
expired flag cannot be copied into a new backup. Because backups are kept
seven deep, an expired flag can remain at most about seven more days inside a
backup taken just before it expired. Delete old files in `data/backups` to
remove them sooner.

## Development and release reports

Debug runs fail the debugger check and send a flag, as described under "Test
on a device". Such reports carry `debugBuild: true`, so they do not mix with
release reports:

- `GET /api/security/flags` returns every row with its `debugBuild` value.
- `GET /api/security/flags` shows `production` and `debug` counts beside
  `total`, `devices` and `lastFlagAt`. The public `/api/status` route does not
  return security flags, and the smoke test fails if `securityFlags` appears.

Point test builds at a test server when possible. The server does not block
debug builds.

## Device attestation (assessment)

The current flags are unsigned hints: anyone who can call the endpoint can
send a flag for any random device ID. They are useful to spot casual
tampering, not to prove who used the app. If authenticated device reports
become necessary, these are the standard options:

- **Android: Google Play Integrity API.** The app requests an integrity token
  for an action such as "security flag"; the server verifies the token with
  Google. It needs a Play Console account, Play App Signing and a Google Cloud
  project. Verdicts are stronger for apps installed from Play.
- **iOS: Apple App Attest (with DeviceCheck).** The app generates a key in the
  Secure Enclave and attests it with Apple; the server verifies attestation
  and assertions. It needs a paid Apple Developer account and a server key.
- **Both:** store the attestation key id per app install, verify each report
  on the server, and reject reports without a valid assertion.

This is not implemented now. It adds accounts, keys and platform services, and
the current policy is to flag reports for review without blocking readers.

## Privacy policy

`shared/legal.ts` section 4 ("Device security checks") covers the checks, the
flag contents, the purpose and the 30-day retention. The public `/privacy`
page and the in-app Privacy & Support page both read that file. The policy
text must also name the build type (release or development), the local retry
copy, the 24-hour repeat limit and the 7-day database backups.

## Test on a device

A debug build started with a debugger attached fails the debugger check. On
Xcode that is every Run with the default scheme. On Android Studio that is
**Debug**, not **Run**. Each such launch sends a flag when the app can reach
the server; the flag is marked as a debug-build report. To test a clean
launch, use a Release build or a debug build with no debugger attached, on a
phone or emulator with no root or jailbreak.

The app sends flags only to the address set at build time, and it needs
HTTPS: Android blocks cleartext HTTP by default and iOS App Transport
Security blocks it too. Use your test or production server:

```bash
VITE_API_BASE_URL=https://mobile-maction-api.onrender.com npm run cap:sync
```

### Android

1. Install Android Studio with the Android SDK for API 37. Connect a phone
   (Android 8.0 or newer) or start an emulator.
2. Run `npm run cap:android` and wait for Gradle sync to finish.
3. Pick the `app` configuration and a device. Click **Debug** (the bug icon)
   to attach the debugger. The app starts, the debugger check fails and the
   app sends a `debugger` flag marked `debugBuild: true`.
4. Look for `[security-flag] platform=android checks=debugger` in the server
   log, then open `GET /api/security/flags` (admin key) to see the flag. The
   public `/api/status` route does not show security flags.
5. For a clean run, click **Run** (no debugger attached) on a stock phone or
   emulator, or install a release build from **Build > Generate Signed App
   Bundle / APK**. No flag is sent and the counts stay the same.
6. To test the root check, start an emulator image without Google Play (for
   example a Google APIs image), then run:
   `adb root` and `adb shell mkdir -p /data/adb/magisk`. Start the app again.
   It sees the Magisk folder and sends a `root` flag. Remove the folder
   (`adb shell rm -rf /data/adb/magisk`) and the flag stops. If you test
   again inside 24 hours, the app and the server skip the repeat; clear the
   app's data or wait for the window to pass.

### iOS

1. On a Mac with Xcode 26, run `npm run cap:ios`. Select the `App` scheme and
   an iPhone simulator or a connected iPhone. For a real iPhone, pick your
   Team under Signing & Capabilities.
2. Click **Run**. Xcode attaches its debugger, so the debugger check fails and
   the app sends a `debugger` flag marked `debugBuild: true`. Look for
   `[security-flag] platform=ios checks=debugger` in the server log.
3. For a clean run, open **Product > Scheme > Edit Scheme > Run**, set
   **Build Configuration** to **Release**, and click **Run** again. No flag
   is sent. A simulator has no jailbreak signs, so it only checks for a
   debugger.
4. The jailbreak check runs only on a real jailbroken iPhone. On a stock
   iPhone it never fails.

## Automated checks

`scripts/verify-security.ts` covers the flag store and endpoints (validation,
duplicate suppression, build type, admin access, retention, maintenance and
backups) and the client outbox and dedupe helpers. Run it with
`npx tsx scripts/verify-security.ts`. The native plugins are not compiled by
this script.
