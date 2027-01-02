# Google Play onboarding guide for Mobile #MACtion

Date: January 2, 2027. App version: `2.2.0` (Android `versionName "2.2.0"`,
`versionCode` managed by the build workflow).

This guide gives the owner the exact actions to perform in **Play Console**,
**Firebase** and **Codemagic** for internal or closed beta testing. It does not
authorize a public production release. Do not submit to the production track
or open testing without separate owner approval.

**Fixed identifiers and values (do not change):**

| Item | Value |
| --- | --- |
| Android application ID | `com.mobilemaction.app` |
| Production API origin | `https://mobile-maction-api.onrender.com` |
| iOS bundle ID (separate) | `CSC-POD.MAC-APP-Like-ESPN` |
| iOS widget bundle ID | `CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget` |
| Codemagic iOS workflow | `ios-testflight` (preserve the existing TestFlight setup) |
| Codemagic Android workflow | `android-play-beta` (signed AAB for Play testing) |
| GitHub Actions Android debug workflow | `.github/workflows/native-builds.yml` (`android-debug-apk`) |
| Minimum Android version | Android 8.0 (API 26) |
| Target/compile API | API 37 |
| Current Play target API floor | API 36 or higher for new apps and updates since August 31, 2026; API 37 is above the floor |
| Production push status check | `GET https://mobile-maction-api.onrender.com/api/push/config` |
| Privacy Policy URL | `https://mobile-maction-api.onrender.com/privacy` |
| Support URL | `https://mobile-maction-api.onrender.com/support` |
| Support email | `Mobilemaction@gmail.com` |

Follow these steps in order. Never commit a keystore, `key.properties`,
`google-services.json`, a Firebase service account JSON, passwords, API keys or
provisioning files to GitHub.

---

## 1. Firebase and FCM (first, so the signed AAB includes Google configuration)

1. Sign in at `https://console.firebase.google.com` with the owner's Google
   account.
2. Select the Firebase project for Mobile #MACtion or create one. Use a name
   the owner controls (for example `Mobile MACtion`).
3. In **Project settings → General → Your apps**, choose **Add app → Android**.
4. Enter Android package name `com.mobilemaction.app` exactly. App nickname:
   `Mobile MACtion Android`. A SHA-1 fingerprint is not required for FCM; the
   app does not use Firebase sign-in.
5. Click **Register app** and download `google-services.json`. Keep this file
   outside Git. It is client configuration, not the server credential, but the
   repository policy still excludes it.
6. In **Project settings → Cloud Messaging**, confirm the Firebase Cloud
   Messaging API (V1) is enabled.
7. In **Project settings → Service accounts**, click **Generate new private
   key**, confirm, and download the JSON file. Store it in the owner's password
   manager or secret vault. This is the server credential for sending FCM
   messages. Do not put it in Codemagic, the app, the repository or chat.
8. In **Render → mobile-maction-api → Environment**, add one of:
   - `FCM_SERVICE_ACCOUNT_JSON`: the full service-account JSON as one line; or
   - `FCM_SERVICE_ACCOUNT_FILE`: absolute path on the persistent disk, for
     example `/var/data/firebase-service-account.json`.
   Save the environment so Render restarts. Keep all other existing values.
9. Verify the server reports Android push ready:
   ```bash
   curl -s https://mobile-maction-api.onrender.com/api/push/config
   ```
   Expected: `"platforms":{"web":true,"android":true,"ios":true}`.
   `android:false` means the service account was not read; check the Render
   logs without printing the key.
10. Prepare the Codemagic copy of `google-services.json`:
    ```bash
    base64 -i android/app/google-services.json | tr -d '\n'
    ```
    (On Linux use `base64 -w0`.) Save the output as a Codemagic secret
    environment variable named `GOOGLE_SERVICES_JSON_BASE64`. The
    `android-play-beta` workflow reads this exact name and decodes it to
    `android/app/google-services.json` at build time.

**Verification:** the release build fails if `google-services.json` is missing.
Debug builds still work without it, but FCM does not work in those builds.

---

## 2. Create the Android upload keystore (owner machine, outside the repository)

Create one upload key and keep it for the life of the app listing. Google Play
App Signing keeps the separate app signing key in Google's infrastructure; the
upload key only authenticates your AAB uploads.

