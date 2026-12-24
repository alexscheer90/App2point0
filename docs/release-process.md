# Release process

Status: unsigned debug builds compile in GitHub Actions. Signed App Store,
TestFlight and Google Play builds are **not produced yet** because this
workspace has no Apple Developer account, Google Play Console account, signing
keys or store records.

## Version numbering

Current release candidate:

| Place | Version | Build number |
| --- | --- | --- |
| `package.json` and web app `__APP_VERSION__` | `1.0.0` | n/a |
| `android/app/build.gradle` | `versionName "1.0.0"` | `versionCode 1` |
| `ios/App/App.xcodeproj/project.pbxproj` | `MARKETING_VERSION = 1.0.0` | `CURRENT_PROJECT_VERSION = 1` |
| Bundle / application id | `com.mobilemaction.app` | n/a |

Rules:

- Marketing versions use Semantic Versioning: `MAJOR.MINOR.PATCH`. Use patch
  for fixes, minor for compatible features, major for breaking changes.
- Increase Android `versionCode` and iOS `CURRENT_PROJECT_VERSION` by at least
  one for **every** upload to TestFlight or Play, even for the same marketing
  version. Store uploads reject a reused build number.
- Update all three version places together and add an entry to `CHANGELOG.md`.
- No feature work is planned for the 1.0.0 beta; changes should be fixes,
  deployment, compliance or validation only.

## Reproducible checks before any build

Use Node 24 and Java 21 for Android. CI runs the same commands:

```bash
npm ci --no-audit --no-fund
npm run verify:data
npm run check
npm run test:services
npm run build
```

Then run the API smoke test against a temporary production server:

```bash
DATA_DB_PATH=/tmp/maction-smoke.sqlite \
DATA_BACKUP_DIR=/tmp/maction-smoke-backups \
PUSH_STORE_PATH=/tmp/maction-smoke-push.json \
IMPORT_API_KEY=smoke-admin-key NODE_ENV=production PORT=3000 \
node dist/index.js

# In a second shell:
SMOKE_BASE_URL=http://127.0.0.1:3000 \
SMOKE_IMPORT_KEY=smoke-admin-key SMOKE_WRITE_SECURITY=1 \
node scripts/smoke-api.mjs
```

`npm run stress` repeats the HTTP, WebSocket, database-lock and provider
outage checks. See `docs/stress-test-report.md`.

## Web and backend build

- Source of truth: `main` on GitHub.
- Build: `npm ci --no-audit --no-fund && npm run build`. This writes the web app
  to `dist/public` and the server bundle to `dist/index.js`, including
  `dist/dbWorker.mjs`.
- Deploy target: Render Blueprint in `render.yaml`; see `docs/deployment.md`.
- Every production deploy uses a commit on `main`; do not deploy from an
  uncommitted workspace.

## Android builds

### Debug APK (works now)

`.github/workflows/native-builds.yml` builds on `ubuntu-latest` with Node 24,
Java 21 (Temurin), Android SDK Platform `android-37.0`, Build-Tools 37.0.0,
Gradle 9.8.2, AGP 9.4.1 and Capacitor 9.2.0. It uploads
`android-debug-apk` containing `app-debug.apk`.

Local equivalent:

```bash
VITE_API_BASE_URL=https://your-service.onrender.com npm run cap:sync
cd android
./gradlew assembleDebug --no-daemon
```

The default CI build compiles `https://example.invalid`, so it proves the code
compiles but cannot load data. Use a manual workflow run with `api_base_url` set
to the production URL for functional test builds.

### Signed Android App Bundle (needs keystore)

Not run yet: there is no keystore or Play Console account here. Creating one is
an owner action; keep the keystore and passwords out of Git and back them up
safely (losing the upload key blocks future updates unless Play App Signing key
reset is used).

1. Create an upload keystore with `keytool` and store it outside the repository.
2. Add Android release signing support to `android/app/build.gradle` (or use
   Android Studio **Build → Generate Signed App Bundle / APK**). Do not commit
   `key.properties` or the keystore.
3. Build with the production API URL:

   ```bash
   VITE_API_BASE_URL=https://your-service.onrender.com npm run cap:sync
   cd android
   ./gradlew bundleRelease --no-daemon
   ```

   Output: `android/app/build/outputs/bundle/release/app-release.aab`.
