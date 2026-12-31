# Stress test report

Main run date: December 24, 2026
Code: stability work committed as `b5f7500`, production bundle `dist/index.js`
Repeat run: December 24, 2026, commit `416e675` (score timestamp, NCAA box
score fallback and beta monitoring changes)
Harness: `scripts/stress-test.mjs` (`npm run stress`)

The harness builds the production bundle, starts the production server with an
isolated SQLite database, and measures HTTP load, WebSocket storms, database
contention and provider outages. It changes no app code. The main run took
116.8 seconds and had 0 harness errors. The previous run (`bc1ed6c`, before the
stability work) is included for comparison.

## Repeat run on commit `416e675`

The provider-outage and stability checks were repeated after the final beta
fixes: score timestamps, NCAA box score fallback and opt-in beta monitoring.
The run exited 0 with 0 harness errors. All correctness checks passed. The
outage and protection results matched the main run; raw throughput was lower
on this shared 2-vCPU VM during the repeat, and no request failed.

| Check | Main run (`b5f7500` code) | Repeat run (`416e675`) |
| --- | --- | --- |
| SQLite write lock | 503 after 642.9 ms; health max 13.55 ms; recovery 201 | 503 after 668.08 ms; health probe max 104.7 ms; recovery 201 |
| HTTP health ramp, c=500 | 2,238.0 req/s, p95 392.36 ms, all 200 | 1,170.5 req/s, p95 1,410.91 ms, all 200 (2,760 requests) |
| Roster load | 800 x 200, 622.7 req/s, p95 435.19 ms | 800 x 200, 737.7 req/s, p95 111.28 ms |
| Status load | 300 x 200, 1,831.2 req/s, p95 24.49 ms | 300 x 200, 1,708 req/s, p95 19.71 ms |
| 400 flag writes | 400 x 201, 218.5 writes/s, p95 190.09 ms | 400 x 201, 42 writes/s, p95 666.07 ms |
| WebSocket 50,000-message flood | 6,000 PONG, 100 rate-limit errors, 100 closes 1008, health max 161.89 ms | 6,000 PONG (of 50,000), 100 rate-limit errors, 100 closes 1008, health max 113.29 ms |
| WebSocket per-IP / attempt caps | 100/102 and 180/200 | 100/102 and 180/200 |
| WebSocket idle sockets | 1000/1000 closed `Idle timeout`, kept-alive open | 1000/1000 closed, kept-alive open |
| Payloads 1 / 16 / 101 MiB | rejected 1009 | rejected 1009; RSS about 506.8 MB |
| Fast 502 score burst | 40 x 200, 1 provider call | 40 x 200, 1 provider call |
| Hanging provider wall time | 15.25 s, health max 166.43 ms, all 200 | 15.14 s, 97 health samples all 200, p50 2.66 ms, p95 25.98 ms, max 103.24 ms |
| Hanging school schedule | 502 in 5.19 s | 502 in 5.13 s |
| Hanging standings / calendar / news / scores | 10.2 to 12.2 s bounded; shared calls | 503/200 as expected, p95 11.39 s / 10.12 s / 12.17 s / 12.16 s; shared calls |
| Hanging podcast / highlights / fan blogs | 15.20 s / 8.20 s / 12.22 s | 15.12 s / 8.12 s / 12.29 s |

HTTP health ramp at c=500 and flag-write throughput were lower than the main
run. The VM is shared and both the harness and server run on the same 2 vCPUs;
every health request returned 200 and every flag write returned 201, so the
repeat shows no failed request. Absolute throughput should be checked again on
the production host after deployment. The full repeat JSON is not committed;
key values are listed here.

The main server runs with lower WebSocket limits so idle cleanup is visible in
the 65-second idle check: heartbeat every 1000 ms and idle timeout 4000 ms.
Production defaults are 30 s and 300 s (`WS_HEARTBEAT_INTERVAL_MS`,
`WS_IDLE_TIMEOUT_MS`).

## Environment

| Item | Value |
| --- | --- |
| Node | v24.22.1 |
| CPU / RAM | 2 vCPU, 3911 MB total |
| Server | `dist/index.js`, `NODE_ENV=production`, loopback `127.0.0.1` |
| Database | fresh temporary SQLite file per server |
| WebSocket run | 1000 clients across 10 source IPs, 65 second idle check |
| Provider outage | local outbound proxy: fast 502 or held connection |

