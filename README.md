# Mobile #MACtion

Mobile #MACtion is a web app and Capacitor phone app (iOS and Android) for
Mid-American Conference scores, schedules, standings, rosters and statistics,
news, radio, highlights, #MSCnarios and conference history. It is a fan-made
app with no official affiliation; sources and disclaimers are in
`shared/legal.ts` and `docs/store-compliance.md`.

Current version: **2.0.2** beta release (web, server, iOS, Android), from
`package.json` `version`.

## Status at a glance

- Web app, API and WebSocket server run from one Node 24 process with SQLite
  durable storage.
- Automated data, dependency, type, service, build and API smoke checks pass on
  release commit `c10b4e2` (version `2.0.2`; details in
  `docs/beta-readiness.md`).
- Android debug APK and unsigned iOS Simulator app build and upload in GitHub
  Actions (run 52799885417 on `c10b4e2`), including build-number and embedded
  web-build marker checks.
- The production backend is live on Render at
  `https://mobile-maction-api.onrender.com` (version `2.0.2`, durable SQLite
  storage). Read-only production smoke passed 39 checks; 7 admin/write checks
  are skipped by design. See `docs/deployment.md`.
- Signed iOS TestFlight builds use `codemagic.yaml`; the owner starts the
  workflow after adding Apple signing assets and the `production` environment
  group. Android Play signing needs an upload keystore and Play Console account.
  See `docs/release-process.md`.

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
- `PRODUCTION_API_URL` — repository variable for the scheduled uptime check.

## Checks

```bash
npm run verify:deps        # dependency audit gate (accepted findings in docs/security-audit.md)
npm run check:version      # package.json and native project versions match
npm run verify:data        # generated team stats, player/roster data and coverage report
npm run check              # TypeScript, client and server
npm run test:services      # data, roster, stats, scores, scenarios, security,
                           # storage, standby, beta monitoring, uptime checks and API metrics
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
version `2.0.2`, build `2`). The iOS Xcode project uses the existing App Store
Connect bundle ID `CSC-POD.MAC-APP-Like-ESPN`, marketing version `2.0.2`, and
its project build fallback is `1`. Codemagic calculates the final TestFlight
build number before the web build, embeds it in the web bundle, and checks the
signed app's `CFBundleVersion` and embedded build marker before upload. Both
native marketing versions come from `package.json` `version`
(`npm run sync:version`, run by `npm run build:web`). App icons and splash
screens use the existing MAC shield on MAC navy.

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
`docs/release-process.md`.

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
- `CHANGELOG.md` — release notes for 2.0.2.
