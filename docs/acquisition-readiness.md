# Acquisition and transfer guide

## Status at 2.2.0

Version 2.2.0 (December 31, 2026) is the current tree. It adds the privacy
overhaul, Privacy & Data controls, installation-scoped server deletion, preview-
only news default, opt-in security reporting with 30-day retention, Android
backup exclusion, the IP and trademark disclaimer, and the commercial/IP review
package. See:

- `docs/release-readiness-action-register.md` for the Operation All Green
  register and status values.
- `docs/intellectual-property-audit.md` and `docs/content-rights-register.md`
  for the third-party IP inventory and rights-holder process.
- `docs/commercial-ownership.md` for owned assets, third-party assets,
  operating costs, infrastructure dependencies and secure transfer steps.
- `docs/legal-review-checklist.md` for the consistency review and attorney
  questions.
- `docs/v2.2.0-all-green-report.md` for the current PASS / FAIL / NOT VERIFIED
  report and assessment.

The 2.2.0 privacy and legal work is locally verified. Signed native builds,
physical-device tests, production disk persistence, off-site backup/restore,
store submissions and legal/IP clearance remain NOT VERIFIED or blocked on
owner/counsel action. The tenant-critical Render disk reset issue described
below still needs dashboard confirmation.

## Historical status at 2.1.1

Version 2.1.1 (December 31, 2026) is the current release on `main`.
`package.json`, web/API build, iOS app and Live Activity widget,
`MARKETING_VERSION`, Android `versionName` and `versionCode 4` all report
`2.1.1`. It adds iOS Live Activity and Dynamic Island support: native plugin
registration, Lock Screen/Dynamic Island layouts with bundled team logos for
168 teams, ActivityKit token sync and rotation, server-driven APNs updates,
automatic end at final/cancel/postpone, clearer error messages, an
installation-scoped Live Activity credential, APNs key validation and rotation
retry, admin operations diagnostics with p50/p95/p99 API timings, a simulated
Live Activity fan-out harness, and a concurrency fix for final/cancelled
fan-out. Production runs on Render at `https://mobile-maction-api.onrender.com`
(version `2.1.1`, SQLite worker available).

Verified on the 2.1.1 tree: CI, typecheck, service tests, data checks,
dependency gate (0 critical, 5 accepted high `domutils`/`cheerio`), web/server
build, local production smoke, production read-only smoke, unsigned iOS
Simulator and Android debug native builds, Codemagic workflow parse, and a
local stress/fan-out run. Owner-reported 2.1.0 behavior: standard push alerts,
game-start alerts, live score updates and Apple Watch notification mirroring
work on a physical iPhone.

**Open critical operational issue:** production Render storage resets on
deploy. The `/api/push/config` Web Push public key changed after each deploy
(`BHTk...` to `BJG3...` to `BMA2...` to `BDWW...`), so existing browser push
subscriptions and Live Activity rows/tokens are lost on redeploy. The owner
must verify the `maction-data` disk mount at `/var/data` and
`DATA_DB_PATH=/var/data/mobile-maction.sqlite`. See
`docs/v2.1.1-verification-report.md` and `docs/operational-runbook.md`.

**Not yet verified:** signed Codemagic IPA/TestFlight upload, physical-device
Live Activity start/Lock Screen/Dynamic Island/background update/auto-end,
physical VoiceOver/TalkBack/safe-area checks, Android FCM/Live Activity
(`platforms.android: false` on production), signed Android App Bundle/Play
Distribution, and owner APNs key rotation/revocation. Before commercial launch
or transfer, also complete content and logo permissions in
`docs/content-ownership.md` and owner/counsel legal and store reviews.

This guide gives a new organization the technical facts needed to evaluate,
operate, maintain or acquire Mobile #MACtion. It does not promise ownership or
grant rights. Check `docs/content-ownership.md` for the content and dependency
inventory, and consult counsel before any transfer or commercial launch.

## What the asset includes

- React 18 + Vite web app in `client/` and Capacitor 9 phone shells in `ios/`
  and `android/`.
- Express API, WebSocket live-score server, SQLite persistence and scheduled
  tasks in `server/`.