1. Generate the upload keystore outside the repository:
   ```bash
   keytool -genkeypair -v \
     -keystore "$HOME/keys/mobile-maction-upload.jks" \
     -alias upload \
     -keyalg RSA -keysize 2048 -validity 10000
   ```
   Store the keystore password, key password and alias in the owner's password
   manager. Back up the keystore file in two safe locations.
2. Do not place the keystore or `android/key.properties` in the repository.
   `.gitignore` already excludes `*.jks`, `*.keystore`, `android/key.properties`
   and related signing files.
3. If you later use local Gradle release builds instead of Codemagic, create an
   ignored `android/key.properties` on that machine only:
   ```properties
   storeFile=/absolute/path/mobile-maction-upload.jks
   storePassword=...
   keyAlias=upload
   keyPassword=...
   ```
   The build also accepts `ANDROID_KEYSTORE_PATH`,
   `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and
   `ANDROID_KEY_PASSWORD`, or Codemagic's `CM_KEYSTORE_PATH`,
   `CM_KEYSTORE_PASSWORD`, `CM_KEY_ALIAS` and `CM_KEY_PASSWORD`.
4. Keep the debug APK workflow separate. `.github/workflows/native-builds.yml`
   builds an unsigned debug APK with no keystore and no Firebase configuration.
   Use that APK for quick local testing, not for Play distribution.

**If the upload key is lost:** you may be able to request an upload key reset in
Play Console if Play App Signing is enabled. That takes time and does not
guarantee instant recovery. Keep the backup safe.

---

## 3. Codemagic setup for Android

The iOS workflow `ios-testflight` remains unchanged. Add the Android setup
without deleting or replacing the iOS integration or the `production` variable
group.

1. Sign in to Codemagic and open the connected GitHub repository
   `alexscheer90/App2point0`. Confirm it uses `codemagic.yaml` from `main`.
2. Open **Environment variables** for the application:
   - Use the existing `production` group. Add or confirm:
     - `VITE_API_BASE_URL` = `https://mobile-maction-api.onrender.com`
       (no trailing slash, path or credentials).
   - Add a secret variable for the Android build:
     - `GOOGLE_SERVICES_JSON_BASE64` = base64 text from step 1.10.
       Mark it as a secret. Do not reuse this variable name for any other file.
   - Optional: `GOOGLE_PLAY_SERVICE_ACCOUNT_CREDENTIALS` (a Google Play
     Developer API service-account JSON key from Play Console → Setup → API
     access) if you want the workflow to read the latest internal-track
     `versionCode`. Without it, the workflow uses the highest of the project
     `versionCode` and the Codemagic `BUILD_NUMBER`, plus one. That still rises
     on each Codemagic build. Add this credential only if you accept storing a
     Play API key in Codemagic.
   - Do not add APNs `.p8` keys, Apple certificates, Firebase service-account
     JSON, keystore passwords or Play Console credentials to the app repository.
3. Open **Code signing identities → Android keystore** in Codemagic:
   - Upload `mobile-maction-upload.jks`.
   - Give the keystore the exact reference name `mobile-maction-upload`.
   - Enter the keystore password, key alias (`upload`) and key password.
   - Codemagic exposes `CM_KEYSTORE_PATH`, `CM_KEYSTORE_PASSWORD`,
     `CM_KEY_ALIAS` and `CM_KEY_PASSWORD` to the build. The project
     `android/app/build.gradle` reads these variables directly.
4. The `android-play-beta` workflow in `codemagic.yaml` uses these exact names
   and steps:
   - Checks `VITE_API_BASE_URL` is the production HTTPS origin.
   - Runs `npm ci` (which applies the native audio patch), `npm run verify:deps`
     and `npx tsx scripts/verify-native-readiness.ts`.
   - Fails if `GOOGLE_SERVICES_JSON_BASE64` is missing, decodes it to
     `android/app/google-services.json` without printing it, and checks that
     its Android package name is `com.mobilemaction.app`.
   - Resolves the next `versionCode` with `scripts/native-build-number.ts
     next-android`: one more than the highest of the latest Play internal-track
     build (when `GOOGLE_PLAY_SERVICE_ACCOUNT_CREDENTIALS` is set and the
     Codemagic `google-play` tool is available), the project `versionCode`
     (currently 5), and the Codemagic `BUILD_NUMBER`. It writes that number
     into `android/app/build.gradle` with `android-set` and sets
     `VITE_APP_BUILD` to the same number.
   - Builds the web bundle with `npm run build:web`, checks the embedded build
     marker in `dist/public`, runs `npx cap sync android`, and checks the
     copied Android web files.
   - Runs `./gradlew testDebugUnitTest bundleRelease --no-daemon --stacktrace`.
     Release tasks fail if signing or `google-services.json` is missing.
   - Verifies the signed AAB with `jarsigner -verify`, checks the resolved
     `versionCode`/`versionName` and embedded web build marker, checks the
     merged release manifest (`allowBackup="false"`, data extraction rules,
     predictive back, required permissions and no unexpected sensitive
     permissions), and checks all packaged native `.so` files for 16 KB ELF
     segment alignment. If `bundletool` is installed, it also reads the package,
     versionCode and versionName directly from the AAB manifest.
   - Uploads `android/app/build/outputs/bundle/release/app-release.aab` and
     `android/app/build/outputs/mapping/release/mapping.txt` as artifacts. It
     has no `publishing:` section and never uploads to Google Play.