The client and server shared the same two CPUs. Absolute throughput will differ
on production hardware. The provider outage tests were fault injection through
the server's proxy settings. No real provider was called by the outage servers.

## Results against the previous run

| Area | Previous run (`bc1ed6c`) | Final run |
| --- | --- | --- |
| SQLite write lock | POST 500 after 10.07 s; waiting `/api/status` ECONNRESET at 9.67 s; health blocked 10.03 s | POST 503 `The store is busy` after 642.9 ms; `/api/status` 200 in 242.8 ms; health probe max 13.55 ms during the lock; recovery write 201 in 35.0 ms |
| WebSocket large flood | 50,000 PONG, health max 2,271.6 ms, log +1,750,093 bytes | 6,000 PONG (60 per socket), 100 `rate_limited` errors, 100 closes 1008, health max 161.89 ms, log +279 bytes |
| WebSocket malformed storm | 2,000 bad messages accepted; log +1,949,337 bytes | 20 sockets closed 1008 after 10 invalid messages; server still answers PING; health max 68.94 ms, log +651 bytes |
| WebSocket idle sockets | 900/900 still open after 65 s | 1000/1000 closed with code 1000 reason `Idle timeout`; kept-alive socket stayed open |
| WebSocket payload | 101 MiB rejected 1009; 16 MiB accepted and raised RSS 48 MB | max payload 16 KiB: 4 KiB accepted, 1/16/101 MiB rejected 1009; RSS 511.8 to 519.9 MB across the 101 MiB reject |
| First-launch standings RSS | 410.7 MB after warmup, 645.3 MB after all main tests | 359.2 MB after warmup, 508.0 MB after all main tests |
| Server log after main tests | 5.69 MB | 1.58 MB |
| Hanging school schedule | 30 s client timeout, 2 attempts | 5.19 s, 502 with Retry-After |
| Hanging standings/calendar/news | 12 to 21 s waits, 1:1 provider fan-out on standings and calendar | 10.2 to 12.2 s bounded waits, shared provider calls |
| Fast 502 empty 200s | news, calendar and highlights answered empty 200 | news, calendar and highlights answer structured 503; scores 200 carries `stale`, `unavailable` and `lastSuccessAt` |

## HTTP limits

### Rate limits (same client IP)

| Route | Limit | First 429 | Result |
| --- | --- | --- | --- |
| Global `/api` limiter | 300/min | Request 301 | 300 x 200, 10 x 429 |
| `/api/espn/game-stats` | 60/min | Request 61 | 60 x 200, 5 x 429 |
| `/api/security/flags` | 30/min | Request 31 | 30 x 200, 5 x 429 |

The first 429 response carried `Retry-After: 60`. A request from a new IP after
the limit got HTTP 200. `/api/health` is exempt from the global limiter.

### Request body size

| Body | Result |
| --- | --- |
| 82,101 bytes JSON | 201 Created |
| 133,302 bytes JSON | 413 `request entity too large` |
| Broken JSON | 400 `Expected ',' or '}' ...` |

### Capacity at `/api/health`

Each level ran for 1.5 seconds.

| Concurrency | Requests | Req/s | p50 | p95 | p99 | Max | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 10 | 2,845 | 1,891.9 | 4.09 ms | 12.36 ms | 25.08 ms | 41.28 ms | all 200 |
| 50 | 2,142 | 1,384.6 | 28.87 ms | 69.22 ms | 149.7 ms | 169.64 ms | all 200 |
| 100 | 2,464 | 1,578.9 | 34.36 ms | 136.81 ms | 930.09 ms | 1,280.63 ms | all 200 |
| 250 | 3,080 | 1,887.3 | 92.8 ms | 232.81 ms | 966.51 ms | 1,084.78 ms | all 200 |
| 500 | 3,778 | 2,238.0 | 161.22 ms | 392.36 ms | 1,486.14 ms | 1,595.46 ms | all 200 |

The previous run peaked at 1,897.5 req/s (c=10), 1,156.8 req/s at c=250 and
904.9 req/s at c=500 with p95 1,263.9 ms. Absolute numbers vary with shared VM
load; both runs answered every health request with 200.

### Data routes

