# Push notifications and Live Activities: credentials and setup (2.1.1)

This guide covers the owner setup for version 2.1.1 push alerts and native
Live Activities: Apple Developer, Firebase, Render and Codemagic. It is written
for an internal 2.1.1 test build. Do not add the build to the external
**MAC Chat** TestFlight group until internal physical-device testing is
complete and the owner authorizes the rollout.

**Never commit credentials.** Keep `.p8` keys, Firebase service account JSON,
`google-services.json`, `.env` files, signing certificates, provisioning
profiles and keystores out of Git, chat messages, app bundles and build logs.
`.gitignore` ignores these file types; `.env.example` lists variable names with
empty values only.

## What goes where

| Credential or value | Where it is created | Where it is stored | Never put it in |
| --- | --- | --- | --- |
| APNs auth key `.p8`, Key ID, Team ID | Apple Developer portal | Render environment (`APNS_KEY` or `APNS_KEY_FILE`, `APNS_KEY_ID`, `APNS_TEAM_ID`) | Git, the app, Codemagic env vars, logs |
| APNs bundle ID / topic | Fixed value | Render `APNS_BUNDLE_ID=CSC-POD.MAC-APP-Like-ESPN` | n/a (not secret, must match) |
| Apple Distribution certificate | Apple Developer portal | Codemagic code signing identities | Git, the app |
| App Store provisioning profile for `CSC-POD.MAC-APP-Like-ESPN` | Apple Developer portal | Codemagic code signing identities | Git, the app |
| App Store provisioning profile for `CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget` | Apple Developer portal | Codemagic code signing identities | Git, the app |
| Firebase service account JSON | Firebase console | Render `FCM_SERVICE_ACCOUNT_JSON` (single-line JSON) or `FCM_SERVICE_ACCOUNT_FILE` | Git, Codemagic env vars, app bundle |
| `google-services.json` (Android client config) | Firebase console | Android build machine only: `android/app/google-services.json` | Git, web bundle, this repository |
| `VITE_API_BASE_URL` | Public API URL | Codemagic `production` group | n/a (not secret) |
| VAPID keys (Web Push) | Server-generated on first start, or `web-push` CLI | Render environment if set; stored in SQLite if omitted | Git |

Server-side push credentials belong **only** on Render. They are not needed in
the phone build and must not be compiled into the app. `codemagic.yaml` builds
the app; it does not send pushes.

## 1. Apple Developer portal

You need the Account Holder or Admin role (or access to Keys and Profiles).

### 1.1 Note the Team ID

1. Sign in at `https://developer.apple.com/account`.
2. Open **Membership details**.
3. Copy the 10-character **Team ID**. This becomes `APNS_TEAM_ID` on Render.

### 1.2 Enable Push Notifications for the app ID