5. Do not rename the keystore reference or variable names unless you change
   both Codemagic and `codemagic.yaml`. Never copy secret values into YAML or
   logs.

---

## 4. Run the signed Android build in Codemagic

1. Push the approved changes to `main` and confirm GitHub Actions **CI** and
   **Native app builds** pass on that commit.
2. In Codemagic select branch `main` and workflow
   **Android Signed Build and Google Play Beta** (`android-play-beta`). Start
   it manually.
3. Watch for these failures and fix the cause before uploading:
   - Missing `VITE_API_BASE_URL` or wrong URL.
   - Missing signing configuration (the build fails with a clear Gradle error).
   - Missing `google-services.json` (the build fails).
   - Version code not greater than the last known Play version code.
   - Manifest or permission check failure.
   - Jarsigner/apksigner verification failure.
4. Download the signed `app-release.aab` artifact and record its SHA-256
   checksum in the release notes. Keep it outside Git.
5. Optional local verification before Play upload if you have Android tools:
   ```bash
   jarsigner -verify -verbose -certs app-release.aab
   # or with build-tools:
   apksigner verify --verbose app-release.aab
   ```
   The AAB must be signed with the upload key before Play accepts it.

Do not upload the debug APK to Play. Do not use the Play production track.

---

## 5. Play Console: create the app record (owner action)

1. Sign in at `https://play.google.com/console` with the owner's Play developer
   account. Complete account verification and payment setup if not already
   done. If the account is a personal account created after November 13, 2023,
   expect the closed-testing requirement described in step 7.
2. Click **Create app**. Fill:
   - **App name:** `Mobile MACtion`
   - **Default language:** English (United States)
   - **App or game:** App
   - **Free or paid:** Free (the app has no paid features)
   - Accept the developer program policies and US export laws declaration.
3. If Play asks for the package name, enter `com.mobilemaction.app` exactly.
   The package name is permanent after the first upload. Do not change it.
4. Complete **Dashboard → App integrity → Play App Signing**:
   - Accept **Play App Signing** (Google manages the app signing key).
   - Register the upload key certificate from your upload keystore. Play Console
     shows the SHA-1/SHA-256 fingerprints; compare them with:
     ```bash
     keytool -list -v -keystore "$HOME/keys/mobile-maction-upload.jks" -alias upload
     ```
   - Keep the upload key certificate matching the keystore used by Codemagic.
   - Never upload the upload keystore to Play Console; Play Console only needs
     the AAB signed by it.
5. If an app record already exists for `com.mobilemaction.app`, reuse it. Do not
   create a second app record or change the application ID.

---

## 6. Play Console: complete app content declarations

Do these before sending a build to testers. Draft answers and evidence are in
`docs/store-readiness-2027-01-02.md` §3, §8 and §9.

1. **App access:** choose **All functionality is available without special
   access**. Explain that no login is required and that notifications, Live
   Activities and optional diagnostics are optional. No test account is
   needed.
2. **Ads:** select **No, my app does not contain ads**.
3. **Content rating:** click **Start questionnaire**, choose the sports/news
   app category, answer every question truthfully using the prepared table,
   and submit. Save the certificate/rating shown by IARC. Expected general
   rating, but the console result controls.
4. **Target audience and content:** choose the general sports audience. Do not
   select age groups directed to children under 13 unless the product decision
   changes. Confirm whether Families policy declarations apply; complete them
   if required.
5. **News app:** answer the news declaration truthfully. Mobile #MACtion
   aggregates public sports scores and news and links to publishers. It is not
   a government app.