- Shared TypeScript logic in `shared/` (schemas, scenario engine and rules,
  conference membership, game matching, update rules, legal text).
- Generated player and team statistics in `server/data/macPlayers.ts`,
  `client/src/data/macTeamStats.ts` and `docs/stats-coverage.md`.
- Static reference data in `client/src/data` (schools, sports, logos, rivalries,
  history, sounds, local eats, podcasts, championships).
- Data and verification scripts in `scripts/`, CI and native build workflows
  in `.github/workflows/`, Render Blueprint in `render.yaml`, and Codemagic
  workflow in `codemagic.yaml`.
- Documentation in `docs/` and store listing assets in `store-assets/`.
- The existing App Store Connect app record is **not** part of the repository.
  Transfer of that record requires Apple account and agreement action.

No production keys, signing certificates, private keys, service-account files
or store passwords are stored in this repository. `.env.example` lists variable
names only.

## Hosting requirements and operating inputs

| Item | Requirement | Notes |
| --- | --- | --- |
| Runtime | Node 24 | Required for built-in `node:sqlite`. |
| Web/API service | One Render web service (`render.yaml`) | Name `mobile-maction-api`, region `ohio`, branch `main`, `autoDeploy: true`. |
| Compute plan | Render `1c-2g` (1 CPU, 2 GB RAM) | Smallest plan in the Blueprint that meets the 1 GB memory minimum and supports a disk. Confirm current plan names and availability in Render. |
| Persistent disk | 1 GB disk mounted at `/var/data` | Stores SQLite DB, backups and durable feed snapshots. Persistent disks prevent zero-downtime deploys. **Production currently resets on deploy; confirm the dashboard mount and `DATA_DB_PATH` before relying on any stored records.** |
| Build command | `npm ci --no-audit --no-fund && npm run build` | Writes `dist/public` and `dist/index.js` with `dist/dbWorker.mjs`. |
| Start command | `npm start` | Runs `NODE_ENV=production node dist/index.js`. |
| Health check | `GET /api/health` | Render health check path. `storage.durable` shows SQLite status. |
| Public address | `https://mobile-maction-api.onrender.com` | Compile into phone builds as `VITE_API_BASE_URL`. |
| DNS/TLS | Render HTTPS endpoint (custom domain optional) | HTTPS and WSS are required for phone builds and browser security. |
| Outbound network | HTTPS access to external feeds | MAC, school sites, ESPN, NCAA, Google News, outlet RSS, YouTube, podcasts, radio streams, push services. |
| MySQL/Postgres | Not used | SQLite on the Render disk is the only application database. |

**Operating cost inputs (amounts not set here):**

- Render compute plan `1c-2g` plus 1 GB persistent disk. Render bills compute
  and disks separately. **Verify current Render pricing and region availability
  in the Render dashboard.**
- Optional custom domain and TLS (Render provides TLS on the default hostname).
- Apple Developer Program and App Store Connect access for the existing iOS app
  (`CSC-POD.MAC-APP-Like-ESPN`).
- Codemagic account/macOS build minutes for signed TestFlight builds (manual
  `ios-testflight` workflow).
- Google Play Console account and Android upload keystore for Android store
  releases (owner action).
- Optional off-site backup storage and external uptime/alert service.
- Optional support mailbox and any future commercial API or data contracts.
- GitHub repository and Actions minutes (public repository minutes are
  generally free; private-repository usage depends on the GitHub plan).

No paid analytics, advertising SDK or third-party crash SDK is included.

## Required accounts, integrations and secrets

Names are listed. Values belong in the provider dashboards, never in Git.

