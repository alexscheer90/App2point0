# Mobile #MACtion

Mobile #MACtion is a web app and Capacitor phone app (iOS and Android) for
Mid-American Conference scores, schedules, standings, rosters and statistics,
news, radio, highlights, #MSCnarios and conference history. It is a fan-made
app with no official affiliation; sources and disclaimers are in
`shared/legal.ts` and `docs/store-compliance.md`.

Current version: **2.1.1** iOS Live Activities fix release candidate (web,
server, iOS, Android), from `package.json` `version`. Code commit `b6e04b3`
passed GitHub Actions CI (run 52887476553) and Native app builds (run
52887476499). The production service at
`https://mobile-maction-api.onrender.com` serves **2.1.1**. No 2.1.1 build has
been distributed to testers; it is for internal TestFlight testing only,
without being marked TestFlight Internal Only, until the owner authorizes
`MAC Chat`.

## Status at a glance

- **2.1.1 fixes:** registers `LiveActivityPlugin()` in the iOS bridge
  (`AppBridgeViewController.capacitorDidLoad()`) while keeping
  `SecurityChecksPlugin()`; fixes the "Live tracking is not available in this
  app build yet" error from 2.1.0. Replaces remote `AsyncImage` team logos in
  the widget with bundled local logos for all 168 teams in the local library,
  keeps Live Activity push tokens synced on start, rotation and launch, and
  keeps automatic end at game conclusion. The 2.1.0 notification foundation
  and opt-in preferences are unchanged.
- **Verified in this environment:** local `check:version`, `verify:deps`,
  `verify:data`, `check`, `test:services`, `build` pass; local API smoke passed
  67 checks with 0 failed and 0 skipped; production read-only smoke passed 47
  checks with 7 admin/write checks skipped. GitHub Actions CI (run 52887476553)
  and Native app builds (run 52887476499: Android debug APK and unsigned iOS
  Simulator app with embedded widget, version 2.1.1 build 1 and logo
  `Assets.car`) passed on code commit `b6e04b3`.
- **NOT VERIFIED:** signed Codemagic IPA and TestFlight upload, real APNs Live
  Activity delivery, and physical-device Lock Screen/Dynamic Island behavior.
  Production `/api/push/config` reports `web: true`, `ios: true`,
  `android: false`; Android Live Activity remains disabled until FCM is
  configured.
- **FAIL / owner check:** production storage persistence across Render deploys.
  The Web Push public key changed again after the 2.1.1 Render deploy, which
  indicates the SQLite store was recreated. Verify the persistent disk is
  mounted at `/var/data` and `DATA_DB_PATH` points to
  `/var/data/mobile-maction.sqlite`. See `docs/v2.1.1-verification-report.md`
  and `docs/push-notifications-live-activities-setup.md`.
- Web app, API and WebSocket server run from one Node 24 process with SQLite
  storage.
- Android debug APK and unsigned iOS Simulator app build and upload in GitHub
  Actions on every push to `main`, including build-number, embedded web-build
  marker and widget checks (`docs/native-builds.md`).
- Signed iOS TestFlight builds use `codemagic.yaml` (`ios-testflight`). The
  owner selects branch `main` and starts the workflow after adding the App
  Store Connect integration, both App Store provisioning profiles (app and
  widget), the Apple Distribution certificate and the `production` environment
  group. The workflow verifies the signed widget, version/build, production
  push entitlement and signatures, uploads with no `beta_groups`, and leaves
  `MAC Chat` and its invitation link untouched. Android Play signing needs an
  upload keystore and Play Console account. See `docs/release-process.md`.

## Quick start

Requirements: Node 24 or newer (for built-in `node:sqlite`).

```bash
npm ci
npm run dev
```

`npm run dev` starts the API and Vite dev server on the port from `PORT`
(default `3000`). Copy `.env.example` to `.env` if you need to change paths,
keys or provider settings. Useful variables:

- `DATA_DB_PATH`, `DATA_BACKUP_DIR` — SQLite file and backup folder;
- `IMPORT_API_KEY` — admin key for imports, security flags and beta
  monitoring (in production, admin reads are closed without it);
- `VITE_API_BASE_URL` — public API origin compiled into phone builds; production is `https://mobile-maction-api.onrender.com` (also the fallback for phone builds);
- `PRODUCTION_API_URL` — repository variable for the scheduled uptime check;
- push and Live Activities: `APNS_*` (iPhone) and `FCM_SERVICE_ACCOUNT_*`
  (Android) server credentials, plus `google-services.json` on the Android
  build machine. See `docs/push-notifications-live-activities-setup.md`.

## Checks

```bash
npm run verify:deps        # dependency audit gate (accepted findings in docs/security-audit.md)
npm run check:version      # package.json and native project versions match
npm run verify:data        # generated team stats, player/roster data and coverage report
npm run check              # TypeScript, client and server
npm run test:services      # services, notifications, Live Activities, scenarios,
                           # scores, news, security, storage, beta monitoring,
                           # uptime checks and API metrics
npm run build              # web bundle and server bundle
npm run smoke              # API smoke test (see docs/release-process.md)
npm run stress             # HTTP, WebSocket, database-lock and outage checks
npm run beta:summary       # readable beta monitoring summary (admin key needed)
npm run stats:coverage     # rebuild docs/stats-coverage.md from the player data
```

