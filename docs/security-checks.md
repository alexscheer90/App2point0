# Device security checks

The iPhone and Android apps run basic checks at launch for signs of a
jailbreak, root access and an attached debugger. When a check fails, the app
sends one flag to the server with the time and a random app device ID. When
all checks pass, nothing is sent. The website does not run these checks.

A flag is a hint for review. It does not block the app or change what the
reader sees. Rooted phones are normal for some readers, so a flag is not proof
of misuse. The checks stop casual tampering, not an expert: the app's code is
inside the app package and can always be read.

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

## Flag format

`POST /api/security/flags` accepts:

```json
{
  "deviceId": "random-app-id",
  "platform": "ios",
  "appVersion": "1.0.0",
  "findings": [
    { "check": "jailbreak", "detectedAt": "2026-12-21T18:00:00.000Z" }
  ]
}
```

- `deviceId` is a random ID the app creates with `crypto.randomUUID()` and
  keeps in local storage (`mac-device-id-v1`). It is not a phone, hardware or
  advertising ID. Clearing app data or reinstalling makes a new ID.
- `platform` is `ios` or `android`.
- `check` is `jailbreak`, `root` or `debugger`. Each check may appear once.
- `detectedAt` is the time the app ran the check. The server keeps it only
  when it is real and not more than five minutes in the future; otherwise it
  stores the time it received the flag.

## Server

- `server/routes/security.ts` validates the body, saves the flag and writes a
  `[security-flag]` line to the server log with the platform, checks, app
  version and time. The log line holds no device ID; the admin list does.
- `server/services/securityFlagStore.ts` stores one row per failed check in
  the `security_flags` table of `data/mobile-maction.sqlite`. Flags older than
  180 days are deleted. When the database is not available, recent flags stay
  in memory only.
- `GET /api/security/flags` returns recent flags and a count summary for an
  admin. It uses `IMPORT_API_KEY` with `x-import-key` or a Bearer token, the
  same as the import routes. In production it returns 404 when no key is set;
  in local development it is open when no key is set.
- `GET /api/status` includes `securityFlags` counts only: `total`, `devices`
  and `lastFlagAt`. It holds no device IDs.
- `server/routes.ts` mounts the routes at `/api/security` with a rate limit of
  30 requests per minute per caller.

## Privacy policy

`shared/legal.ts` section 4 ("Device security checks") covers the checks, the
flag contents, the purpose and the 180-day retention. The public `/privacy`
page and the in-app Privacy & Support page both read that file.

## Test on a device

A debug build started with a debugger attached fails the debugger check. On
Xcode that is every Run with the default scheme. On Android Studio that is
**Debug**, not **Run**. Each such launch sends a flag when the app can reach
the server. To test a clean launch, use a Release build or a debug build with
no debugger attached, on a phone or emulator with no root or jailbreak.

The app sends flags only to the address set at build time, and it needs
HTTPS: Android blocks cleartext HTTP by default and iOS App Transport
Security blocks it too. Use your test or production server:

```bash
VITE_API_BASE_URL=https://your-server.example npm run cap:sync
```

### Android

1. Install Android Studio with the Android SDK for API 37. Connect a phone
   (Android 8.0 or newer) or start an emulator.
2. Run `npm run cap:android` and wait for Gradle sync to finish.
3. Pick the `app` configuration and a device. Click **Debug** (the bug icon)
   to attach the debugger. The app starts, the debugger check fails and the
   app sends a `debugger` flag.
4. Look for `[security-flag] platform=android checks=debugger` in the server
   log, then open `GET /api/security/flags` (or `GET /api/status`) to see the
   flag.
5. For a clean run, click **Run** (no debugger attached) on a stock phone or
   emulator, or install a release build from **Build > Generate Signed App
   Bundle / APK**. No flag is sent and the counts stay the same.
6. To test the root check, start an emulator image without Google Play (for
   example a Google APIs image), then run:
   `adb root` and `adb shell mkdir -p /data/adb/magisk`. Start the app again.
   It sees the Magisk folder and sends a `root` flag. Remove the folder
   (`adb shell rm -rf /data/adb/magisk`) and the flag stops.

### iOS

1. On a Mac with Xcode 26, run `npm run cap:ios`. Select the `App` scheme and
   an iPhone simulator or a connected iPhone. For a real iPhone, pick your
   Team under Signing & Capabilities.
2. Click **Run**. Xcode attaches its debugger, so the debugger check fails and
   the app sends a `debugger` flag. Look for
   `[security-flag] platform=ios checks=debugger` in the server log.
3. For a clean run, open **Product > Scheme > Edit Scheme > Run**, set
   **Build Configuration** to **Release**, and click **Run** again. No flag
   is sent. A simulator has no jailbreak signs, so it only checks for a
   debugger.
4. The jailbreak check runs only on a real jailbroken iPhone. On a stock
   iPhone it never fails.
