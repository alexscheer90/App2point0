# Stress test report

Run date: December 24, 2026
Code: `bc1ed6c` (production bundle `dist/index.js`)
Harness: `scripts/stress-test.mjs` (`npm run stress`)

The harness builds the production bundle, starts the production server with an
isolated SQLite database, and measures HTTP load, WebSocket storms, database
contention and provider outages. It changes no app code. The full run took
134.7 seconds and had 0 harness errors.

## Environment

| Item | Value |
| --- | --- |
| Node | v24.22.1 |
| CPU / RAM | 2 vCPU, 3911 MB total |
| Server | `dist/index.js`, `NODE_ENV=production`, loopback `127.0.0.1` |
| Database | fresh temporary SQLite file per server |
| WebSocket run | 1000 clients, 65 second idle check |
| Provider outage | local outbound proxy: fast 502 or held connection |

The client and server shared the same two CPUs. Absolute throughput will differ
on production hardware. The provider outage tests were fault injection through
the server's proxy settings. No real provider was called by the outage servers.

## What fails first

1. **Normal API flood:** the first hard limit is the per-IP rate limiter. The
   301st `/api` request in one minute gets HTTP 429. A fresh IP is allowed
   again. The server stayed healthy; the limiter answered the remaining
   requests with 429.
2. **Slow database writer:** an external write lock freezes the whole process
   for about 10 seconds. A flag write returns HTTP 500 after 10.07 seconds. A
   waiting read gets a connection reset after 9.67 seconds. Health checks stall
   for 10.03 seconds. The server recovers as soon as the lock is released.
3. **Hanging provider:** provider-dependent routes wait 12 to 21 seconds, then
   return 503 or an empty 200. `/api/schools/toledo/site-schedule` does not
   answer inside a 30 second client timeout. Concurrent single-sport standings
   (`/api/sheets/standings/football`) and calendar (`/api/import/mac-calendar`)
   requests each start their own upstream call (1:1 fan-out).
4. **WebSocket storm:** no message is rejected at 50,000 messages. The first
   visible damage is HTTP latency: `/api/health` takes 2.27 seconds while the
   flood runs. A single 101 MiB message is rejected with close code 1009.
5. **Plain HTTP load:** `/api/health` returned 200 for every request up to 500
   concurrent clients. Throughput peaked at about 1.9k requests per second;
   at 500 clients it fell to 905 requests per second and p95 latency was
   1.26 seconds. Latency grows before errors appear.

The server stayed alive after every test. It ended with 645.3 MB RSS and a
5.69 MB log file (mostly one log line per WebSocket message).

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
| 10 | 2,858 | 1,897.5 | 4.2 ms | 11.6 ms | 20.3 ms | 46.0 ms | all 200 |
| 50 | 2,833 | 1,860.8 | 22.3 ms | 57.3 ms | 75.3 ms | 222.3 ms | all 200 |
| 100 | 2,679 | 1,732.1 | 41.4 ms | 126.6 ms | 597.5 ms | 997.8 ms | all 200 |
| 250 | 2,012 | 1,156.8 | 182.9 ms | 346.1 ms | 552.3 ms | 1,689.1 ms | all 200 |
| 500 | 1,611 | 904.9 | 262.7 ms | 1,263.9 ms | 1,641.3 ms | 1,701.4 ms | all 200 |

### Data routes

| Test | Result |
| --- | --- |
| 800 roster requests, 50 concurrent, unique test IPs | 800 x 200, 515.3 req/s, p95 150.2 ms; 58,862 bytes each |
| 300 status requests, 25 concurrent, unique test IPs | 300 x 200, 515.5 req/s, p95 103.9 ms; 1,592 bytes each |
| 400 flag writes, 25 concurrent, unique test IPs | 400 x 201, 197.8 writes/s, p95 196.4 ms, max 343.5 ms |

### Server memory growth

| Point | RSS |
| --- | --- |
| After standings warmup (14 tables, 3.13 s, status ok) | 410.7 MB |
| After rate-limit tests | 466.1 MB |
| After health ramp | 602.6 MB |
| After roster and status loads | 610.9 MB |
| Before WebSocket tests | 614.6 MB |
| After all main tests (after WebSockets) | 645.3 MB |

The standings warmup alone left the process above 400 MB. Each of the 14
standings pages is parsed with jsdom at the same time.

## Database contention

A second SQLite connection in the harness held `BEGIN IMMEDIATE` on the
server's database for 15 seconds. This models a backup script, an overlapping
deploy or another process writing to the same file.