| Test | Result |
| --- | --- |
| 800 roster requests, 50 concurrent, unique test IPs | 800 x 200, 622.7 req/s, p95 435.19 ms; 58,858 bytes each |
| 300 status requests, 25 concurrent, unique test IPs | 300 x 200, 1,831.2 req/s, p95 24.49 ms; 1,631 bytes each |
| 400 flag writes, 25 concurrent, unique test IPs | 400 x 201, 218.5 writes/s, p95 190.09 ms, max 265.08 ms |

The previous run measured 197.8 writes/s, p95 196.4 ms. The roster p95 was
150.2 ms in the previous run and 435.19 ms here; every request still passed.
These tests share the same two CPUs with the harness and the new SQLite worker.

### Server memory growth

| Point | RSS |
| --- | --- |
| After standings warmup (14 tables, 1.11 s, status ok) | 359.2 MB |
| After rate-limit tests (before health ramp) | 380.6 MB |
| After health ramp | 490.5 MB |
| After roster and status loads | 514.5 MB |
| Before WebSocket tests | 515.8 MB |
| After all main tests (after WebSockets and idle wait) | 508.0 MB |
| Peak during WebSocket payload tests | 519.9 MB |

The previous run was 410.7 MB after warmup and 645.3 MB after all main tests.
The final 101 MiB WebSocket message was rejected with close code 1009 and
raised RSS from 511.8 MB to 519.9 MB (the previous run's 16 MiB accepted
payload alone raised RSS from 626.0 MB to 674.0 MB).

## Database contention

A second SQLite connection in the harness held `BEGIN IMMEDIATE` on the
server's database for 15 seconds. This models a backup script, an overlapping
deploy or another process writing to the same file. Database calls now run in
`server/lib/dbWorker.mjs`; the main event loop handles HTTP while the worker
uses a serialized write queue, `busy_timeout` and bounded retries with backoff.

Timeline:

| Time | Event |
| --- | --- |
| 0.0 s | External connection takes the write lock |
| ~0.0 s | `POST /api/security/flags` starts |
| ~0.24 s | `GET /api/status` probe (started at 0.4 s) returns 200 |
| ~0.64 s | POST returns 503 `The store is busy. Try again in a moment.` after bounded retries |
| 15.0 s | Lock released |
| +6.6 ms | `/api/health` returns 200 |
| +35 ms | Recovery `POST /api/security/flags` returns 201 |

Observed details:

- Health probe during the lock: 150 samples, p50 1.84 ms, p95 7.42 ms, max
  13.55 ms, all 200, no connection resets. Whole-lock probe max was 44.5 ms.
- `GET /api/status` during the lock returned 200 with feeds and last-success
  timestamps; reads were not blocked by the writer.
- Server log had two `database is locked` lines in the last 200 lines (the
  game-start alert timer also logged one), not three, and stayed responsive.
- The server stayed alive and worked normally after the lock was released.

## WebSocket limits

Server settings (`server/routes.ts`, environment overrides capped):

| Limit | Default | Allowed range |
| --- | --- | --- |
| Maximum payload | 16 KiB | 256 B to 1 MiB |
| Global connections | 2,000 | 1 to 10,000 |
| Connections per IP | 100 | 1 to 1,000 |
| Connect attempts per IP | 180 per 10 s | 1 to 5,000 |
| Application messages | 60 per 10 s per socket | 1 to 10,000 |
| Subscriptions per socket | 20 | 1 to 500 |
| Invalid messages before close | 10 | 1 to 1,000 |
| Heartbeat interval | 30 s | 0.5 s to 300 s |
| Idle timeout (no application messages) | 300 s | 1 s to 3,600 s |

A rate-limited socket receives an error code, then closes with code 1008
(`rate_limited` or `invalid_json`). The server does not log every message
payload. Errors are stored at most once per minute under a connection storm.