| Provider | Account or integration | Required for | Repository setting |
| --- | --- | --- | --- |
| GitHub | Repository `alexscheer90/App2point0`, Actions | CI, native debug/simulator builds, data refresh, uptime workflow | `PRODUCTION_API_URL` repository variable for uptime check |
| Render | Web service `mobile-maction-api`, Blueprint deploy | Production API, web app and WebSocket | `render.yaml` |
| Codemagic | App connected to GitHub, App Store Connect integration named `Mobile MACtion`, code-signing identities, environment group `production` | Signed iOS TestFlight builds | `codemagic.yaml`; `VITE_API_BASE_URL` must equal production URL |
| Apple / App Store Connect | Existing app ID `6463467308`, SKU `111946`, bundle ID `CSC-POD.MAC-APP-Like-ESPN`, external group `MAC Chat` | TestFlight and iOS distribution | `codemagic.yaml` |
| Apple Developer | APNs auth key (`.p8`), key ID, team ID, Push Notifications enabled for bundle ID | iOS game-start push alerts | Render env `APNS_KEY_FILE`, `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_BUNDLE_ID`, `APNS_PRODUCTION` |
| Google / Firebase | Firebase project, Android package `com.mobilemaction.app`, `google-services.json`, service account key | Android push alerts | `android/app/google-services.json` (not committed); Render env `FCM_SERVICE_ACCOUNT_FILE` or `FCM_SERVICE_ACCOUNT_JSON` |
| Google Play | Play Console app record and upload keystore (owner action) | Android store distribution | Keystore outside Git; not in `codemagic.yaml` |
| Support | Support mailbox (`Mobilemaction@gmail.com` default or custom) | Privacy, support and takedown contact | Server `SUPPORT_EMAIL`, client `VITE_SUPPORT_EMAIL` |
| Web Push | VAPID key pair | Browser push alerts | Auto-generated on first server start and stored in SQLite, or set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` |
| Optional monitoring | External uptime service or Render alert recipients | Outage/disk/feed alerts | GitHub uptime workflow uses `PRODUCTION_API_URL`; Render alerts configured in dashboard |

Production server environment names are listed in `docs/deployment.md`. One
important secret is `IMPORT_API_KEY` (generated by Render). It protects admin
imports, security flag reads and beta monitoring reads. Never place it in a
phone build, URL or client code.

Build-time phone values are not secrets: `VITE_API_BASE_URL`,
`VITE_PUBLIC_WEB_URL`, `VITE_SUPPORT_EMAIL`. Phone builds use the production
API by default and when the variable is empty.

## Build, test and deployment procedures

### Local development

```bash
# Node 24 required
npm ci
npm run dev
```

`npm run dev` starts the API and Vite on `PORT` (default 3000). Copy
`.env.example` to `.env` for local paths or optional keys.

### Checks before release

```bash
npm ci --no-audit --no-fund
npm run verify:deps
npm run check:version
npm run check
npm run verify:data
npm run test:services
npm run build
```

Then run the API smoke test against a fresh production-mode server with a
temporary database. Local example:

```bash
DATA_DB_PATH=/tmp/maction-smoke.sqlite \
DATA_BACKUP_DIR=/tmp/maction-smoke-backups \
IMPORT_API_KEY=smoke-admin-key NODE_ENV=production PORT=3030 \
node dist/index.js