6. **Data safety:** complete the form using
   `docs/store-readiness-2027-01-02.md` §3:
   - App interactions and crash logs: conditional on optional beta diagnostics
     (off by default).
   - Device or other IDs: conditional on notifications/Live Activities or
     optional diagnostics/security reports.
   - User content: private beta feedback only when submitted.
   - No ads, no sale of data, no account, encryption in transit yes, deletion
     available in Settings and by support email.
   - Mark unknowns accurately; do not claim “no data collected.”
7. **Privacy policy:** enter
   `https://mobile-maction-api.onrender.com/privacy`.
8. **Store listing:**
   - **App name:** `Mobile MACtion`
   - **Short description** (≤80 characters): `MAC scores, schedules, standings, news, radio and fan blogs.`
   - **Full description:** use the current draft in `docs/store-compliance.md`
     §5 and include the independence disclaimer.
   - **App icon:** upload `store-assets/play-icon-512.png` (512×512, no alpha).
   - **Feature graphic:** create and upload a `1024×500` PNG/JPEG with no
     alpha. There is no feature graphic in the repository yet.
   - **Phone screenshots:** at least 2 (2–8 allowed), 320–3840 px per side,
     long side no more than 2.3× the short side, JPEG or 24-bit PNG with no
     alpha, up to 8 MB each, 9:16 or 16:9. For featuring eligibility use at
     least 4 at 1080×1920 or larger. Capture real app screens; no screenshots
     exist in the repository yet.
   - **Tablet screenshots:** optional; add 7-inch and 10-inch sets if you want
     tablet devices shown as supported.
   - **Support email:** `Mobilemaction@gmail.com`
   - **Support URL:** `https://mobile-maction-api.onrender.com/support`
9. **Store settings / contact details:** confirm the owner's contact email,
   website (optional `https://mobile-maction-api.onrender.com/`), and category
   (Sports). Do not enable public production availability.

Keep the privacy policy and support URLs unchanged through review.

---

## 7. Play Console: internal testing first

Internal testing is the fastest way to install the signed AAB from Play and
confirm FCM, notifications, deep links, audio and Live Activities on a real
device.

1. Open **Test and release → Testing → Internal testing**.
2. Click **Create new release**. If asked, enroll in Play App Signing first.
3. Upload the signed `app-release.aab` from Codemagic.
4. Enter release notes for testers, for example:
   `Mobile #MACtion 2.2.0: standings improvements, native setup and reliability fixes.`
5. Click **Save and review release**, resolve any Play Console errors, then
   **Start rollout to Internal testing**.
6. Open the **Testers** tab. Add tester email addresses or a Google Group the
   owner controls. Copy the **opt-in link** shown by Play Console. It has the
   form `https://play.google.com/apps/testing/com.mobilemaction.app` (confirm
   the exact link shown in the console).
7. Send the opt-in link to the internal testers. Each tester must accept the
   invite, open the Play Store listing and install the build. Internal testing
   does not require the 12-tester/14-day closed-test period.
8. On a physical Android device, confirm the Play install and run the device
   checklist in §9 below. Record device model, Android version, build number,
   time and result.

---

## 8. Play Console: closed testing for beta testers

Closed testing is the separate track for the wider beta group. It is also the
track that counts for new personal developer accounts.

1. Open **Test and release → Testing → Closed testing**. Create a closed track
   if one does not exist (default name can be `Beta testers`).
2. Click **Create new release** or **Promote release** from Internal testing.
   Use a signed AAB with a higher `versionCode` than any previous upload. If
   reusing the same binary from internal testing, promote it using Play
   Console's promote action; otherwise upload the new AAB.
3. Add testers by email list or Google Group. Keep the list under owner
   control. Send the closed-testing opt-in link exactly as shown in Play
   Console.
4. **Testing requirement for new personal accounts:** personal Play developer
   accounts created after November 13, 2023 must run a closed test with at
   least **12 testers opted in continuously for at least 14 days** before they
   can apply for production access. Internal testing does not count. Plan for
   12+ stable testers; the 14 days cannot be shortened. Organization accounts
   have different rules. Always confirm the current requirement in Play
   Console before applying for production.
5. Do not apply for production access or start a Production rollout unless the
   owner explicitly approves it. The closed track can stay in beta as long as
   needed.
6. Keep the previous tested build available where possible. Do not delete the
   app record or remove the upload key.

---

## 9. First physical-device checks after Play install

