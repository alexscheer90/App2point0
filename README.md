# Mobile #MACtion

Mobile #MACtion is a web app and Capacitor phone app (iOS and Android) for
Mid-American Conference scores, schedules, standings, rosters and statistics,
news, radio, highlights, #MSCnarios and conference history. It is a fan-made
app with no official affiliation; sources and disclaimers are in
`shared/legal.ts` and `docs/store-compliance.md`.

Current version: **1.0.0** beta candidate (web, server, iOS, Android).

## Status at a glance

- Web app, API and WebSocket server run from one Node 24 process with SQLite
  durable storage.
- Automated data, type, service, build and API smoke checks pass on the current
  code (details in `docs/beta-readiness.md`).
- Android debug APK and unsigned iOS Simulator app compile in GitHub Actions.
- The production backend is **not deployed yet**: this workspace has no Render
  account or API key. `render.yaml` is ready; see `docs/deployment.md`.
- Signed App Store/TestFlight and Google Play builds are **not produced**: this
  workspace has no Apple or Google signing credentials, store records or
  physical devices. See `docs/release-process.md`.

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
- `VITE_API_BASE_URL` — public API origin compiled into phone builds;
- `PRODUCTION_API_URL` — repository variable for the scheduled uptime check.

## Checks

```bash
npm run verify:data        # generated team stats and player/roster data
npm run check              # TypeScript, client and server
npm run test:services      # data, roster, stats, scores, scenarios, security,
                           # storage, standby, beta monitoring and API metrics
npm run build              # web bundle and server bundle
npm run smoke              # API smoke test (see docs/release-process.md)
npm run stress             # HTTP, WebSocket, database-lock and outage checks
npm run beta:summary       # readable beta monitoring summary (admin key needed)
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

`npm run fetch:stats` builds `client/src/data/macTeamStats.ts` and
`server/data/macPlayers.ts` from NCAA statistics and school Sidearm rosters.

- Roster parsing (`scripts/lib/rosterParsing.mjs`) skips coach and staff bio
  links and keeps only athlete cards.
- `scripts/lib/generatedDataValidation.mjs` rejects staff rows and staff-like
  rows with no athlete fields, checks duplicate IDs, seasons, stats, coverage
  and guards against partial overwrites before either file is replaced.
- Team statistics use sport-specific categories from `shared/statPresentation.ts`
  and omit missing values instead of showing zero.
- Team and player stat screens show the season and the last successful data
  update time. `/api/status` and the roster response header
  `X-Players-Updated-At` expose the generated player data time.
- `.github/workflows/refresh-data.yml` refreshes the generated files daily and
  commits only those files after validation.

## Server and beta monitoring

The server serves the built web app, API, WebSocket endpoint and public
`/privacy` and `/support` pages on one HTTPS origin. See `docs/deployment.md`
for Render setup, backups, restore steps, uptime/feed checks and alerting.

Opt-in beta monitoring is off by default and uses no third-party analytics SDK:

- anonymous hashed install ID, daily/monthly active counts, D1/D7 retention,
  feature categories, foreground/background-aware sessions;
- scheduled retention cleanup for usage rows (120 days), crash reports and
  feedback (90 days);
- crash message/stack redaction for emails, tokens, query strings, UUIDs, IP
  addresses and similar sensitive text;
- admin-only `/api/beta/metrics`, `/api/beta/crashes`, `/api/beta/feedback` and
  `/api/beta/summary` routes, plus `npm run beta:summary`.

Full details and privacy limits are in `docs/beta-monitoring.md`. Native
process crashes outside the WebView are not captured.

## Phone apps

The Capacitor config is `capacitor.config.ts` (app id `com.mobilemaction.app`,
version `1.0.0`, build `1`). App icons and splash screens use the existing MAC
shield on MAC navy.

```bash
VITE_API_BASE_URL=https://your-service.onrender.com npm run cap:sync
npm run cap:android   # Android Studio
npm run cap:ios       # Xcode on a Mac
```

CI builds the Android debug APK and unsigned iOS Simulator app on every push
to `main` (`docs/native-builds.md`). Those default builds compile against
`https://example.invalid`; functional builds need a deployed API URL. Signed
store builds and store upload steps are in `docs/release-process.md`.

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
- `CHANGELOG.md` — release notes for 1.0.0.