1. Open **Certificates, Identifiers & Profiles → Identifiers → App IDs**.
2. Select the existing app ID `CSC-POD.MAC-APP-Like-ESPN` (the App Store
   Connect app is **Mobile #MACtion**, Apple ID `6463467308`, SKU `111946`).
3. Under **Capabilities**, enable **Push Notifications** and save.
4. Do **not** add App Groups. This project shares state through the server and
   APNs; it has no App Group.

The app target already has `NSSupportsLiveActivities` and
`NSSupportsLiveActivitiesFrequentUpdates` in `ios/App/App/Info.plist`, the
Push Notifications entitlement for Debug in `ios/App/App/App.entitlements`
(`development`) and for Release in `ios/App/App/App.entitlements.release`
(`production`), and remote notifications in Background Modes. Live Activities
do not need a separate App ID capability; they use the app's push capability
and the activity's own push token. Version 2.1.1 registers
`LiveActivityPlugin()` in `AppBridgeViewController` beside
`SecurityChecksPlugin()` and embeds team logos inside the widget extension's
asset catalog; remote image URLs do not load in Live Activity widgets.

### 1.3 Register the Live Activity widget app ID

1. In **Identifiers**, click **+**, choose **App IDs → App**, then **Continue**.
2. Description: `Mobile MACtion Live Activity`.
3. Bundle ID: select **Explicit** and enter
   `CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget` (this must match
   `PRODUCT_BUNDLE_IDENTIFIER` in `ios/App/App.xcodeproj/project.pbxproj`).
4. No additional capabilities are required for the widget extension. Continue
   and register it.

### 1.4 Create the APNs auth key

1. Open **Keys**, click **+**, and name the key (for example
   `Mobile MACtion Push`).
2. Tick **Apple Push Notifications service (APNs)**, click **Configure**, then
   **Continue** and **Register**.
3. Click **Download**. The file is named `AuthKey_<KEY_ID>.p8` and can be
   downloaded only once. Store it safely outside Git.
4. Copy the 10-character **Key ID** shown on the key page. This becomes
   `APNS_KEY_ID`. Together with the Team ID, one APNs key works for both the
   production and sandbox APNs hosts.

### 1.5 Create App Store provisioning profiles for both targets

The 2.1.1 app contains two signed targets: the app and its widget extension.

1. In **Profiles**, click **+** and choose an **App Store Connect** distribution
   profile (for TestFlight and the App Store).
2. Select the App ID `CSC-POD.MAC-APP-Like-ESPN`, the Apple Distribution
   certificate used by Codemagic, and the same Team, then generate and download
   the profile (for example `Mobile_MACtion_AppStore.mobileprovision`).
3. Repeat for App ID `CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget`
   (for example `Mobile_MACtion_Widget_AppStore.mobileprovision`).
4. Refresh the main profile after enabling Push Notifications in step 1.2 if it
   was created before that change.

Signing note: the Debug configuration uses `ios/App/App/App.entitlements`
(`aps-environment = development`). The Release configuration used for
TestFlight uses `ios/App/App/App.entitlements.release`
(`aps-environment = production`), matching the App Store profile. After
signing, the `ios-testflight` workflow unpacks the IPA and verifies that
`PlugIns/LiveActivityWidgetExtension.appex` is embedded, both bundle IDs and
`application-identifier` values match, the widget's marketing version and
build number match the app, the app has `aps-environment = production`, and
the app and widget signatures are valid. If any check fails, fix the signing
setup before uploading.

## 2. Firebase and Android

### 2.1 Create the Firebase Android app

1. Sign in at `https://console.firebase.google.com` and create (or select) a
   Firebase project for Mobile #MACtion.
2. In **Project settings → General → Your apps**, click **Add app → Android**.
3. Android package name: `com.mobilemaction.app` (the Android application ID).
4. App nickname: `Mobile MACtion Android`. A SHA-1 fingerprint is not required
   for FCM delivery; this app does not use Firebase sign-in.
5. Click **Register app** and download `google-services.json`.

The Android project applies the Google services plugin only when
`android/app/google-services.json` exists. Without it the Gradle build still
compiles, but Firebase is not initialized and Android push and Live Activity
updates do not work.

Place the file at `android/app/google-services.json` on the machine that builds
the Android app. It is ignored by Git. For CI, supply it as an encrypted or
protected secret and write it at build time; never commit it. It is client
configuration, not a server key, but keep it out of the repository as required
by this project's credential policy.

### 2.2 Enable FCM and create the server service account

1. In **Project settings → Cloud Messaging**, confirm the Firebase Cloud
   Messaging API (V1) is enabled.
2. In **Project settings → Service accounts**, click **Generate new private
   key**, confirm, and download the JSON file. This is the server credential
   for sending FCM messages; store it safely and never commit it.
3. Give Render the service account with one of:
   - `FCM_SERVICE_ACCOUNT_JSON`: the full JSON object pasted as one line; or
   - `FCM_SERVICE_ACCOUNT_FILE`: an absolute path on the Render disk, for
     example `/var/data/firebase-service-account.json`.

The server sends Android alerts as FCM notification messages and Android Live
Activity updates as high-priority data messages. On Android 16 (API 36 and
newer) the app promotes its ongoing notification to a Live Update where the
system supports it; older versions show the same live score as an ongoing
notification. `POST_NOTIFICATIONS` and `POST_PROMOTED_NOTIFICATIONS` are
already declared in `AndroidManifest.xml`.

## 3. Render (server)

The production service is `mobile-maction-api` in the Render dashboard. It
runs one Node 24 instance with the persistent disk mounted at `/var/data`.
Keep **one instance**; SQLite holds subscriptions, Live Activities, dedupe
state and delivery history.

Open the service's **Environment** page and add or confirm these values:

| Variable | Value | Notes |
| --- | --- | --- |
| `APNS_KEY` **or** `APNS_KEY_FILE` | `.p8` contents, or an absolute path such as `/var/data/AuthKey_XXXXXXXXXX.p8` | Secret. If the dashboard does not accept multiline text, paste the key with literal `\n` line breaks; the server converts them. |
| `APNS_KEY_ID` | 10-character Key ID from the APNs key page | Required for APNs. |
| `APNS_TEAM_ID` | 10-character Team ID from Membership details | Required for APNs. |
| `APNS_BUNDLE_ID` | `CSC-POD.MAC-APP-Like-ESPN` | Must match the app bundle ID. The server sends Live Activity pushes to `<APNS_BUNDLE_ID>.push-type.liveactivity`. |
| `APNS_PRODUCTION` | `true` | Use `true` for TestFlight and App Store builds. Use `false` only with an Xcode sandbox build. |
| `APNS_HOST` | leave unset | Defaults to `api.push.apple.com` when production, or `api.sandbox.push.apple.com` when `APNS_PRODUCTION=false`. Set only to override the host. |
| `FCM_SERVICE_ACCOUNT_JSON` **or** `FCM_SERVICE_ACCOUNT_FILE` | Service account JSON as one line, or a path on `/var/data` | Required for Android alerts and Android Live Activities. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | optional | Web Push works with no setup: the server generates a key pair on first start and saves it in SQLite. For multi-instance use (not recommended) set the same pair everywhere. |
| `DATA_DB_PATH` | `/var/data/mobile-maction.sqlite` | Existing setting; must stay on the disk. |
| `DATA_BACKUP_DIR` | `/var/data/backups` | Existing setting; backups include the new notification and Live Activity tables. |

If you use `APNS_KEY_FILE` or `FCM_SERVICE_ACCOUNT_FILE`, put the file on the
persistent disk outside version control and restrict access; do not store it in
the repo or in a deploy script. The Render shell and disk snapshot access must
be limited to the owner.

Steps:

1. Add the variables above in **Environment** and save. Render redeploys the
   service automatically. Do not paste secrets into a deploy log or a build
   command.
2. Wait for `GET https://mobile-maction-api.onrender.com/api/health` to return
   `ok: true` and `storage.durable: true` (also shown by `/api/status`).
3. Check `GET https://mobile-maction-api.onrender.com/api/push/config`. It
   should show `"platforms":{"web":true,"android":true,"ios":true}` and a
   `webPushPublicKey`. A `false` value means that platform's credential was not
   read; check the Render logs for "APNs key could not be read" or "FCM service
   account could not be read" without printing the key itself. While `ios` or
   `android` is `false`, the app disables notifications and native Follow Live
   on that platform and explains that the server push service is not
   configured; this is expected until the credentials are added.
4. Credentials are cached per process. After changing any credential, save the
   environment again so Render restarts the service.
5. **Verify persistent storage before push testing.** In Render confirm the
   service has the `maction-data` disk mounted at `/var/data` and
   `DATA_DB_PATH=/var/data/mobile-maction.sqlite`. Compare the `webPushPublicKey`
   from `/api/push/config` before and after a restart/deploy: it must stay the
   same, and the log line "Created web push keys and saved them in the push
   store." should appear only on the very first start. A changing key means
   SQLite is being recreated, which loses subscriptions and Live Activity rows
   on every deploy.

There are no new services or databases to provision. Notification preferences
and alert tokens live in `push_subscriptions`; one-time and per-device delivery
records live in the notification tables; Live Activities use the separate
`live_activities` table with each activity's own APNs or FCM token. All are in
the existing SQLite store and its daily backups. The server watches boards,
sends updates and ends finished or inactive activities from the same process.

## 4. Codemagic (signed iOS build)

The workflow is `ios-testflight` in `codemagic.yaml`. It is started manually.

1. **App Store Connect integration:** in Codemagic, add an integration named
   `Mobile MACtion` using an App Manager API key for the existing app (Apple ID
   `6463467308`, SKU `111946`).
2. **Environment group:** create the group `production` under the app's
   environment variables and add only:
   - `VITE_API_BASE_URL` = `https://mobile-maction-api.onrender.com`
   (no trailing slash, no path, no credentials). The workflow fails if it is a
   different address. Do not add APNs keys or Firebase service accounts to
   Codemagic for server pushes.
3. **Code signing identities:** open the Codemagic app's code signing settings
   and add:
   - the Apple Distribution certificate used for the profiles in step 1.5;
   - the App Store provisioning profile for
     `CSC-POD.MAC-APP-Like-ESPN`;
   - the App Store provisioning profile for
     `CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget`.
   Both profiles must be installed for the team so `xcode-project use-profiles`
   can sign both the app target (`App`) and the embedded widget extension
   (`LiveActivityWidgetExtension`). If Codemagic only picks up the app profile,
   add the widget profile and re-run.
4. **Workflow run:** in Codemagic select branch `main`, choose the workflow
   **iOS Signed Build and TestFlight** (`ios-testflight`) and start it
   manually. It installs dependencies, runs the dependency check, calculates
   the next build number above the latest uploaded TestFlight build, builds
   the web app with `VITE_APP_BUILD`, runs `npx cap sync ios`, signs the app
   and embedded widget extension, runs the signed-IPA checks (widget
   extension point, app `NSSupportsLiveActivities`, widget logo `Assets.car`,
   app/widget bundle IDs, version, build marker, `aps-environment = production`
   and signatures; step 1.5), and uploads the IPA to App Store Connect.
5. **Internal testing only (2.1.1):** the workflow has
   `submit_to_testflight: true` and no `beta_groups`. It does **not** add the
   build to the external **MAC Chat** group, and it does **not** set
   `testFlightInternalTestingOnly`, so the uploaded build stays eligible for
   external testing later. After the upload:
   1. In App Store Connect open **Mobile #MACtion → TestFlight** and wait for
      the build to finish processing.
   2. If App Store Connect shows **Missing Compliance**, open the build and
      complete **Export Compliance** accurately.
   3. Open the **Internal Testing** group, add the 2.1.1 build, and make sure
      the owner and team internal testers are in that group. Do not add the
      build to **MAC Chat** yet.
   4. Leave the existing external **MAC Chat** group and its public invitation
      link unchanged. Do not delete or regenerate them.
6. **Play/Android build:** there is no signed Android workflow in Codemagic.
   Build with Android Studio or Gradle using `android/app/google-services.json`
   on the build machine and follow `docs/release-process.md` for the signed AAB.
   Do not commit the keystore, `key.properties` or `google-services.json`.

### Adding 2.1.1 to external MAC Chat after owner authorization

After internal physical-device testing is complete and the owner explicitly
authorizes the 2.1.1 rollout, either:

- **Manual (keeps the existing group and invitation link):** in App Store
  Connect open **Mobile #MACtion → TestFlight → MAC Chat**, add the processed
  2.1.1 build to the group, and submit it for TestFlight beta review if App
  Store Connect asks. The build was not marked TestFlight Internal Only, so it
  is eligible for this. Do not create a new group or regenerate the link; do
  not expire earlier builds.
- **Automated from Codemagic:** add `beta_groups` under
  `publishing.app_store_connect` in `codemagic.yaml`:
  ```yaml
  beta_groups:
    - MAC Chat
  ```
  Then update the temporary internal-only guard in
  `scripts/verify-release-readiness.ts` (it intentionally fails while
  `beta_groups` is present), commit, and run the workflow.

Never submit the app for public App Store release as part of this rollout
(`submit_to_app_store: false`).

## 5. First internal device checks (before any external rollout)

Use a signed internal TestFlight build on a physical iPhone and an Android
build with `google-services.json` on a physical Android device. Do not claim
push or Live Activity success until each check is seen on hardware. For iOS
Live Activities the server must report `ios: true` in `/api/push/config`
(production does since the 2.1.1 deploy); Android also needs `android: true`
(FCM is not configured yet, so production reports `android: false`). Until the
matching platform is true, the app disables these features on the phone rather
than showing a card that cannot update. If iOS Live Activities are turned off
in iPhone Settings, the app now says so directly.

1. Settings shows the real permission state; enabling asks for OS permission
   and succeeds. On a fresh install alerts are off until enabled. Existing
   2.0.x beta testers keep their game-start behavior, and all 11 new categories
   stay off until the reader turns them on.
2. **Send test alert** on the iPhone delivers an APNs alert with the app in the
   foreground, backgrounded and force-quit. Repeat on Android with FCM.
3. Turn on a new category (for example team news or live scores), pick one
   school/sport, and confirm a matching verified event reaches the device and
   an unrelated one does not.
4. Quiet hours and the frequency setting suppress alerts as configured; the
   master switch stops all new alerts.
5. From **Scores** and **Game Details**, a supported sport shows **Follow Live**.
   Start it on a game in progress: if an error appears, confirm it is not
   "Live tracking is not available in this app build yet" (that was the fixed
   2.1.0 bridge bug). The Lock Screen and Dynamic Island (iPhone) show bundled
   team logos (for teams in the local logo library; otherwise a monogram),
   names, score, period, clock where provided and overtime. Confirm the
   production `live_activities` row for the activity receives a push token;
   the Android ongoing notification / Live Update shows the team names, score,
   period, clock, overtime and stale/status text (standard Android notification
   text layout; team logo images are not shown there). No score is invented
   before play or when the feed has no value.
6. Background the app and lock the phone; score changes continue to arrive
   from the server. If the feed stalls, the stale indicator appears.
7. Stop following; the activity ends and no further updates arrive.
8. Start another activity and let the game finish (or be cancelled); it ends
   automatically with the final/status result. A game left unchanged ends
   after the inactivity timeout.

Record the device model, OS version, build number, time and result in
`docs/v2.1.1-verification-report.md` or the release ticket. The automated
results in that report are not a substitute for these device checks. If
"Live tracking is not available in this app build yet" appears, confirm the
phone has the 2.1.1 build installed; that message came from the missing
`LiveActivityPlugin` registration fixed in 2.1.1.
