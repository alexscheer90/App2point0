# Production deployment

Status: **deployed on Render.** Production runs at
`https://mobile-maction-api.onrender.com` and auto-deploys from `main`. On
code commit `b6e04b3`, `/api/health` returned
`{"ok":true,"version":"2.1.1","storage":{"durable":true}}` and production
read-only smoke passed 47 checks (7 admin/write checks skipped by design), up
from the 2.0.2 release. This page is the setup and recovery runbook for the
Render Blueprint (`render.yaml`), which creates one Node 24 web service with
HTTPS, WebSockets, a persistent SQLite disk and a generated admin key.

**2.1.1 status and storage check:** production serves 2.1.1 (iOS Live
Activities registration, bundled widget logos and token sync fix). APNs is
configured (`/api/push/config` reports `web: true`, `ios: true`) and FCM is
not configured (`android: false`). **Observed persistence issue:** the Web
Push public key returned by `/api/push/config` changed again after the 2.1.1
Render deploy (`BHTk…` to `BJG3…` to `BMA2…` to `BDWW…`); it had also changed
after the earlier `455fc9c` deploy (`BO2P…` to `BKu6…`). A local restart with
the same SQLite file keeps the key, so the production service is still
starting with an empty database on deploy. Confirm the `maction-data` disk is
attached at `/var/data` and `DATA_DB_PATH=/var/data/mobile-maction.sqlite`, then
redeploy and confirm the key stays the same across two restarts. A changing
key invalidates existing Web Push subscriptions and loses alert subscriptions
and Live Activity rows/tokens on every deploy, including active Live Activities
during a score update window. Follow the exact Render dashboard fix and the two-deploy persistence
verification commands in `docs/operational-runbook.md` section 4; do not
delete or replace production data without owner authorization. The APNs/FCM setup and step-by-step
instructions are in `docs/push-notifications-live-activities-setup.md`; keep
one instance because notification dedupe, Live Activity state and subscriptions
live in SQLite. The 2.1.1 verification results are in
`docs/v2.1.1-verification-report.md`; operations, alerts, APNs rotation and
recovery are in `docs/operational-runbook.md`.

## What runs in production

One Node 24 process serves:

- the built web app (`dist/public`) and public `/privacy`, `/support` pages;
- the API and the WebSocket endpoint (`/ws`) on the same HTTPS origin;
- the SQLite durable store through the worker thread;
- the daily backup scheduler and security-flag maintenance scheduler.

Keep **one instance**. SQLite and the in-memory WebSocket limits and rate
limits are not shared across instances. A persistent disk also disables Render
zero-downtime deploys, so each deploy causes a short restart. After the restart,
saved snapshot data is served stale and verified again in the background.

## 1. Create the backend service (Render)

A Render persistent disk needs a paid service plan; Render free web services
cannot attach a disk. `render.yaml` uses the `1c-2g` plan (legacy name
`standard`; 1 CPU and 2 GB RAM) with a 1 GB disk, which Render prices
separately. Render has no 1 GB web-service plan; `1c-2g` is the smallest plan
that meets the 1 GB memory minimum for the beta.

1. Create a Render account and connect the GitHub repository
   `alexscheer90/App2point0`.
2. In Render, choose **New → Blueprint** and select this repository. Render
   reads `render.yaml` and shows one web service, `mobile-maction-api`, in the
   `ohio` region.
3. Confirm the `maction-data` disk (mount path `/var/data`, 1 GB) and apply the
   Blueprint.
4. Open the service's **Environment** page and copy the generated
   `IMPORT_API_KEY`. Render generates a strong value; it is not stored in Git.
   This key protects admin imports, the security-flag list, and the beta
   monitoring endpoints. Never put it in a URL or a phone build.
5. Wait for `/api/health` to return HTTP 200. The production service address is
   `https://mobile-maction-api.onrender.com` (shown in the dashboard for the
   `mobile-maction-api` service).
6. Check these routes on the public address:
   - `/api/health` returns `{ "ok": true, ... }`;
   - `/api/status` returns feed health and `storage.durable: true`;
   - `/privacy` and `/support` load without the app bundle;
   - `/api/beta/metrics` and `/api/beta/summary` with the admin key return
     `{ "ok": true, ... }`;
   - `/api/beta/metrics` and `/api/beta/summary` without the key return 403.

If the Blueprint tool reports an error, the following dashboard settings match
`render.yaml`:

| Setting | Value |
| --- | --- |
| Type | Web Service |
| Runtime | Node |
| Compute plan | `1c-2g` (1 CPU, 2 GB RAM) |
| Build command | `npm ci --no-audit --no-fund && npm run build` |
| Start command | `npm start` |
| Health check path | `/api/health` |
| Disk mount path | `/var/data` |
| Disk size | 1 GB |