# Second shell:
SMOKE_BASE_URL=http://127.0.0.1:3030 \
SMOKE_IMPORT_KEY=smoke-admin-key SMOKE_WRITE_SECURITY=1 \
node scripts/smoke-api.mjs
```

Production read-only smoke test:

```bash
SMOKE_BASE_URL=https://mobile-maction-api.onrender.com \
SMOKE_READ_ONLY=1 node scripts/smoke-api.mjs
```

`SMOKE_READ_ONLY=1` skips the admin and write checks (7 checks were skipped in
the release run; 39 passed). Do not pass `SMOKE_IMPORT_KEY` or
`SMOKE_WRITE_SECURITY=1` to the production API unless a maintainer approves the
write test.

Additional checks:

- `npm run stress` — local HTTP, WebSocket, database-lock and provider-outage
  harness (see `docs/stress-test-report.md`; results depend on hardware and
  should be rerun on the production host).
- `npm run beta:summary` — needs admin key and `BETA_API_URL`; prints beta
  metrics, crash/feedback counts and feed/API timings.
- `node scripts/check-production-health.mjs` — used by the scheduled GitHub
  uptime check.

### Web and backend deployment

- Source of truth: `main` on GitHub.
- Render watches `main` (`autoDeploy: true` in `render.yaml`). A push that
  changes server code triggers a rebuild and short restart. Persistent disk
  means no zero-downtime deploy.
- Build: `npm ci --no-audit --no-fund && npm run build`. Start: `npm start`.
- After deploy check:
  1. `GET /api/health` → `{ ok: true, storage.durable: true, version }`.
  2. `GET /api/status` → durable storage, expected feed states.
  3. `GET /api/app-version?channel=beta&platform=ios&version=<version>` → beta
     response, no public store link and `mandatoryUpdatesEnabled: false`.
  4. `/privacy`, `/support` load.
  5. Admin routes reject missing key with 403 (or 404 in production when no key
     is set) and accept the dashboard key.
- Version updates: change `package.json` `version` only, then run
  `npm run sync:version` (or `build:web`). This writes iOS
  `MARKETING_VERSION` and Android `versionName`. `npm run check:version` and
  `npm run test:services` fail on drift. Android `versionCode` must increase for
  every Play upload. Codemagic increments the iOS build number from the latest
  App Store Connect TestFlight build, with the Codemagic build number as
  fallback.
- Never run production admin import or write tests without owner approval.

### Phone builds

- **GitHub Actions** (`.github/workflows/native-builds.yml`) runs on push:
  Android debug APK and unsigned iOS Simulator app, compiled with the
  production API URL by default. A manual run can override `api_base_url`.
- **Codemagic `ios-testflight`** is manual. It requires signing assets and the
  `production` variable group with `VITE_API_BASE_URL` set exactly to
  `https://mobile-maction-api.onrender.com`. It uploads the signed IPA to the
  existing App Store Connect app and distributes to external TestFlight group
  `MAC Chat`. `expire_build_submitted_for_review: false` and
  `submit_to_app_store: false` are set.
- **Android signed AAB** is not automated. Follow `docs/release-process.md`:
  create an upload keystore outside Git, build with production API URL, upload
  to Play internal/closed testing. Never commit the keystore or passwords.
- **Physical device tests** (install, upgrade, push permission and delivery,
  deep links, background audio, lock-screen controls, YouTube playback, offline
  recovery, notch/safe areas) need hardware and signed/installed builds. They
  cannot be completed by compiling alone.

### Rollback

- **Backend:** Render **Deploys → Rollback** to the last good deploy. If a
  schema or data write is suspect, pause the service, restore the SQLite backup
  (replace DB, remove `-wal`/`-shm`), restart and verify `/api/health` and
  `/api/status`. Prefer a `git revert` commit on `main` over rewriting shared
  history, then let CI pass and redeploy.
- **Phone apps:** halt rollout in App Store Connect / Play Console if needed.
  Installed apps cannot be force-downgraded; ship a fixed build with a higher
  build number signed with the same keys. Keep old API routes compatible for
  the current beta build.

## Third-party dependencies

Major runtime packages (exact versions and transitive licenses are in
`package.json` and `package-lock.json`):

| Package | Role |
| --- | --- |
| `react`, `react-dom`, `vite`, `tailwindcss`, `@radix-ui/*`, `lucide-react`, `recharts` | Web UI, styling, components, icons and charts |
| `@tanstack/react-query`, `wouter` | Client data fetching/cache and routing |
| `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/ios` | Native shells and sync |
| `express`, `ws`, `zod`, `axios` | API server, WebSocket hub, validation and HTTP client |
| `cheerio`, `fast-xml-parser`, `rss-parser`, `jsdom` | HTML/RSS parsing and article extraction |
| `web-push` | Web Push (VAPID) delivery |
| `node:sqlite` (built-in Node 24), `server/lib/dbWorker.mjs` | Durable SQLite storage |
| `sharp` | Image optimization/build tooling |
| `date-fns`, `nanoid`, `uuid`, `clsx`, `tailwind-merge`, `class-variance-authority` | Dates, IDs and class helpers |
| `drizzle-orm`, `drizzle-zod` | Used for shared table types in `shared/schema.ts`; SQLite is accessed through `node:sqlite`; no Postgres database is configured. The unused `drizzle-kit` migration CLI, `drizzle.config.ts` and `db:push` script were removed on December 30, 2026 with the dependency security update |

