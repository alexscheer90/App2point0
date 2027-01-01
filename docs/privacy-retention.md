# Privacy retention and backup governance

Status: Mobile #MACtion 2.2.0, December 31, 2026.

## Retention periods

| Category | Period | Implementation | User control |
|---|---|---|---|
| Cached athletic content | 24 hours | `DATA_CACHE_MAX_AGE_MS` in `persistentCache.ts` | Clear cached content |
| Push subscriptions | Until unsubscribe or invalid token | `pushStore.ts` | Turn off alerts, server deletion |
| Notification delivery records | 14 days | Cleanup in `pushStore.ts` | Removed with subscription |
| Live Activity registrations | Active while following; ended rows removed within 24 hours | `pruneLiveActivities` in `liveActivityStore.ts` | Stop Following, server deletion |
| Live Activity delivery bookkeeping | 14 days after end | Cleanup in `liveActivityStore.ts` | Removed with registration |
| Optional beta usage counts | 120 days | `betaMonitorStore.ts` scheduler | Opt out, server deletion of usage rows |
| Optional beta crash reports | 90 days | `betaMonitorStore.ts` scheduler | Expiry only; no install ID |
| Optional beta feedback | 90 days | `betaMonitorStore.ts` scheduler | Expiry only; no install ID |
| Optional security flags | 30 days | `securityFlagStore.ts` scheduler | Opt out, server deletion |
| Operational error records | Capped and rotated | `errorMonitor.ts` | Not user-controlled |
| Server request metrics | Short operational window | `requestMetrics.ts` | Not user-controlled |
| Database backups | 7 days | `sqliteDb.ts` backup scheduler | Rotation |
| Render/provider logs | Provider retention period | Hosting provider | Not user-controlled |

## Cleanup jobs

- Security flag maintenance runs on a scheduler in `securityFlagStore.ts`.
- Beta retention runs on a scheduler in `betaMonitorStore.ts`.
- Live Activity pruning runs from the service layer and removes ended rows
  older than 24 hours.
- Push cleanup removes invalid subscriptions and old delivery records.
- Cleanup jobs run independently of user activity where implemented and resume
  after server restart because schedulers start in `server/index.ts`.
- Failures are logged with sanitized messages and retried on the next run.

## Backup governance

- Daily SQLite `VACUUM INTO` backups are kept seven deep on the same disk.
- Backups are stored in `DATA_BACKUP_DIR`, defaulting under the data path.
- A restored backup is subject to the same expiry jobs. Deleted
  subscriptions are not recreated as active because the device no longer holds
  the credentials needed to update them, and push delivery failure marks the
  subscription invalid.
- Off-site copies are not automated. Configure Render disk snapshots or an
  external copy job before production reliance.
- Do not change the paid plan, delete a database or reconfigure storage
  destructively without authorization.

## Render persistent storage verification

Before production reliance, verify:

1. The `maction-data` disk is mounted at `/var/data`.
2. `DATA_DB_PATH=/var/data/mobile-maction.sqlite`.
3. `GET /api/health` reports `storage.durable: true`.
4. A test subscription and preference survive a deploy.
5. `/api/status` reports durable storage and expected feeds.

Do not run destructive production tests against existing testers' records.