| Test | Messages | Time | Result | Health during test |
| --- | --- | --- | --- | --- |
| Connect 1000 clients across 10 IPs (50 at a time) | - | 1.32 s | 1000 connected, 0 failed; 758.3 connections/s; log +930 bytes | p95 309.22 ms, max 309.22 ms |
| Per-IP connection cap (102 at once from one IP) | - | - | 100 opened, 2 rejected HTTP 429 | - |
| Per-IP connect-attempt cap (200 open/close in sequence) | - | - | 180 opened, 20 rejected HTTP 429 | - |
| Small flood: 50 sockets | 5,000 PING | 372.99 ms | 3,000 PONG (60 per socket), 50 `rate_limited` errors, 50 closes 1008; 8,043.1 acked/s; log +186 bytes | 127.1 ms max |
| Large flood: 100 sockets | 50,000 PING | 567.7 ms | 6,000 PONG (60 per socket), 100 `rate_limited` errors, 100 closes 1008; 10,569 acked/s; log +279 bytes | 161.89 ms max |
| Malformed JSON: 20 sockets | 2,000 bad messages | 874.28 ms | 20 closes 1008 after 10 invalid messages; 40 `invalid_json` error replies; fresh socket answered PING; log +651 bytes | 68.94 ms max |
| Subscribe limit: 10 sockets | 250 subscribes | 226.03 ms | 200 `subscribed` (20 per socket), 50 `subscription_limit` errors; log +186 bytes | 67.71 ms max |
| 4 KiB PING | 1 | 1.81 ms | Accepted, PONG; log +93 bytes | 4.55 ms after |
| 1 MiB PING | 1 | 9.42 ms | Rejected, close code 1009; log +93 bytes | 1.1 ms after |
| 16 MiB PING | 1 | 62.66 ms | Rejected, close code 1009; log +93 bytes | 1.78 ms after |
| 101 MiB PING | 1 (105,906,200 bytes) | 412.2 ms | Rejected, close code 1009; RSS 511.8 to 519.9 MB; log +93 bytes | 1.97 ms after |
| Idle connections | 1000 sockets | 65.0 s | 1000/1000 closed with code 1000 `Idle timeout`; all had only the welcome message | Health stayed 200 |
| Kept-alive socket during idle wait | 1 socket, PING every 2 s | 65.0 s | Still open | - |

RSS stayed at 516.4 to 511.8 MB through the floods (the previous large flood
added 8.4 MB RSS and 1.75 MB of log). After the idle wait RSS was 508.0 MB.

## Provider outage 1: fast 502

All outbound requests from this server went to the local proxy, which answered
HTTP 502 or closed `CONNECT` with 502. The standings warmup made 14 proxy calls
in 61 ms and reported `14 of 14 standings tables did not load`.

| Endpoint | Status | Time | Body summary |
| --- | --- | --- | --- |
| `/api/sheets/standings` | 503 | 4.44 ms | `success:false`, 14 unavailable sports |
| `/api/sheets/standings/football` | 503 | 2.24 ms | `success:false`, no rows |
| `/api/scenarios/football` | 503 | 19.86 ms | `success:false`, standings unavailable |
| `/api/espn/scores?sportId=football` | 200 | 10.6 ms | `games:0`, `stale:true`, `unavailable:true`, `lastSuccessAt:null` |
| `/api/news?schoolId=toledo` | 503 | 24.84 ms | `unavailable:true`, Retry-After 15 |
| `/api/news` | 503 | 101.27 ms | `unavailable:true`, Retry-After 15 |
| `/api/schools/toledo/site-schedule?sportId=football` | 502 | 9.16 ms | `stale:false`, `unavailable:true`, Retry-After 15 |
| `/api/import/mac-calendar` | 503 | 14.42 ms | `success:false`, `stale:true`, `unavailable:true`, `lastSuccessAt:null` |
| `/api/highlights` | 503 | 6.79 ms | `stale:true`, `unavailable:true`, `updatedAt:null`, Retry-After 15 |
| `/api/fetch-podcast-rss` | 502 | 8.89 ms | JSON error, `502` from provider |
| `/api/fan-blogs` | 200 | 35.58 ms | `stale:true`, 2 sources both `unavailable` |
| `/api/health` | 200 | 0.93 ms | `ok:true` |

Score burst: 40 concurrent requests to `/api/espn/scores?sportId=football&date=20261224`
all returned 200 with `stale:true`, `unavailable:true`, `games:0`, p95 35.05 ms.
The proxy saw **1** provider call for all 40 requests. The request path shares
one in-flight provider call and remembers the failure for 15 seconds.

Feed status after the probes: standings, ESPN scores and news `down`; calendar,
highlights and school schedule `degraded`; NCAA scores `unknown` (not called).
The server stayed responsive; the proxy saw 73 calls in total and `/api/status`
reported 23 stored errors.

## Provider outage 2: hanging connections

All outbound requests went to the local proxy, which accepted the connection
and never answered. Requests ended at their own timeouts instead of holding a
30 second client timeout. All test groups started together. Wall time was
15.25 s, set by the 15 s podcast RSS timeout.