Unused template packages (`connect-pg-simple`, `express-session`, `passport`,
`passport-local`, `memorystore`, `react-icons`, `framer-motion`) were removed
in the 2.0.2 security update. `package-lock.json` now has 684 entries and no
missing license metadata. See `docs/content-ownership.md` section 13.

Development/test dependencies include `typescript`, `tsx`, `esbuild`, and type
packages. Run `npm ls --all`, a license scanner and `npm audit` before transfer
or a commercial launch. Do not remove a package without checking imports and
the build.

## Data sources and known limitations

### Sources

- **MAC conference site** (`getsomemaction.com`): calendar RSS, standings
  sheet, news, championship pages, article reader, logos.
- **School athletics sites** (Sidearm, plus school sites such as UMass and
  others): rosters, cumulative stats, schedules, news, article pages.
- **ESPN** public scoreboard, game stats and team logos.
- **NCAA** public scoreboard/box scores through the NCAA API mirror
  (`ncaa-api.henrygd.me`, MIT licensed) and NCAA public GraphQL fallback
  (`sdataprod.ncaa.com`).
- **National media**: ESPN (through Google News), AP News, CBS Sports, Yahoo
  Sports, Athlon Sports, FootballScoop, 247Sports and On3 through fixed RSS or
  Google News searches. Only listed outlets are kept.
- **Fan blogs and podcasts**: public RSS feeds listed in `shared/fanBlogs.ts`
  and `shared/podcasts.ts` (Anchor, ART19, Buzzsprout, SoundCloud, Streamguys
  and others).
- **Highlights**: MAC YouTube channel RSS feed and YouTube embedded player.
- **Radio/audio streams**: school and provider streams resolved by
  `gameMediaService.ts` and played through the audio context/proxy.
- **Local eats, sounds, rivalries, history and logos**: static data and assets
  in `client/src/data`, `client/src/assets`, `public/` and `attached_assets/`.

### Known data and product limitations

- No artificial sports data or placeholder statistics are added. Real zeros
  stay zero; unavailable values are omitted. Coverage is below 100% in some
  sports, seasons and schools. See `docs/stats-coverage.md` and
  `docs/data-quality.md` (when present) for counts and causes.
- The MAC calendar only lists current/upcoming games. School-site schedules
  fill in full seasons; parsers depend on Sidearm page layouts and can miss a
  school when its site changes or blocks requests.
- National Media and school news depend on third-party RSS, Google News and
  Sidearm APIs. Providers can delay, change format or rate-limit. Saved
  snapshots are served as stale when a refresh fails, but a full outage can
  still show an unavailable state.
- Full article text is read only from allowed MAC school and By The Belt pages.
  Other publishers open at the source or through National Media links. Review
  terms and copyright before expanding full-text use.
- #MSCnarios applies official rules only for sports with rules in
  `shared/scenarioRules.ts`. Unresolved tiebreakers and incomplete schedules
  are shown as unresolved, not guessed. Rules are season-specific.
- Standings come from the MAC standings sheet. Projected scenarios are clearly
  marked as projections; official standings can lag or be stale.
- Update notices are beta-safe by default. Do not enable `APP_PUBLIC_STORE` or
  forced updates until the public store listing exists and the owner approves.
- Phone app update checks and survival of local preferences across updates
  depend on keeping the same bundle/application ID and storage key names.
- Highlights use native YouTube playback; embedded playback and external
  fallback need verification on physical devices. Podcast audio uses one global
  audio element. Background audio, lock-screen controls and phone-call
  interruptions need device testing.
- Offline use is limited: no full app-shell cache. Screens already loaded can
  show cached data; an unvisited screen shows the error boundary until the
  connection returns and the user changes route.
- Push notifications: Web Push works with VAPID keys stored in SQLite (at risk
  while Render persistence resets). Production APNs is configured (`ios: true`)
  and the owner reports 2.1.0 standard alerts, game-start alerts, live score
  updates and Apple Watch mirroring working on a physical iPhone. 2.1.1 Live
  Activity delivery and signed TestFlight behavior await physical-device tests.
  Android FCM is not configured (`android: false`), so Android alerts/Live
  Activities are not production-ready. Do not claim features verified without
  device evidence.