Record results in the release ticket or device test notes. Automated checks
are not a substitute for hardware. The production server currently reports
`android:false`; do not expect Android push/Live Activity delivery until
step 1 makes `/api/push/config` report `android:true`.

1. **Install and update:**
   - Install the build from Play internal testing.
   - Confirm app name, icon and splash look correct.
   - Set favorite school, followed teams, bottom bar customizations,
     notification preferences and play a podcast/radio stream partway.
   - Install the next build with a higher `versionCode`; confirm preferences,
     notification settings and saved playback progress remain.
2. **Permissions and standard alerts:**
   - Fresh install: notifications are off until enabled in Settings.
   - Enable alerts and confirm Android 13+ shows the system notification prompt.
   - Deny permission: the app explains the block and disables alert features
     without misleading controls. Revoke permission in system settings and
     return: state updates.
   - Send test alert from Settings; confirm foreground, background and
     force-closed delivery when FCM is configured.
3. **Filtering and preferences:**
   - Turn on a category and pick one school/sport. Confirm a matching alert
     arrives and an unrelated one does not.
   - Confirm quiet hours, frequency setting and master switch work.
   - Change schools/categories while alerts are on, then confirm the server
     subscription updates (no duplicate alerts).
4. **Notification deep links:**
   - Tap an alert while app is open, backgrounded and force-closed. It should
     open the intended game/screen.
   - Confirm a stopped or stale notification does not open an unrelated page.
5. **Follow Live on Android:**
   - Open a live game and tap **Follow Live**. Before the first use, read the
     disclosure and accept. Confirm the ongoing notification appears.
   - On Android 16+ (API 36+), confirm the notification can show as a Live
     Update where supported. On older versions, confirm it falls back to a
     standard silent ongoing notification and does not show a fake Live Update
     control.
   - Background the app and lock the phone. Confirm score/status updates arrive
     while the server and OS allow delivery, and that the stale message appears
     if updates stop.
   - Tap the ongoing notification: it should open the game. Tap **Stop
     Following**: the notification ends and updates stop.
   - Let a game finish or be cancelled/abandoned: tracking ends automatically.
   - Deny notifications: Follow Live must show an explanatory state, not a
     broken start button.
6. **Background audio and controls:**
   - Start a podcast or radio stream. Lock the screen and confirm playback
     continues and the lock-screen notification shows correct title/art/state.
   - Use play/pause, seek/skip and speed from the lock screen.
   - Connect Bluetooth headphones and a Bluetooth speaker. Test play/pause,
     next/previous where supported, disconnect/reconnect and audio focus after
     a phone call or another app plays audio.
7. **Native video and navigation:**
   - Open a highlight video. Confirm it plays in the native YouTube player and
     enters/exits full screen correctly. Rotate the device in and out of
     landscape. Confirm returning from full screen does not leave a black
     view or overlapping audio.
   - Use Android gesture back and hardware/3-button back on nested screens,
     dialogs, settings, video and article views. Confirm dialogs close before
     navigation and the app never exits unexpectedly.
   - Confirm edge-to-edge content clears the status bar, cutout, gesture bar
     and keyboard.
   - Enable TalkBack and large system font. Confirm controls have names, no
     text is clipped and focus order follows the visual layout.
8. **Lifecycle and network:**
   - Background and restore the app, rotate the screen, lock/unlock the phone.
   - Switch between Wi‑Fi and cellular during playback and score loading.
   - Put the phone in airplane mode, then restore the network. Confirm cached
     screens return, errors are friendly and retry works.
   - With the server unavailable, confirm the app does not hang or present
     old data as live without a stale label.

---

## 10. Beta update notices and server settings during testing

Keep beta mode on until public distribution is approved:

- Leave `APP_PUBLIC_STORE` unset or `false` on Render.
- Keep `APP_TESTFLIGHT_URL` for TestFlight only.
- Set `APP_PLAY_TESTING_URL` to the Play testing opt-in link from Play Console.
  It must be an HTTPS `play.google.com/apps/testing/...` URL.
- Leave `APP_ANDROID_TESTER_VERSION`, `APP_ANDROID_TESTER_BUILD`,
  `APP_TESTER_VERSION` and `APP_TESTER_BUILD` empty unless the owner wants an
  in-app notice for a version that is already live for testers. Set them only
  after the build is available to the intended testing group.