The smoke test runs against a running server; the release checklist in
`docs/release-process.md` shows the production-mode command with a temporary
database and admin key.

## Project layout

- `client/` — React 18 + Vite web app, Capacitor shells, Tailwind and shadcn/ui
  components, branding and screens.
- `server/` — Express API, WebSocket server, SQLite worker, feed services,
  routes and scheduled tasks.
- `shared/` — schemas, legal text, stat presentation, beta monitoring helpers
  and scenario rules shared by client and server.
- `scripts/` — data generation and validation, smoke, stress and verification
  scripts.
- `docs/` — deployment, release, monitoring, store compliance, QA reports and
  known issues.
- `store-assets/` — store listing icon exported from the finalized app icon.

## Data pipeline

`npm run fetch:stats` builds `client/src/data/macTeamStats.ts`,
`server/data/macPlayers.ts` and `docs/stats-coverage.md` from the schools' own
Sidearm pages, MAC standings and NCAA feeds.

- Roster parsing (`scripts/lib/rosterParsing.mjs`) skips coach and staff bio
  links and keeps only athlete cards. It keeps the Sidearm roster bio id for
each athlete. Calendar-year sports use the roster for the stats season, so
spring rosters that already show next season do not hide this season's
athletes.
- Each school's cumulative stats pages (`/sports/<sport>/stats/<year>`) are the
  primary individual statistics source for the current season and earlier
  seasons. Newer Sidearm sites ship the numbers in a Nuxt data payload; older
  Sidearm sites (Western Michigan and Sacramento State) publish the same tables
  as HTML, and both templates are parsed into the same player records. Sidearm
  numbers its pages by the season start year, so 2026-27 basketball is
  `/stats/2026` and 2025-26 is `/stats/2025`. Rows are matched inside one school
  by Sidearm roster bio id first, then an exact full name, then a unique last
  name plus jersey number. A stale stats-page bio id needs a matching jersey
  number or compatible first name to match; ambiguous rows are rejected, never
  guessed. School PDFs and older tables without a bio id or number may match a
  unique last name when the first name agrees (including short forms such as
  Zac/Zachary), never a shared last name or a different first name.
- School pages keep real zeros and leave out unavailable values (`-1`, blank or
  `-`). NCAA current-season leaderboards fill per-game averages and any key a
  school page does not publish. Football per-game yardage from the school
  tables (`AVG/G`) and the NCAA leaderboard uses one key per category, so each
  per-game value appears once. Earlier seasons come from the schools' archives.
  Previously verified numbers fill any season or key a failed or partial import
  does not return.
- Specialized importers add the sports that use other formats:
  - Wrestling (`scripts/lib/wrestlingStatsParsing.mjs`): reads the stats PDFs
    linked from each school's wrestling statistics page (Buffalo, Central
    Michigan, Kent State, Ohio). Layouts are matched by column x positions so
    blank cells do not shift columns. The PDF's own text or file name sets the
    season, so Ohio's only PDF (2025-26) is stored under 2025-26, not as the
    current season.
  - Tennis (`scripts/lib/tennisStatsParsing.mjs`): reads singles and doubles
    win-loss records from the newer Nuxt payload and older HTML tables for
    2026-27 and archives 2025-26, 2024-25 and 2023-24. Rows for the same athlete
    are summed; Total and percentage rows are skipped. Stats-page bio ids are
    ignored because they can differ from the current roster bio ids.
  - Roster paths: Ohio uses its short Sidearm slugs (`mbball`, `wbball`,
    `wvball`, `fhockey`, `wswim`), which fixes those empty roster pages; the
    women's gymnastics roster path is `womens-gymnastics`. Miami's
    `swimming-and-diving` roster combines men and women, so it is not imported
    for women's swimming and diving.
- Unavailable sources: gymnastics and swimming/diving pages publish no
  cumulative player statistics (empty pages, top-times lists or PDFs only), so
  those sports keep their rosters without invented numbers. Eastern Michigan
  publishes no wrestling stats PDF. Western Michigan does not sponsor
  wrestling, gymnastics or women's swimming (those pages return 404). Previous
  verified rows are kept whenever a roster or stats page cannot be read.
- `docs/stats-coverage.md` reports coverage by school, sport and season, and
  `npm run stats:coverage` rebuilds it. `npm run verify:data` checks it is
  current.
- `scripts/lib/generatedDataValidation.mjs` rejects staff rows, duplicate
  athlete identities, duplicate roster bio ids, duplicate season labels,
  current-season mismatches and statistics coverage drops. It warns when two
  athletes share an identical stat line, which can be a real backup line but
  deserves review.