Timeline:

| Time | Event |
| --- | --- |
| 0.0 s | External connection takes the write lock |
| ~0.0 s | `POST /api/security/flags` starts |
| ~5.0 s | First insert gives up after the 5 s `busy_timeout` |
| ~5.0 s | Error handling tries to write `operational_errors` and waits 5 s again |
| ~9.67 s | Waiting `GET /api/status` fails with `ECONNRESET` |
| ~10.03 s | Health probe finishes after being blocked 10.03 s |
| ~10.07 s | `POST /api/security/flags` returns 500 `{"message":"database is locked"}` |
| 15.0 s | Lock released |
| +4.6 ms | `/api/health` returns 200 (4.64 ms) |
| +9.7 ms | Recovery flag write returns 201 (9.73 ms) |

Observed details:

- The event loop is blocked for about 10 seconds. `busy_timeout = 5000` waits
  synchronously in the request handler and again in the error writer.
- Health probe: 6 samples, p50 5.5 ms, max 10,027.8 ms, one `ECONNRESET`.
- Server log had three `database is locked` lines.
- The server stayed alive and worked normally after the lock was released.

## WebSocket limits

Server settings: `/ws`, no explicit `maxPayload`, no heartbeat and no
application message rate limit.

| Test | Messages | Time | Result | Health during test |
| --- | --- | --- | --- | --- |
| Connect 1000 clients (50 at a time) | - | 1.03 s | 1000 connected, 0 failed; 970.6 connections/s | p95 173.7 ms, max 173.7 ms |
| Small flood: 50 sockets | 5,000 PING | 398.9 ms (12,533.6 msg/s) | 5,000 PONG, 0 lost | 352.5 ms (one sample) |
| Large flood: 100 sockets | 50,000 PING | 2,327.3 ms (21,484.4 msg/s) | 50,000 PONG, 0 lost | 2,271.6 ms (one sample) |
| Malformed JSON: 20 sockets | 2,000 bad messages | 1,632.6 ms | Server still answered a valid PING | max 147.7 ms, p95 147.7 ms |
| Subscribe flood: 10 sockets | 5,000 subscribes | 564.7 ms (8,853.7 acks/s) | 5,000 `subscribed` replies | 406.8 ms |
| 1 MiB PING | 1 | 11.5 ms | Accepted, PONG | 4.75 ms after |
| 16 MiB PING | 1 | 171.5 ms | Accepted, PONG | 3.9 ms after |
| 101 MiB PING | 1 (105,906,200 bytes) | 469.7 ms | Rejected, close code 1009 | 2.19 ms after |
| Idle connections | 900 sockets | 65.0 s | 900/900 still open; only welcome message received | - |

Memory and log effects:

- Large PING flood added about 8.4 MB RSS and 1,750,093 log bytes (about 35
  bytes per message).
- Malformed JSON added 1,949,337 log bytes for 2,000 messages (about 975 bytes
  each, including stack traces). RSS changed little (624.4 to 624.9 MB).
- Subscribe flood added 388,993 log bytes. RSS did not grow (624.9 to 625.0 MB)
  because the server does not store subscriptions.
- The 16 MiB PING raised RSS from 626.0 MB to 674.0 MB. RSS was 674.0 MB before
  the rejected 101 MiB message and 642.6 MB after it closed.
- After the 65 second idle check RSS was 645.3 MB. The server sends no
  WebSocket pings and closes no idle connections.
- The 1000-client test did not reach the process file-descriptor limit (4096).
  The real connection limit was not found.

## Provider outage 1: fast 502

All outbound requests from this server went to the local proxy, which answered
HTTP 502 or closed `CONNECT` with 502. The standings warmup made 14 proxy calls
in 135 ms and reported `14 of 14 standings tables did not load`.