- Health probe: 98 samples, all 200, p50 2.16 ms, p95 11.5 ms, max 166.43 ms.
  Slow providers did not block the event loop.
- Startup standings warmup opened 14 provider connections and stayed pending;
  on-demand requests waited on those shared calls rather than opening more.
- During the groups the proxy saw 10 calls; 24 including startup warmup.

| Group | Requests | Responses | Time (p95) | Upstream calls |
| --- | --- | --- | --- | --- |
| `/api/sheets/standings` | 5 | 5 x 503 | 11.36 s | 0 extra (shared startup warmup) |
| `/api/scenarios/football` | 2 | 2 x 503 | 11.34 s | 0 extra (shared warmup) |
| `/api/sheets/standings/football` | 30 | 30 x 503 | 11.29 s | **0 extra** (shared startup call) |
| `/api/espn/scores?sportId=football&date=...` | 30 | 30 x 200, `games:0`, `stale:true`, `unavailable:true` | 12.13 s | **1** (shared) |
| `/api/news?schoolId=toledo` | 20 | 20 x 503 | 12.17 s | **2** (primary + RSS fallback, shared) |
| `/api/import/mac-calendar` | 20 | 20 x 503, `stale:true`, `unavailable:true`, `count:0` | 10.19 s | **1** (shared) |
| `/api/schools/toledo/site-schedule?sportId=football` | 5 | 5 x 502 with Retry-After | 5.19 s | **2** attempts (shared retry chain) |
| `/api/fetch-podcast-rss` | 1 | 1 x 502 | 15.20 s | 1 |
| `/api/highlights` | 1 | 1 x 503, `videos:0`, `updatedAt:null` | 8.20 s | 1 |
| `/api/fan-blogs` | 1 | 1 x 200, 2 sources `unavailable`, `stale:true` | 12.22 s | 2 |

The previous run's single-sport standings route and MAC calendar route each
started 30 and 20 separate provider calls and the school schedule request ran
past the 30 second client timeout. Now concurrent callers share one in-flight
call and a remembered failure.

Timeouts now applied per request: school schedule 5 s, highlights 8 s, MAC
calendar 10 s, standings ~11.2 s, ESPN scores 12 s, news 12 s overall (7 s
primary + 5 s RSS fallback), podcast RSS 15 s, fan blogs 12 s.

After the groups, `/api/health` still returned 200 (9.02 ms) and RSS was
185.5 MB. Feed states were: standings and school schedule `down`; calendar,
ESPN scores, news and highlights `degraded`; NCAA scores `unknown`.

## Snapshot restore check (separate from the harness)

A first-launch check used a temporary database filled online (standings,
football standings, MAC calendar, Toledo news), stopped the server, then started
it again against the same database with outbound traffic sent to a refused
proxy.

- Saved rows in `feed_snapshots`: `mac-calendar` (352,929 bytes), `standings`
  (31,024 bytes), `news:toledo` (37,667 bytes).
- Saved copies were served immediately with `stale: true` and the previous
  success timestamps: football standings 200 (13 rows), all standings 200
  (14 stale sports), calendar 200 (714 games), Toledo news 200 (80 stories,
  `X-Data-Stale: 1`).
- After background verification failed, the calendar returned `unavailable:
  true`, `stale: true`, Retry-After and the same `updatedAt` / `lastSuccessAt`;
  news stayed stale; `/api/status` reported `degraded` for standings, calendar
  and news while keeping their last-success times from before the restart.
- With no highlights snapshot, `/api/highlights` returned structured 503 with
  Retry-After and `updatedAt: null`; school schedule returned 502 with
  Retry-After.

## Harness notes

Run it with:

```bash
npm run stress
npm run stress -- --skip-build
npm run stress -- --out=/tmp/maction-stress.json
STRESS_WS_CLIENTS=200 STRESS_WS_IDLE_MS=5000 npm run stress
```

`npm run stress` builds the production bundle first. `--skip-build` uses the
existing `dist/` after a build. The harness writes logs and SQLite files to a
temporary directory and deletes them at the end. The JSON report contains all
per-test samples and the proxy call tally.

Not covered by this harness:

- Live sporting events, real score changes and WebSocket broadcast fan-out.
- TLS termination, a real reverse proxy or multiple server instances.
- Physical devices, native apps and push notification delivery.
- Memory pressure or connection counts above the tested values.

