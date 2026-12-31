# Operations runbook (Mobile #MACtion 2.1.1)

Date: December 31, 2026. Application version: `2.1.1`.
Production API and web app: `https://mobile-maction-api.onrender.com`.
This runbook explains how another developer or operator can run, monitor,
back up, restore and troubleshoot the service. It contains no credentials.
Use the Render, GitHub, Codemagic and Apple dashboards for secret values.

## 1. Service shape

| Item | Current value |
| --- | --- |
| Host | Render web service `mobile-maction-api`, region `ohio` |
| Runtime | Node 24, one instance, `NODE_ENV=production` |
| Start command | `npm start` (`node dist/index.js`) |
| Health check | `GET /api/health` |
| Database | SQLite on the Render persistent disk (`DATA_DB_PATH`, expected `/var/data/mobile-maction.sqlite`) |
| Backups | Daily `VACUUM INTO` copies in `DATA_BACKUP_DIR` (expected `/var/data/backups`), last 7 kept |
| Build | GitHub Actions CI; Render auto-deploys `main` after CI checks |
| Phone builds | GitHub Actions native debug/simulator builds; Codemagic `ios-testflight` for signed TestFlight |
| Admin key | `IMPORT_API_KEY` (Render dashboard secret) protects `/api/import`, `/api/security/flags`, `/api/beta/*` and `/api/operations/diagnostics` |
| Push | Web Push (VAPID stored in SQLite or env), APNs (`APNS_*`), optional FCM (`FCM_*`) |

Keep one instance. SQLite, WebSocket limits, rate limits, request metrics and
Live Activity locks are in-process. Horizontal scaling needs a shared store
and is outside 2.1.1.

## 2. Daily checks

1. `GET /api/health` returns HTTP 200 with `ok: true`, expected `version`,
   and `storage.durable: true`.
2. `GET /api/status` shows `storage.durable: true`, no feed with
   `status: "down"`, and a recent `lastSuccessAt` for feeds in use.
3. `GET /api/operations/diagnostics` with the admin key returns:
   - `storage.durable`, `databaseSizeBytes`, `databaseWalSizeBytes` and
     `storage.backups.latest`;
   - `api.routes[].count/errors/p50Ms/p95Ms/p99Ms/maxMs` since process start;
   - `errors.count` and the five newest sanitized errors;
   - `feedSummary` and per-feed health;
   - `push.platforms`, sanitized `push.apns` status (`configured`, `keyValid`,
     `keySource`, `keyIdSet`, `teamIdSet`, `bundleId`, `environment`, `error`);
   - `liveActivities.counts` (active, ending, endedLast24h, withToken,
     pushFailures, goneTokens, noToken, totalPushAttempts, totalEndAttempts)
     and `liveActivities.counters` (starts, startFailures, token registrations
     and failures, stops, update/end sent and failed);
   - `engagement` aggregate counts for subscriptions, notification delivery
     status, Live Activity usage, opt-in beta metrics and app-version adoption
     (no tokens, endpoints, install hashes or per-device rows).
4. Compare `/api/push/config` `webPushPublicKey` with the last recorded
   fingerprint after every deploy. The key must not change. A new key means
   the SQLite store was recreated (see section 4).
5. Confirm the newest backup in `storage.backups.latest` is less than 26 hours
   old and note its size.

Sanitized diagnostic output never includes push tokens, activity ids, activity
credentials, private keys, request bodies or database paths. Do not add those
to logs, issues or chat messages.

## 3. Environment variables

Set values in the Render dashboard. Names only are listed in `.env.example`
and `docs/deployment.md`.

Required for production: `NODE_ENV=production`, `DATA_DB_PATH=/var/data/mobile-maction.sqlite`,
`DATA_BACKUP_DIR=/var/data/backups`, `IMPORT_API_KEY` (generated secret).