| Endpoint | Status | Time | Body summary |
| --- | --- | --- | --- |
| `/api/sheets/standings` | 503 | 55.4 ms | `success:false`, 14 unavailable sports |
| `/api/sheets/standings/football` | 503 | 15.8 ms | `success:false`, no rows |
| `/api/scenarios/football` | 503 | 44.6 ms | `success:false`, standings unavailable |
| `/api/espn/scores?sportId=football` | 200 | 57.7 ms | `games:0`, `stale:true`, `unavailable:true`, `lastSuccessAt:null` |
| `/api/news?schoolId=toledo` | 200 | 53.4 ms | `[]` |
| `/api/news` | 200 | 141.7 ms | `[]` |
| `/api/schools/toledo/site-schedule?sportId=football` | 200 | 18.2 ms | `games:0`; no `stale` or `error` field |
| `/api/import/mac-calendar` | 200 | 18.1 ms | `stale:true`, `unavailable:true`, `count:0`, `lastSuccessAt:null` |
| `/api/highlights` | 200 | 13.2 ms | `videos:0`, `updatedAt` set to the current time |
| `/api/fetch-podcast-rss` | 502 | 13.0 ms | JSON error, `502` from provider |
| `/api/fan-blogs` | 200 | 11.0 ms | 2 sources, both `unavailable`; `stale:false` |
| `/api/health` | 200 | 1.8 ms | `ok:true` |

Score burst: 40 concurrent requests to `/api/espn/scores?sportId=football&date=20261224`
all returned 200 with `stale:true`, `unavailable:true`, `games:0`, p95 52.8 ms.
The proxy saw **1** provider call for all 40 requests. The request path shares
one in-flight provider call and remembers the failure for 15 seconds.

Feed status after the probes: standings, ESPN scores and news `down`; calendar,
highlights and school schedule `degraded`. The server stayed responsive.

## Provider outage 2: hanging connections

All outbound requests went to the local proxy, which accepted the connection
and never answered. Most app calls ended at their own 15 to 20 second timeouts.
The school schedule request was still pending when the 30 second client timeout
in the harness ended the test request.

- Health probe: 190 samples, all 200, p50 2.13 ms, p95 9.07 ms, max 548.3 ms.
  Slow providers did not block the event loop.
- Startup standings warmup opened 14 provider connections and stayed pending.
- All test groups started together. Wall time was 30.04 s, set by the 30 s
  client timeout on the school schedule request.
- During the groups the proxy saw 60 calls; 74 including startup warmup.

| Group | Requests | Responses | Time (p95) | Upstream calls |
| --- | --- | --- | --- | --- |
| `/api/sheets/standings` | 5 | 5 x 503 | 19.33 s | 0 extra (shared startup warmup) |
| `/api/scenarios/football` | 2 | 2 x 503 | 19.33 s | 0 extra (shared warmup) |
| `/api/sheets/standings/football` | 30 | 30 x 503 | 20.45 s | **30** (1:1) |
| `/api/espn/scores?sportId=football&date=...` | 30 | 30 x 200, `games:0`, `stale:true`, `unavailable:true` | 20.46 s | **1** (shared) |
| `/api/news?schoolId=toledo` | 20 | 20 x 200, `[]` | 20.98 s | **2** (sports API, then RSS fallback; shared) |
| `/api/import/mac-calendar` | 20 | 20 x 200, `stale:true`, `unavailable:true`, `count:0` | 20.68 s | **20** (plus 1 background calendar warm timer; tally 21) |
| `/api/schools/toledo/site-schedule?sportId=football` | 5 | 5 x client timeout at 30 s | 30.01 s | **2** attempts in 30 s (one shared retry chain) |
| `/api/fetch-podcast-rss` | 1 | 1 x 502 | 15.28 s | 1 |
| `/api/highlights` | 1 | 1 x 200, `videos:0`, `updatedAt` current | 20.71 s | 1 |
| `/api/fan-blogs` | 1 | 1 x 200, 2 sources `unavailable`, `stale:false` | 12.27 s | 2 |

The single-sport standings route and the MAC calendar route have no in-flight
sharing or failure memo. Concurrent users multiply the hanging provider
connections. The school schedule does share one retry chain, but that chain
tries four page URLs in sequence with a 15 second timeout each, so a user can
wait longer than 30 seconds for an answer.

After the groups, `/api/health` still returned 200 (12.8 ms) and RSS was
179.4 MB. Feed states were: calendar, standings and news `down`; ESPN scores
and highlights `degraded`; NCAA scores and school schedule still `unknown`.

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

## Changes to consider

- Add in-flight sharing and a short failure memo to
  `/api/sheets/standings/:sportId` and `/api/import/mac-calendar`.
- Shorten or bound the school schedule retry chain.
- Keep synchronous SQLite waits off the event loop and return a controlled
  error when the database is busy.
- Set an explicit WebSocket `maxPayload`, message rate limit and idle timeout.
  Stop logging every message payload in production.
- Return a clear error or stale marker from routes that currently answer 200
  with an empty list during a provider outage (school schedule, highlights,
  news and fan blogs).