- Signed Android release builds and the Google Play listing are owner actions:
  create the upload keystore (kept out of Git), Play Console records and a
  signed AAB.
- No native crash SDK; beta crash reports cover WebView JavaScript errors only.
- Service worker `public/sw.js` handles push and notification clicks, not full
  offline app caching.
- App is independent and not affiliated with the MAC or its schools. The
  existing App Store listing and consumer-facing disclaimers must stay truthful.
- The repository has no `LICENSE` file. `package.json` contains `"license":
  "MIT"`. Do not change the license or make ownership commitments without owner
  approval.

## Security and privacy practices

- **Admin access:** `IMPORT_API_KEY` is checked with `x-import-key` or a Bearer
  token for import, security-flag list and beta monitoring routes.
  `requireImportAdmin` and related middleware close these routes in production
  when the key is missing. Keys are never sent to the client bundle.
- **Privacy model:** no accounts and no server-side preferences. Favorites,
  followed sports, tabs, alerts and local caches stay on the device. No
  advertising or third-party analytics SDK is included.
- **Opt-in beta diagnostics:** off by default. Sends a random install ID
  (hashed on server), broad screen category, app version and daily counts only.
  Crash and feedback text is redacted; retention is 90/120 days with scheduled
  cleanup. See `docs/beta-monitoring.md`.
- **Device security checks:** native builds check for jailbreak/root/debugger
  and send a flag only when a check fails. Flags are indicators, not blocking
  enforcement, and expire after 30 days.
- **Input and abuse controls:** 100 kB JSON limit, broad and per-route rate
  limits, WebSocket message/connection/payload caps, URL allowlists for article
  fetching and audio proxy, upstream request timeouts and shared single-flight
  reads.
- **Logging:** request logger omits response bodies for `/api/security*` and
  `/api/beta*` and does not log request bodies. Error records in SQLite hold no
  request bodies. Beta text is redacted before storage. Server logs can still
  contain request paths and general operational errors; do not add tokens or
  personal data to logs.
- **CORS:** `CORS_ORIGINS` can add allowed browser callers; phone origins are
  always allowed and same-origin website calls work without CORS. Leaving it
  blank is fail-closed: other origins are not allowed. Set an explicit list if
  the deployment serves only known web origins.
- **Dependencies and secrets:** run `npm audit` and a secret scan before release
  and before transfer. Only `.env.example` is tracked. Check Render, Codemagic,
  GitHub, Apple and Google dashboards for credentials and rotate any exposed
  key. See `docs/security-audit.md` when present for the latest audit record.
- **Backups:** daily SQLite `VACUUM INTO` backups are kept seven deep on the
  same disk. Off-site copies are **not** automated. Configure Render disk
  snapshots (if available on the plan) or an external copy job, and test a
  restore. See `docs/deployment.md`.
- **Operational alerts and diagnostics:** `GET /api/operations/diagnostics`
  (admin key) returns sanitized API p50/p95/p99 timings, storage/backup status,
  feed health, push capability/APNs key status, Live Activity counts and recent
  errors. The GitHub uptime workflow checks health, durable storage and feed
  status every 10 minutes when `PRODUCTION_API_URL` is set and opens or updates
  an issue on failure. Render service/disk alerts, backup-age alerts and any
  external log drain need dashboard/account setup. See
  `docs/operational-runbook.md`.
- **Third-party data:** review terms for ESPN, NCAA mirror, Sidearm sites,
  YouTube, podcasts, radio streams, Google News and outlets. The repository is
  not a legal clearance.

## Backup, recovery and continuity

1. **Database backup:** local and production backup paths use
   `DATA_BACKUP_DIR` and keep seven copies. On-demand command:
   `DATA_DB_PATH=/var/data/mobile-maction.sqlite DATA_BACKUP_DIR=/var/data/backups npm run backup:data`.
2. **Restore:** stop the service, download the chosen backup, replace the live
   SQLite file, remove stale `-wal` and `-shm` files, start the service, then
   verify `/api/health` (`storage.durable: true`), `/api/status`, saved
   snapshots, push subscriptions and security flag counts. Full steps are in
   `docs/deployment.md`.