## Remaining limits

- The podcast RSS route still waits 15 s for a hanging provider and fan blogs
  wait 12 s; both are bounded and return JSON errors/`stale` data, but they are
  the longest waits during a total provider outage.
- The school schedule, standings, calendar, news, scores and highlights routes
  can take 5 to 12 s to return their honest failure or stale answer when
  providers hang. They no longer hang past the client's 30 s timeout.
- `/api/espn/scores` returns 200 with `games: []` during a cold provider outage
  but marks `stale: true`, `unavailable: true` and `lastSuccessAt: null`; the
  client shows a data notice and retry button.
- The YouTube RSS feed returned HTTP 503 from this workspace during the
  earlier final smoke run (also checked directly with curl for several
  channels). The API returned the documented 503 with Retry-After and empty
  cache. During the repeat smoke run on `416e675`, `/api/highlights` returned
  200 with live videos; the external feed can still return 503 at any time.
- Production WebSocket defaults (30 s heartbeat, 300 s idle timeout) were not
  waited out in this harness; the same code ran with 1 s / 4 s test settings.

## Repeat run after final beta priorities (December 24, 2026)

Working tree based on `b454543` plus the final beta fixes (roster data
regenerated to 3,617 players, beta monitoring/redaction, safe images, native
icons/splash). Command:

```bash
node scripts/stress-test.mjs --skip-build --out=/tmp/maction-stress-final.json
```

Result: completed in 128.6 seconds with 0 harness errors (`errors: []` in the
JSON report). Environment: Node v24.22.1, 2 vCPUs, 3911 MB RAM, production
bundle `dist/index.js`, loopback, fresh temporary databases. All correctness
checks passed; absolute throughput was lower than the main run on this shared
VM, and no request failed.

| Check | Repeat run (final beta working tree) |
| --- | --- |
| HTTP `/api/health` ramp | All 200: c=10 1,510.4 req/s p95 14.24 ms; c=50 1,694.6 req/s p95 59.99 ms; c=100 1,534.6 req/s p95 132.98 ms; c=250 1,746.4 req/s p95 231.41 ms; c=500 1,526.5 req/s p95 1,645.55 ms |
| Roster / status loads | Roster 800×200, 748.7 req/s, p95 107.93 ms; status 300×200, 1,166.9 req/s, p95 47.26 ms |
| Security flag writes | 400×201, 37.8 writes/s, p95 851.59 ms |
| SQLite write lock | POST 503 after 660.15 ms; health probe max 20.64 ms; recovery write 201 |
| Request body limit | 80 KiB JSON → 201; 130 KiB → 413; malformed JSON → 400 |
| Rate limits | Global `/api` first 429 at 301; game-stats at 61; security flags at 31 |
| WebSocket capacity and limits | 1,000/1,000 connected; per-IP 100/102 and attempt cap 180/200; small flood 50 rate-limit errors and 50 closes 1008; large flood 6,000 PONG, 100 rate-limit errors, health max 111.5 ms; idle 0/1000 open, kept-alive socket open; 1/16/101 MiB rejected 1009; RSS 469.6 MB after payload tests |
| Fast 502 provider outage | 40 score requests all 200, 1 provider call shared |
| Hanging provider outage | Groups finished in 15.3 s with 0 client timeouts: standings 503 p95 11.2 s, scenarios 503 p95 11.2 s, scores 200 p95 12.3 s, news 503 p95 12.2 s, MAC calendar 503 p95 10.2 s, school schedule 502 p95 5.3 s, podcast 502 15.3 s, highlights 503 8.3 s, fan blogs 200 12.3 s |

These results are from the local loopback harness, not from a deployed Render
service. The production backend is live at
`https://mobile-maction-api.onrender.com`; a deployed-environment stress repeat
run is an owner action before a large public launch.

## 2.1.1 run (December 31, 2026)

Tree: 2.1.1 pre-release working tree with Live Activity activity credentials,
APNs validation, operations diagnostics and the final fan-out concurrency fix.
The `npm run stress` harness was extended to add a 1,000-concurrency health
level and prints p99. Command:

```bash
npm run stress -- --out=/tmp/maction-stress-211.json
```