- Mandatory updates stay disabled in beta (`mandatoryUpdatesEnabled: false`).
- Android beta requests receive `distribution: "play-testing"`; iOS receives
  `"testflight"`; web receives `"web"`. Keep these distinct.
- Do not add traffic or artificial requests to wake Render. Push and Live
  Activity delivery must be described as best effort while the free Render
  service is asleep or the phone OS restricts background work.

---

## 11. Secrets, rotation and safe handling

| Secret or credential | Where it goes | Rotation / handling |
| --- | --- | --- |
| Android upload keystore, passwords, alias | Owner vault; Codemagic Android keystore identity | Never commit or share in chat. Back up twice. If exposed, create a new upload key and request an upload key reset in Play Console. |
| `google-services.json` | Codemagic secret `GOOGLE_SERVICES_JSON_BASE64`; local ignored file | Not a server key, but keep it out of Git and logs. Rotate/re-download if exposed. |
| Firebase service-account JSON | Render `FCM_SERVICE_ACCOUNT_JSON` or `FCM_SERVICE_ACCOUNT_FILE` | Delete and generate a new key in Firebase if exposed; update Render and restart. |
| APNs `.p8` key, Key ID, Team ID | Render `APNS_KEY` / `APNS_KEY_FILE`, `APNS_KEY_ID`, `APNS_TEAM_ID` | The old 2.1.0 APNs key must be revoked after the current key passes delivery checks (`docs/security-audit.md`). |
| Apple Distribution certificate and profiles | Codemagic code signing identities | Never commit. Renew before expiry; preserve bundle IDs. |
| Play Console account / Play App Signing | Owner's Google account | Enable 2-Step Verification. Do not share the password. If the upload key is compromised, use Play Console to reset it. |
| `VITE_API_BASE_URL` | Codemagic `production` group | Not a secret. Keep it exactly `https://mobile-maction-api.onrender.com`. |
| Render `IMPORT_API_KEY` | Render environment | Server-side only. Rotate if exposed. |

If any private key, token, keystore or service-account JSON is posted in chat,
a log, a commit or a public issue, treat it as exposed: revoke/rotate it at the
source first, then remove it from history if needed. Do not paste private keys
or passwords into ordinary chat messages.

---

## 12. Rollback and bad-build handling

1. **Play release problem:** in Play Console halt the rollout or remove the
   build from the testing track if the console allows it. Testers who already
   installed it keep it. Upload a fixed signed AAB with a higher `versionCode`;
   never reuse a version code.
2. **Signing problem:** stop and fix the keystore/certificate before uploading
   again. Do not create a second app record. Use Play App Signing's upload key
   reset process if the upload key is lost or compromised.
3. **Server/API problem:** roll back the Render deploy first, or restore the
   newest verified SQLite backup when data is damaged, then confirm
   `/api/health` and `/api/push/config`. Do not clear tester data to fix a
   server bug.
4. **Update retention:** keep local storage keys unchanged
   (`mac-favorite-school-v1`, `mac-following-v1`, `mac-bottom-tabs-v2`,
   `mac-notification-preferences-v1`, `mac-live-activities-v1`, playback
   progress and consent keys). A bad migration must keep old data and retry,
   not wipe it.
5. **Android fallback:** if a feature is unsupported on an older device (for
   example Android Live Updates below Android 16), show the standard ongoing
   notification or explanatory text. Do not show a nonfunctional Live Updates
   control.

---

## 13. Final pre-submission checklist

- [ ] `com.mobilemaction.app` unchanged.
- [ ] Production API URL verified in the build log and embedded build check.
- [ ] `versionName` matches `package.json` (`2.2.0`) and `versionCode` is new.
- [ ] Signed AAB downloaded from Codemagic and verified with `jarsigner` or
      `apksigner`.
- [ ] `google-services.json` was supplied securely and not committed.
- [ ] Upload keystore backed up; Play App Signing enrolled; upload certificate
      matches.
- [ ] Play Console app content declarations completed, including Data safety,
      content rating, ads, app access, news declaration, target audience,
      privacy policy and support email.
- [ ] Store listing icon, feature graphic, screenshots and descriptions
      uploaded.
- [ ] Internal testing install passed physical-device checklist in §9.
- [ ] Closed testing group created; testers invited; 12-tester/14-day rule
      tracked if it applies to the account.
- [ ] `/api/push/config` shows `android:true`; FCM delivery tested on a physical
      device.
- [ ] No production rollout or public store submission without explicit owner
      approval.