## 2. Production environment variables

Set these in the Render dashboard (or the Blueprint). Secrets stay in the
dashboard, never in Git, `render.yaml` values, or phone builds.

| Variable | Production value | Notes |
| --- | --- | --- |
| `NODE_VERSION` | `24` | Node 24 is required for built-in SQLite. |
| `NODE_ENV` | `production` | Closes admin routes when no admin key is set; turns off Vite dev mode. |
| `DATA_DB_PATH` | `/var/data/mobile-maction.sqlite` | Must be inside the persistent disk mount. |
| `DATA_BACKUP_DIR` | `/var/data/backups` | Daily backups kept seven deep on the disk. |
| `IMPORT_API_KEY` | generated secret | Admin imports, security flags, beta monitoring and `/api/operations/diagnostics`. |
| `NEWS_READER_MODE` | optional: `summary` | Optional rights-safety fallback. `summary` limits the in-app article reader to a short publisher-attributed excerpt plus external link; unset/full keeps the current full reader until the owner decides. |
| `CORS_ORIGINS` | blank or a comma-separated list | Blank is fail-closed: same-origin website calls and phone origins `capacitor://localhost` and `https://localhost` are allowed; other origins must be listed. |
| `SUPPORT_EMAIL` | optional | Defaults to `Mobilemaction@gmail.com`. |
| `NCAA_API_BASE` | optional | Defaults to `https://ncaa-api.henrygd.me`. |
| `NCAA_OFFICIAL_BASE` | optional | Defaults to `https://sdataprod.ncaa.com` (box score fallback). |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | optional | If empty, the server creates a Web Push key pair on first start and stores it in SQLite. |
| `FCM_SERVICE_ACCOUNT_JSON` or `FCM_SERVICE_ACCOUNT_FILE` | optional | Android alerts and Live Activity data messages; full service account JSON on one line, or a path on `/var/data`. Set only when a Firebase service account exists. |
| `APNS_KEY` or `APNS_KEY_FILE` | optional | iPhone alerts and Live Activity updates; `.p8` key text (real newlines or literal `\n`) or a path on `/var/data`. Secret; never commit. |
| `APNS_KEY_ID`, `APNS_TEAM_ID` | optional | Key ID and Team ID for the APNs key. |
| `APNS_BUNDLE_ID` | `CSC-POD.MAC-APP-Like-ESPN` | APNs topic for alerts and base topic for Live Activities (`.push-type.liveactivity`). Must match the iOS bundle ID, not the Android package. |
| `APNS_PRODUCTION` | `true` | `true` for TestFlight/App Store; `false` only for Xcode sandbox builds. |
| `APNS_HOST` | optional | Leave unset: defaults to `api.push.apple.com` (production) or `api.sandbox.push.apple.com` (`APNS_PRODUCTION=false`). |
| `PORT` | supplied by Render | Do not set manually. The server binds `0.0.0.0`. |
| `APP_PUBLIC_STORE`, `APP_TESTER_VERSION`, `APP_LATEST_VERSION`, `APP_MIN_VERSION` | unset during beta | Update notice settings. Leave unset for TestFlight; see `docs/app-updates.md`. |

Build-time phone settings (not server secrets):

- `VITE_API_BASE_URL` — the public HTTPS backend address, compiled into the app.
- `VITE_PUBLIC_WEB_URL` — optional public website origin for share links.
- `VITE_SUPPORT_EMAIL` — optional support address.

See `.env.example` for the full local list.

## 3. Configure the phone apps with the production URL

The production API address is `https://mobile-maction-api.onrender.com`.
Native builds default to this address and phone builds use it when
`VITE_API_BASE_URL` is empty. To verify a build with this address:

1. Run the **Native app builds** workflow by hand
   (`Actions → Native app builds → Run workflow`).
2. Keep `api_base_url` at `https://mobile-maction-api.onrender.com` (no
   trailing path, credentials or admin key).
3. Download the artifacts from the run page:
   - `android-debug-apk` (zip with `app-debug.apk`);
   - `ios-simulator-app` (zip with an unsigned `App.app`).
4. For a local build, set the same value before syncing:

   ```bash
   VITE_API_BASE_URL=https://mobile-maction-api.onrender.com npm run cap:sync
   ```

The WebSocket address is derived automatically: an `https://` API base becomes
`wss://`. Signed release builds use the same `VITE_API_BASE_URL` value with the
release steps in `docs/release-process.md`.

## 4. Persistent storage and backups

- The SQLite file holds push subscriptions and preferences, notification
  event/dedupe and delivery records, Live Activity rows and their separate
  push tokens, game alerts, feed health, recent server errors, saved feed
  snapshots, cached games, security flags, beta monitoring rows, beta crash
  reports and beta feedback. The daily backup includes the 2.1.0 tables.