Result: exit 0, `errors: []`, 0 harness errors. Node v24.22.1, shared 2-vCPU
VM, production bundle, loopback server and fresh temporary SQLite databases.
These are local results, not production capacity.

### HTTP `/api/health` ramp

| Concurrency | Req/s | p50 | p95 | p99 | Max | Status |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 10 | 2,116.3 | 3.47 ms | 9.69 ms | 21.36 ms | 47.71 ms | all 200 (3,183) |
| 50 | 2,414.8 | 17.33 ms | 42.89 ms | 45.91 ms | 158.28 ms | all 200 (3,660) |
| 100 | 2,254.9 | 35.08 ms | 81.52 ms | 118.91 ms | 146.61 ms | all 200 (3,464) |
| 250 | 2,857.3 | 62.65 ms | 114.69 ms | 1,074.61 ms | 1,358.25 ms | all 200 (4,718) |
| 500 | 2,038.0 | 122.13 ms | 275.68 ms | 1,574.74 ms | 2,039.53 ms | all 200 (4,456) |
| 1,000 | 2,537.2 | 291.06 ms | 541.29 ms | 1,659.07 ms | 1,729.16 ms | all 200 (4,795) |

Warm ordinary path: roster load 404.2 req/s, p95 183.61 ms, 800/800 HTTP
200; status load 2,208.8 req/s, p95 12.74 ms. Database writes: 400/400 HTTP
201, 456.5 writes/s, p95 78.5 ms, p99 111.27 ms. Server RSS went from 357.1 MB
before the ramp to 543.6 MB after the health ramp and 628.7 MB after roster
and status loads; memory is capped by process restart/instance size, and a
longer soak run is still recommended.

### Limits and recovery

- Rate limits: global `/api` first 429 at request 301 (300/min), game-stats at
  61 (60/min), security flags at 31 (30/min).
- Body limit: 80 KiB JSON -> 201; 130 KiB -> 413; malformed JSON -> 400.
- SQLite write lock: locked POST returned 503 after 640.03 ms; health probe
  max 17.63 ms during the lock; recovery write 201.
- WebSocket: 1,000/1,000 connected; per-IP cap 100/102 and attempt cap 180/200;
  large flood 6,000 PONG, 100 rate-limit errors, close 1008, health max
  105.23 ms; idle 0/1,000 open and kept-alive socket open; 1/16/101 MiB
  rejected 1009; RSS about 585 MB after payload tests.
- Fast 502 provider outage: 40 score requests all HTTP 200 with 1 provider
  call shared.
- Hanging provider outage: 0 client timeouts; standings 503 p95 4.37 s,
  scenarios 503 p95 4.36 s, scores 200 p95 5.07 s, news 503 p95 12.07 s, MAC
  calendar 503 p95 5.10 s, school schedule 502 p95 5.11 s, podcast 502 p95
  5.11 s, highlights 503 p95 5.11 s, fan blogs 200 p95 12.11 s. These waits
  are bounded by the 30 s client timeout.

### Simulated notification / Live Activity fan-out

`npm run stress:fanout` uses the real `liveActivityService` with a fake
APNs/FCM sender that acknowledges each message after 20 ms. No provider or
push network calls are made. This tests server processing and SQLite writes,
not real push delivery.

| Followers on one game | Score update sends | Wall time | Final end sends | Wall time | Sender p95 | All rows ended |
| ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 25 | 25 | 119 ms | 25 | 94 ms | 20.4 ms | yes |
| 100 | 100 | 298 ms | 100 | 300 ms | 20.6 ms | yes |
| 500 | 500 | 1,953 ms | 500 | 1,521 ms | 21.2 ms | yes |
| 1,000 | 1,000 | 2,965 ms | 1,000 | 2,912 ms | 20.7 ms | yes |

Before the final-end fix, the final branch sent ends one at a time and 1,000
followers took 25.3 seconds. The branch now uses the same bounded concurrency
(8) as live updates, cutting that to 2.9 seconds in the simulated harness.
Provider request sharing (one scoreboard watcher and provider read for many
followers of one game) is covered by `verify-live-activities.ts` and the
outage checks.

Not covered: real APNs/FCM network latency or rate limits, a 24-hour soak,
production Render hardware, real notification-engine fan-out to 1,000 stored
push subscriptions, multiple server instances, or TLS/reverse-proxy behavior.
`docs/stress-test-report.md` results should not be presented as production
capacity until repeated on comparable production infrastructure.