Push:
- Web Push: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` optional;
  when unset the server generates a pair once and stores it in SQLite.
- APNs: `APNS_KEY` or `APNS_KEY_FILE`, `APNS_KEY_ID`, `APNS_TEAM_ID`,
  `APNS_BUNDLE_ID=CSC-POD.MAC-APP-Like-ESPN`, `APNS_PRODUCTION=true`.
- FCM: `FCM_SERVICE_ACCOUNT_JSON` or `FCM_SERVICE_ACCOUNT_FILE`.
- Optional rights fallback: `NEWS_READER_MODE=summary` limits the in-app
  article reader to a short publisher-attributed excerpt plus external link;
  unset keeps the current full reader.

Never paste secret values into Git, docs, issues, screenshots, build logs or
chat. If a key is exposed, rotate it first, then remove it from history only
under owner direction.

The server logs one sanitized line at startup:
`Push configuration: web=... ios=... android=... apnsEnvironment=... apnsKeyValid=...`.
It never logs key text, key file contents, tokens or JWT values.

## 4. Database persistence verification (owner approval required)

The 2.1.1 verification found that the production Web Push public key changed
after Render deploys, even though `/api/health` reported `storage.durable: true`.
That means the service likely started with an empty or temporary database on
each deploy. Do not delete, reset or replace production data without owner
authorization.

Required Render configuration (check the Render dashboard, not only
`render.yaml`):

| Setting | Expected |
| --- | --- |
| Service | `mobile-maction-api` |
| Plan | paid plan that supports persistent disks (`1c-2g` in `render.yaml`) |
| Persistent disk | `maction-data` |
| Disk mount | `/var/data` |
| `DATA_DB_PATH` | `/var/data/mobile-maction.sqlite` |
| `DATA_BACKUP_DIR` | `/var/data/backups` |

Verification procedure, with owner approval before any restart:

1. Back up the current database (`npm run backup:data` in a Render shell or
   wait for the daily backup) and record the backup name and size.
2. Record sanitized counts with the admin key from diagnostics or a read-only
   SQL query: push subscriptions, push preference rows, live activity rows,
   VAPID key presence, notification event/dedupe rows and security flags.
   Do not print tokens or full subscription data.
3. Record the `webPushPublicKey` fingerprint (SHA-256 prefix of the public
   key, or first 8 characters) from `/api/push/config`.
4. Confirm one designated test-device subscription exists and will not be
   re-registered.
5. Restart or redeploy the service (Render **Manual Deploy** or a small commit
   on `main`).
6. After the restart, confirm the same counts, same VAPID fingerprint, and that
   the existing physical test device still receives a test alert without
   re-registering.
7. Repeat once more after a second restart or deployment.
8. Restore the chosen backup into an isolated database path and start a
   separate local server to confirm it opens, has the same counts and serves
   `/api/health` and `/api/status`.
9. If the key changes on a deploy, stop and fix the disk mount or
   `DATA_DB_PATH` in Render. Until then, tell testers that subscriptions and
   active Live Activities can be lost on every deploy and treat monitoring as
   degraded.

`storage.durable: true` only proves the SQLite worker opened a file. It does
not prove the file is on the persistent disk.

## 5. APNs credential rotation

The backend supports replacing APNs credentials without a new native app build.

1. In Apple Developer, create a new APNs auth key (`.p8`) for the team, note
   its Key ID. Enable Push Notifications for `CSC-POD.MAC-APP-Like-ESPN` and
   confirm the widget bundle ID exists.
2. In Render → Environment, update `APNS_KEY` or `APNS_KEY_FILE`, `APNS_KEY_ID`,
   `APNS_TEAM_ID`, `APNS_BUNDLE_ID=CSC-POD.MAC-APP-Like-ESPN`, and
   `APNS_PRODUCTION=true`. Save; Render restarts the service.
3. Check startup logs for `Push configuration: ... ios=true apnsKeyValid=true`.
   A bad key reports `apnsKeyValid=false` with a generic error. The key parser
   validates the private key at configuration time.
4. Call `/api/operations/diagnostics` with the admin key and confirm
   `push.apns.configured: true`, `keyValid: true`, `environment: "production"`.
5. Send a test alert from a physical test device and start a live game to
   exercise both the alert topic and the `.push-type.liveactivity` topic.
6. Confirm the new key delivers. Only then revoke the old APNs key in Apple
   Developer.
7. Existing devices keep working with the same app build and bundle ID.

Authentication behavior: the server builds an APNs provider JWT, caches it for
at most 45 minutes, and keys the cache to the key, Key ID and Team ID. On
`ExpiredProviderToken`, `InvalidProviderToken`, `MissingProviderToken` or
`TooManyProviderTokenUpdates`, it clears the JWT and cached configuration, then
retries once with a fresh token. A key file changed on disk is re-read on that
retry; a changed Render variable normally arrives with a service restart.

The old key created during 2.1.0 setup must be treated as potentially exposed
and revoked by the owner after the new key passes delivery checks. Never print
the private key or full provider JWT.

FCM: set the Firebase service account JSON/file in Render, confirm
`push.platforms.android: true` and `push.fcm.configured: true`, then test on a
physical Android device. FCM is not configured as of 2.1.1 (`android: false`),
so Android Live Activities stay disabled with an explanation.

## 6. Monitoring and alerts

### Built-in endpoints

- `GET /api/health` — liveness, version, `storage.durable`. Fast, no provider
  or database work; exempt from the global rate limit.
- `GET /api/status` — public feed health, error count, durable flag, security
  flag summary.
- `GET /api/operations/diagnostics` — admin-only sanitized operational view;
  rate limited to 60 requests/minute. Returns 403 without the correct key and
  404 in production when `IMPORT_API_KEY` is unset.
- `GET /api/beta/metrics` and `/api/beta/summary` — admin-only beta engagement
  and API timings (see `docs/beta-monitoring.md`).

### Metrics covered

| Need | Where |
| --- | --- |
| API availability and response times | `/api/health` uptime workflow; `api.routes[].p50Ms/p95Ms/p99Ms/maxMs` in diagnostics |
| Database availability and persistence status | `/api/health` and `/api/status` `storage.durable`; prepare to compare VAPID fingerprint manually |
| Database size | diagnostics `storage.databaseSizeBytes` and `databaseWalSizeBytes` |
| Backup completion | diagnostics `storage.backups.latest` name/time/size and count |
| Sports provider and news provider health | `/api/status` `feeds`; diagnostics `feedSummary` |
| Sports data freshness | `lastSuccessAt` per feed and game `lastUpdated`; client stale indicators |
| APNs / FCM delivery failures | diagnostics `push.platforms`, `push.apns`, `liveActivities.counts.pushFailures`, `liveActivities.counters.updatesFailed/endsFailed`; server sanitized logs |
| Invalid or expired tokens | diagnostics `liveActivities.counts.goneTokens`; subscriptions reported as gone are removed |
| Active Live Activity counts | diagnostics `liveActivities.counts` |
| Failed activity registrations | diagnostics `liveActivities.counters.startFailures/tokenFailures`, `noToken`; `/api/status` error count |
| Notification queue/processing delays | notification engine runs once a minute and uses provider timestamps; diagnostics API timings and `errors` cover server stalls. Push service has no persistent queue; delivery records show sent/failed/gone |
| Application and server exceptions | diagnostics `errors.count/recent`; Render logs; beta JavaScript crash reports (opt-in) |

### Alert setup (no new paid services required)

1. Set the GitHub repository variable `PRODUCTION_API_URL` to
   `https://mobile-maction-api.onrender.com`. The scheduled workflow
   `.github/workflows/uptime-check.yml` runs every 10 minutes, checks
   `/api/health` and `/api/status`, requires `storage.durable: true` and no
   `down` feed, and opens or updates the `Production health check failed`
   issue. GitHub sends failed-workflow email according to notification
   settings.