3. **Source data:** generated player/team data and logos live in Git and can be
   rebuilt with `npm run fetch:stats`; database backups do not cover Git data.
4. **Disaster recovery inputs:** Git repository and commit history, Render
   service/disk, Codemagic and App Store Connect access, Apple/Google signing
   material, admin key, push credentials and off-site backup copies. Losing the
   Android upload key can block updates unless Play App Signing reset is used.
5. **Continuity risks:** single-instance SQLite, one Render region, no automated
   off-site backup, no external log drain, no native crash telemetry and
   dependence on public third-party feeds.

## Known technical debt and key risks

1. **Single-instance architecture:** SQLite and in-memory WebSocket/rate/cache
   state block horizontal scaling. A larger audience needs a shared database,
   shared rate/cache store, WebSocket fan-out and load testing.
2. **Provider coupling:** SIDEARM page templates, MAC calendar RSS, ESPN and
   NCAA endpoints, Google News and outlet feeds can change without notice.
   Some parsers are specialized per sport or school.
3. **Large files:** `TodayPage.tsx`, `SchoolProfile.tsx`, `GameDetails.tsx`,
   `ScenariosPage.tsx`, `server/routes.ts` and `scripts/fetch-mac-stats.mjs`
   carry many responsibilities and are harder to test and change safely.
4. **Duplicated mappings:** school aliases, logos, sports labels and feed URLs
   appear in client data, server services and shared helpers. Consolidate
   incrementally with regression tests.
5. **Test coverage:** service/data/API checks are strong, but browser UI,
   accessibility and end-to-end tests are thin. Physical device, push,
   background audio, native playback and upgrade tests are manual and depend on
   hardware/accounts.
6. **Data quality limitations:** statistical coverage is incomplete for some
   school/sport/season groups; unavailable values are omitted rather than set
   to zero. Duplicate-stat warnings were checked in the 2.0.2 pass, but future
   imports need regular review and source verification.
7. **Documentation drift:** update the README, deployment and release pages
   when the live service or release state changes. Treat deployed facts and the
   chosen commit's records as current.
8. **Legal and rights risk:** trademark/logo use, news full-text reading, video
   embedding, podcast/radio redistribution, name/likeness and historical
   content rights need legal confirmation. No license file exists; package
   `license` says MIT, but owner approval is required before any change.
9. **Notification readiness:** APNs/FCM production setup and delivery are not
   verified on physical devices. Do not promise production-ready push until
   tested.
10. **Android distribution:** no signed AAB or Play Console setup; upload key
    management and Play closed-testing requirements are still owner actions.
11. **Offline resilience:** no full app-shell precache; unvisited lazy screens
    need connectivity. Cache hydration covers selected data and session
    lifetime.
12. **Operational visibility:** no external APM/log drain; beta monitoring is
    in-app and opt-in. Production incident detection relies on Render checks,
    the GitHub uptime workflow and manual review.

## Transfer checklist

- [ ] Transfer or recreate GitHub repository access and protect `main`.
- [ ] Take over or recreate Render service, disk, environment variables and
      `IMPORT_API_KEY`; verify `/api/health`, `/api/status` and
      `/api/operations/diagnostics`. Record the Web Push public key fingerprint,
      redeploy twice and confirm it survives (fix the disk mount first if not).
- [ ] Move/copy the production domain and confirm `VITE_API_BASE_URL` matches.
- [ ] Transfer or recreate Codemagic app, Apple integration, signing
      certificate/profile and `production` environment group.
- [ ] Confirm App Store Connect ownership, agreements, tax/banking, bundle ID,
      SKU, TestFlight group and build history.
- [ ] Create Android Play Console app, upload keystore backup and CI signing.
- [ ] Transfer push credentials (APNs key, Firebase project/service account)
      and verify delivery on real devices.
- [ ] Set support email, privacy/terms contacts and takedown process.
- [ ] Configure off-site backups, Render alerts, log retention and uptime
      notifications.
- [ ] Record known limitations, open issues and data-quality status.
- [ ] Obtain legal review of content, trademark, feed and privacy obligations
      before commercial promotion or transfer.