- The backup scheduler writes a consistent copy about one minute after startup,
  then once every 24 hours. It keeps the last seven copies and removes expired
  security flags first.
- The beta retention task removes expired beta usage, crash and feedback rows
  90 seconds after startup and every six hours. It retries after 15 minutes
  if a run fails. This runs even when no new beta events arrive.
- Run a backup on demand from a Render shell or locally:

  ```bash
  DATA_DB_PATH=/var/data/mobile-maction.sqlite \
  DATA_BACKUP_DIR=/var/data/backups \
  npm run backup:data
  ```

- **Off-site copies are not automated by the app.** The seven daily copies sit
  on the same Render disk. Before inviting testers, enable Render disk snapshots
  (if available on the plan) or download `/var/data/backups` to separate storage
  on a schedule. Record who checks the backup and how often.
- Backups are limited to the database. Feed snapshots and games are inside it;
  generated source data (`server/data/macPlayers.ts`, team stats, logos) is in
  Git and does not need a database backup.

### Restore procedure

1. Stop or suspend the Render service so nothing writes to SQLite during the
   restore. Take one more backup first if the database still opens.
2. Download the chosen backup file from `/var/data/backups`.
3. Replace `/var/data/mobile-maction.sqlite` with the backup copy. Remove
   stale `/var/data/mobile-maction.sqlite-wal` and `-shm` files if present.
4. Start the service and check `/api/status` (`storage.durable: true`), saved
   standings/news snapshots, push subscriptions and security flag counts.
5. If the restore came from before a deployment, roll back the service code to
   the matching commit (see `docs/release-process.md`). The schema is additive,
   but test admin reads before announcing recovery.

### Restart and backup-restore check (local, December 24, 2026)

An end-to-end check ran on the `416e675` production build with a temporary
database:

1. The server wrote beta events, beta feedback and a crash report, then loaded
   real standings, MAC calendar and Toledo news to save feed snapshots.
2. The server stopped and `npm run backup:data` wrote a consistent backup.
3. The backup was copied to a second database path and started with outbound
traffic sent to a refused proxy to simulate a provider outage.

Result: `RESTART_RESTORE_OK`.

- `/api/health` returned 200 and `/api/status` reported `storage.durable: true`.
- Beta rows survived the backup restore: 1 active user today and this month,
  1 feedback row, 1 crash row, and features `app_open` and `scores`.
- Saved standings returned 200 with `stale: true`, 13 football rows and the
  original success time `2026-12-24T16:17:22.826Z`.
- Saved calendar returned 200 with `stale: true`, 714 games and the original
  success time `2026-12-24T16:17:24.894Z`.
- Saved Toledo news returned 80 stories with no provider access.

`npm run test:services` also closes and reopens the database for durable store,
security-flag, game-cache and scoreboard-snapshot checks. Repeat the smoke test
against a fresh database after any storage change. After the `c10b4e2` deploy,
production `/api/health` returned version `2.0.2` and `storage.durable: true`,
and `/api/status` passed the read-only smoke check; repeat this checklist after
future deploys.

## 5. Monitoring, uptime and error reporting

Existing server endpoints:

- `GET /api/health` — fast liveness check; no provider or database work. It
  returns `{ ok: true, uptime, version, storage: { durable } }`. Use it as the
  Render health check and as the target of an external uptime monitor; the
  `storage.durable` flag lets a monitor alert when SQLite storage is unavailable
  even though the API still answers HTTP 200.
- `GET /api/status` — feed health (`ok`, `degraded`, `down`, last success time),
  recent error count and `storage.durable`. It does not return security report
  counts; those are admin-only diagnostics.
- `GET /api/operations/diagnostics` (admin key) — sanitized operational view:
  API p50/p95/p99/max timings, request/error counts, database durable flag,
  size and latest backup, feed health, push platform/APNs key status, Live
  Activity counts/counters, memory usage and recent error summaries. 60/min,
  no-store, 403 without key, 404 in production when no admin key is set.
- `GET /api/beta/metrics` (admin key) — daily/monthly active beta users,
  retention, feature use, crash and feedback counts, plus in-memory API route
  counts, percentiles/average/max duration and 4xx/5xx counts since process start.
- `GET /api/beta/summary` (admin key) — one summary with engagement, errors,
  feedback, feed reliability and API timings. `npm run beta:summary` prints it
  as readable Markdown.
- `GET /api/beta/crashes` and `GET /api/beta/feedback` (admin key) — recent
  opt-in error reports (sensitive text redacted) and in-app beta feedback.

### Scheduled GitHub uptime check