2. In Render, enable deploy-failure, service-unhealthy and disk-usage alerts to
   the owner's email. Render's health check restarts an unhealthy service.
3. **Backup failure alert:** the app logs `Database backup failed:` on failure;
   use Render log-based alerts if the plan supports them. Otherwise check
   `storage.backups.latest.createdAt` in the daily check; if it is older than
   26 hours, open an incident.
4. **Provider outage alert:** the uptime workflow fails when a feed is `down`.
   For warning-level `degraded` feeds, check `/api/status` in the daily review.
5. **Log retention:** Render keeps logs for a limited period. If longer
   retention is required, add an HTTPS log drain in Render (owner account and
   possible cost). Do not purchase a plan or add a paid service without owner
   approval.
6. **Off-site backups:** the seven daily copies sit on the same Render disk.
   Download a copy from Render or copy it to owner-approved storage on a
   schedule. Do not store copies in Git.
7. **Uptime workflow verification:** run the workflow once manually after the
   variable is set and confirm the issue alert path works.

## 7. Troubleshooting

- **`storage.durable: false`:** the SQLite worker could not open the database.
  Check disk mount, permissions, `DATA_DB_PATH`, disk space and Render logs for
  `Durable store unavailable`.
- **Web Push key changes after deploy:** fix the persistent disk and env as in
  section 4; existing browser subscriptions are invalid until re-registered.