- Team and player statistics use sport-specific categories from
  `shared/statPresentation.ts`. Player cards group numbers by sport category,
  and the roster can sort by sport-specific stats. Missing values are omitted
  or marked "Not reported"; a real zero shows as 0.
- Team and player stat screens show the season and the last successful data
  update time. `/api/status` exposes `playersUpdatedAt` (the newest successful
  source update on any season line) and `playersRefreshedAt` (the last
  completed refresh run); roster responses send the same values in
  `X-Players-Updated-At` and `X-Players-Refreshed-At`. Each season line carries
  an optional `updatedAt`; retained numbers keep their original timestamp, so a
  failed refresh never moves the successful-update time. Settings shows a Data
  Sources card with the player timestamps and each feed's status, last attempt
  and last success.
- `.github/workflows/refresh-data.yml` refreshes the generated files and
  coverage report daily and commits only those files after validation.

## Server and beta monitoring

The server serves the built web app, API, WebSocket endpoint and public
`/privacy` and `/support` pages on one HTTPS origin. See `docs/deployment.md`
for Render setup, backups, restore steps, uptime/feed checks and alerting.

Opt-in beta monitoring is off by default and uses no third-party analytics SDK:

- anonymous hashed install ID, daily/monthly active counts, D1/D7 retention,
  feature categories, foreground/background-aware sessions; the once-a-minute
  timer runs only while visible, so a backgrounded app sends no new `app_open`;
  `scripts/verify-beta-session.ts` is the regression test;
- scheduled retention cleanup for usage rows (120 days), crash reports and
  feedback (90 days);
- crash message/stack redaction for emails, tokens, query strings, UUIDs, IP
  addresses and similar sensitive text;
- admin-only `/api/beta/metrics`, `/api/beta/crashes`, `/api/beta/feedback` and
  `/api/beta/summary` routes, plus `npm run beta:summary`.

Full details and privacy limits are in `docs/beta-monitoring.md`. Native
process crashes outside the WebView are not captured.

## Phone apps

The shared Capacitor config is `capacitor.config.ts` (app id
`com.mobilemaction.app`; Android keeps application ID `com.mobilemaction.app`,
version `2.1.1`, build `4`). The iOS Xcode project uses the existing App Store
Connect bundle ID `CSC-POD.MAC-APP-Like-ESPN`, marketing version `2.1.1`, and
its project build fallback is `1`. The 2.1.1 iOS app embeds the Live Activity
widget extension with bundle ID
`CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget` (signing needs an App Store
profile for that bundle ID too). Codemagic calculates the final TestFlight
build number before the web build, embeds it in the web bundle, and checks the
signed app and embedded widget: bundle IDs, version, `CFBundleVersion`,
`aps-environment = production`, embedded build marker and signatures. Both
native marketing versions and the widget version come from `package.json`
`version` (`npm run sync:version`, run by `npm run build:web`). The Release
configuration uses `ios/App/App/App.entitlements.release`; Debug keeps
`App.entitlements`. App icons and splash screens use the existing MAC shield on
MAC navy. Push credentials, internal TestFlight distribution instructions,
external group preservation and device checks are in
`docs/push-notifications-live-activities-setup.md`.

```bash
VITE_API_BASE_URL=https://mobile-maction-api.onrender.com npm run cap:sync
npm run cap:android   # Android Studio
npm run cap:ios       # Xcode on a Mac
```

CI builds the Android debug APK and unsigned iOS Simulator app on every push
to `main` (`docs/native-builds.md`). Those builds default to the production
API at `https://mobile-maction-api.onrender.com` (a manual run can override
`api_base_url`). Signed
iOS TestFlight builds use `codemagic.yaml`; store upload steps are in
`docs/release-process.md`. For 2.1.1 the workflow uploads with no `beta_groups`
for internal testing; it does not mark the build TestFlight Internal Only and
does not add it to the external `MAC Chat` group or change that group's
invitation link.

## Documentation

- `docs/deployment.md` — Render backend, environment, backups, restore and
  uptime/feed monitoring.
- `docs/release-process.md` — versions, builds, signing steps, rollback and
  release checklist.
- `docs/beta-monitoring.md` — opt-in analytics, crash redaction, retention,
  summary endpoint and privacy limits.
- `docs/beta-readiness.md` — priority-by-priority status, verified results and
  unresolved issues.
- `docs/store-compliance.md` — privacy/store drafts, icons, splash and listing
  text.
- `docs/stress-test-report.md` — stress harness results.
- `docs/native-builds.md` — CI native artifacts and tool versions.
- `docs/push-notifications-live-activities-setup.md` — Apple APNs, Firebase,
  Render and Codemagic setup for 2.1.1 notifications and Live Activities.
- `docs/v2.1.1-verification-report.md` — PASS / FAIL / NOT VERIFIED results for
  the 2.1.1 iOS Live Activities fix.
- `docs/v2.1.0-verification-report.md` — historical 2.1.0 release results.
- `docs/push-alerts.md` — game-start alert details and notification engine.
- `CHANGELOG.md` — release notes for 2.1.1, 2.1.0 and 2.0.2.