`.github/workflows/uptime-check.yml` runs every 10 minutes. Set the repository
variable `PRODUCTION_API_URL` (Settings → Secrets and variables → Actions →
Variables) to `https://mobile-maction-api.onrender.com` to activate it. The job
checks out the repo
and runs `node scripts/check-production-health.mjs`, which:

- requests `/api/health` up to three times and requires HTTP 200, `ok: true`
  and `storage.durable: true`;
- requests `/api/status` up to three times and requires HTTP 200, `ok: true`,
  `storage.durable: true` and no feed with `status: "down"` (the log lists the
  down feeds and their last success time);
- keeps checking `/api/status` even when `/api/health` fails, so the alert
  names both the health failure and the database or feed cause;
- fails on network errors, provider HTTP errors, invalid JSON and timeouts.

A false or missing `storage.durable` flag fails the job even when `/api/health`
still answers HTTP 200, so an unavailable durable database produces an alert.
On failure, the workflow fails and opens or comments on the issue
`Production health check failed` with the failed run link. GitHub sends
failed-workflow email according to each user's notification settings. Until
the variable is set, the job skips without error. This check runs outside
Render, so it can report a full service outage, database storage failure or a
feed failure. Render's own health check restarts an unhealthy service.

`node scripts/verify-uptime-checks.mjs` checks the alert logic against
simulated database failure (HTTP 200 with `storage.durable: false`), missing
storage flags, down feeds, 503/502 provider errors, invalid JSON, request
timeouts, recovery after a temporary 503, the CLI skip when the URL is unset,
and real local mock HTTP servers. It runs as part of `npm run test:services`.
The simulated responses are not a live alert test; after `PRODUCTION_API_URL`
is set, run the workflow once against the live URL.

Owner actions for monitoring:

- set the repository variable `PRODUCTION_API_URL` to
  `https://mobile-maction-api.onrender.com` so the scheduled uptime workflow
  starts running;
- configure Render deploy-failure, disk-usage and service alert recipients in
  the Render dashboard (and an external uptime service if one is preferred);
- add a log retention/drain destination if logs must be kept longer than
  Render's default.

Error records are stored in SQLite without request bodies. Beta route bodies
are excluded from the request log. See `docs/beta-monitoring.md` for the beta
monitoring details and privacy limits.

## 6. Restart and deployment recovery checklist

After each production deploy or host restart:

1. `/api/health` returns 200 within the Render health-check window.
2. `/api/status` shows `storage.durable: true` and the expected feed states.
3. Saved standings, calendar, news and score snapshots appear as stale copies
   until a provider read succeeds, then turn fresh.
4. Shared game links still open, and push subscriptions remain listed.
5. Beta monitoring writes one test event/feedback on a temporary test install
   only if you intend to keep test rows; otherwise check metrics counts only.
6. Admin routes reject a missing key with 403 and accept the dashboard key.
7. Logs show no `uncaughtException` or `[ADMIN ALERT] Durable store unavailable`. If the database cannot open, `storage.openFailure` reports `corruption`, `permission`, `filesystem`, `connectivity` or `unknown`; the server preserves all database/WAL/SHM files and never recovers automatically. Follow `docs/operational-runbook.md` section 8 for an administrator-authorized restore from a verified backup.
8. Compare `/api/push/config` `webPushPublicKey` before and after the deploy:
   it must not change. A new key means the SQLite store was recreated (check
   the persistent disk and `DATA_DB_PATH`), and existing push subscriptions
   will need to register again.

## Current status and owner actions

- The production service `mobile-maction-api` is live on Render at
  `https://mobile-maction-api.onrender.com` (version `2.1.1`, SQLite store
  available) and auto-deploys from `main`.
- **Owner action:** verify the Render persistent disk is mounted at
  `/var/data` and `DATA_DB_PATH=/var/data/mobile-maction.sqlite`, because the
  Web Push public key changed after the 2.1.1 deploys (latest observed prefix
  `BDWW…`). Confirm the key survives two restarts/deploys per
  `docs/operational-runbook.md` section 4; otherwise push subscriptions and
  Live Activity records/tokens are lost on every deploy.
- APNs is configured (`/api/push/config` reports `ios: true`). To enable
  Android Live Activity, set FCM credentials in Render
  (`FCM_SERVICE_ACCOUNT_JSON` or `FCM_SERVICE_ACCOUNT_FILE`) as described in
  `docs/push-notifications-live-activities-setup.md`, then confirm
  `/api/push/config` shows `android: true`.
- Set `PRODUCTION_API_URL` to activate the scheduled uptime workflow and
  configure any external alert recipients.
- Off-site backup storage and any external log drain need owner accounts.
  Render service alerts are configured in its dashboard.
- Production read-only smoke skipped the 7 admin/write checks by design; run
  the admin/write smoke with the Render dashboard `IMPORT_API_KEY` when needed.