- **APNs `ios: false`:** missing `APNS_KEY*`, `APNS_KEY_ID` or `APNS_TEAM_ID`;
  check diagnostics `push.apns.error`. A malformed key reports
  `APNs private key is not valid.`
- **APNs delivery fails with `BadTopic`/`DeviceTokenNotForTopic`:** confirm
  `APNS_BUNDLE_ID=CSC-POD.MAC-APP-Like-ESPN`, that the signing profile has
  production `aps-environment`, and that the device installed a TestFlight or
  App Store build. Xcode debug builds need `APNS_PRODUCTION=false`.
- **Follow Live says tracking is unavailable:** confirm the installed build is
  2.1.1+, `/api/push/config` reports `platforms.ios: true`, and iOS Settings
  has Live Activities enabled. A missing native plugin gives an update
  message.
- **Active Live Activity lost after deploy:** verify Render persistence first.
  The server row is gone if the database recreated; the client ends the orphan
  card on launch if status returns 404.
- **`/api/operations/diagnostics` returns 403:** send the `x-import-key`
  header or `Authorization: Bearer <key>` with the Render admin key. It returns
  404 in production when `IMPORT_API_KEY` is unset (intentional).
- **Too many 429s:** per-IP limits are 300/min global `/api`, 120/min Live
  Activities, 60/min push, 60/min operations diagnostics, 180/min beta
  monitoring. `/api/health` is exempt from the global limit.
- **Provider hangs:** services have bounded timeouts and return structured
  503/502 or stale data; see `docs/stress-test-report.md`.

## 8. Backup, restore and deployment recovery

- **On-demand backup:** `DATA_DB_PATH=/var/data/mobile-maction.sqlite DATA_BACKUP_DIR=/var/data/backups npm run backup:data`.
- **Restore:** stop/suspend the service, download the chosen backup, replace
  the live SQLite file, remove stale `-wal`/`-shm` files, start the service,
  then check `/api/health`, `/api/status`, diagnostics counts, saved snapshots,
  push subscriptions, Live Activity rows and security flag counts.
- **Failed deploy rollback:** Render **Deploys → Rollback** to the last good
  deploy, or `git revert` a bad commit on `main` and let CI/Render redeploy.
  Do not rewrite shared branch history.
- **After every deploy:** run the checklist in `docs/deployment.md` section 6,
  including the VAPID key comparison, and inspect diagnostics for a spike in
  `errors` or `liveActivities.counts.pushFailures`.
- **Rollback safety:** schema changes in 2.1.1 are additive
  (`live_activities.activity_secret_hash`); older code ignores the column.
  Existing 2.0.x and 2.1.0 beta clients keep working.

## 9. Routine maintenance

- Weekly: review `/api/operations/diagnostics` errors and feed health; check
  backup copies and test one restore per quarter; confirm Render disk use is
  below alert threshold; confirm `PRODUCTION_API_URL` workflow is green.
- Monthly: review dependency audit (`npm run verify:deps`), review APNs key age
  and old-key revocation, check TestFlight/Play certificate expiry, review
  `docs/content-ownership.md` open rights items.
- Before a release: follow `docs/release-process.md` and
  `docs/v2.1.1-verification-report.md` physical-device checklist.