4. Verify the bundle is signed with `jarsigner -verify` or `apksigner`, install
   the debug build on a phone, and collect the Play Console app content forms
   (`docs/store-compliance.md`).
5. Create the app in Play Console, upload the AAB to **Internal testing**,
   add testers, then promote to **Closed testing**. Play requires new personal
   developer accounts to run a closed test before production; confirm current
   requirements in the console.

## iOS builds

### Unsigned Simulator build (works now)

`.github/workflows/native-builds.yml` runs on `macos-latest` with Xcode 26.6,
runs `npm run build:web` and `npx cap sync ios`, builds the `App` scheme for
`iphonesimulator` with `CODE_SIGNING_ALLOWED=NO`, and uploads
`ios-simulator-app` (zip with `App.app`). It needs no Apple certificate.

Local equivalent on a Mac with Xcode 26:

```bash
VITE_API_BASE_URL=https://your-service.onrender.com npm run cap:sync
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -sdk iphonesimulator -destination "generic/platform=iOS Simulator" \
  CODE_SIGNING_ALLOWED=NO build
```

### Signed archive and TestFlight (needs Apple Developer account)

Not run yet: no Apple Developer team, distribution certificate, App Store
Connect app record or provisioning profile exists here.

1. In Apple Developer, create the App ID `com.mobilemaction.app` (if not
   present), then create the app record in App Store Connect with bundle id
   `com.mobilemaction.app`.
2. In Xcode (`npm run cap:ios`), select the App target, set the signing team,
   confirm automatic signing and the Push Notifications capability when push is
   configured. Add APNs key details to the server environment
   (`docs/push-alerts.md`).
3. Build with the production API URL, choose **Product → Archive**, then
   **Distribute App → App Store Connect → Upload**.
4. In App Store Connect, wait for processing, complete Test Export Compliance
   and the App Privacy answers (`docs/store-compliance.md`), add internal
   testers, then external testers/TestFlight review.
5. Keep the build number (`CURRENT_PROJECT_VERSION`) unique for each upload.

## Rollback procedure

### Backend

1. **Bad deploy, no data change:** in Render open **Deploys**, select the last
   known-good deploy and use **Rollback**. Because a persistent disk disables
   zero-downtime deploys, expect a short restart.
2. **Bad deploy with a broken schema or data write:** roll back the service to
   the previous deploy, restore the SQLite backup from before the deploy using
   `docs/deployment.md` (stop service, replace DB, remove `-wal`/`-shm`, start),
   then confirm `/api/health`, `/api/status` and admin reads.
3. **Code fix:** revert the bad commit on `main` with a new commit (prefer
   `git revert`), let CI pass, and redeploy. Do not rewrite shared `main`
   history.
4. After recovery, note the incident and affected time window in the known
   issues log or changelog.

### Phone apps

1. Halt a phased rollout in App Store Connect / Play Console if a bad build is
   detected; keep the previous build available to testers.
2. Installed apps cannot be force-downgraded. Ship a fixed build with a higher
   build number signed with the same keys.
3. If a server change breaks an old phone build, roll back the server first
   and only then ship the phone fix.
4. Keep old API routes compatible until testers have updated; do not remove
   routes used by the current beta build.

## Release checklist

- [ ] Version, build numbers and `CHANGELOG.md` updated together.
- [ ] `npm run verify:data`, `npm run check`, `npm run test:services`,
      `npm run build` passed.
- [ ] CI workflow passed on `main`; Native app builds (Android + iOS simulator)
      passed on the same commit.
- [ ] Smoke test passed against a temporary production server.
- [ ] Backend deployed over HTTPS; `/api/health`, `/api/status`, `/privacy`,
      `/support` checked on the public URL.
- [ ] Functional phone build compiled with the production `VITE_API_BASE_URL`.
- [ ] Signed Android AAB uploaded to internal/closed testing (needs account).
- [ ] Signed iOS archive uploaded to TestFlight (needs account).
- [ ] Physical-device checks completed (install, push, deep links, background
      audio, layouts, offline recovery, update retention).
- [ ] Store listings, privacy forms, screenshots and support contact checked.

## Known issues and deliverables

- Known issues and remaining gaps: `docs/beta-readiness.md`.
- Installable artifacts that exist today: CI Android debug APK and unsigned iOS
  Simulator app (compilation-only API by default). Functional/signed beta
  builds for testers are blocked by missing Apple/Google accounts, signing keys
  and a deployed production URL.
