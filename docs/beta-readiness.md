# Public beta readiness

Status: December 24, 2026. This page tracks the Development Priorities list
against the code. "Checked" means an automated check or a live request in this
workspace or in GitHub Actions passed. Native Android and iOS builds compile on
GitHub Actions (see `docs/native-builds.md`); the sandbox has no Android SDK or
Xcode, so physical device testing is still needed (see the list below).

## Priority 1 — Critical corrections

### Player statistics

- `scripts/fetch-mac-stats.mjs` now writes `server/data/macPlayers.ts`, the file
  the API reads. It used to write `client/src/data/macPlayers.ts`, which did
  not exist and was never committed.
- New data is built in memory and checked before writing
  (`scripts/lib/generatedDataValidation.mjs`): at least 90 team-stat blocks and
  2,500 players, all 13 schools and all 14 stat sports, at least 25 players per
  school, required fields, finite stats and a season line per player. Counts
  must also keep at least 80% of the committed total and 70% of each school,
  each sport, and each school/sport group. A failed check exits non-zero and
  leaves the verified files untouched. Writes use a temp file and rename, so a
  crash cannot leave a half-written file. `npm run verify:data` also runs
  negative guard checks (dropping one school/sport group or one team block must
  fail).
- School roster pages: coach and staff cards are skipped. When a school's
  current roster page has no players (it has flipped to next season and shows
  only coaches), the fetch reads that season's roster archive instead, for
  example `gozips.com/sports/football/roster/2026`.
- `.github/workflows/refresh-data.yml` runs on Node 24, runs
  `node scripts/verify-generated-data.mjs` after the fetches, fails if any file
  outside the three generated files changed, and commits
  `client/src/data/espnTeamLogos.ts`, `client/src/data/macTeamStats.ts` and
  `server/data/macPlayers.ts`.
- Regenerated on December 24, 2026: 124 team stat blocks and 4,551 players
  after merging duplicate rows (was 4,609 before the roster fixes). The fetch
  run wrote both files first. During that run Akron's football roster page
  showed only 2027 coaches, so the Akron football block had 19 players. The
  roster fallback above was added, and the Akron football block was rebuilt
  with the fetch script's own roster functions from Akron's 2026 roster
  archive (117 players, was 120). The remaining difference is normal roster
  movement (for example Central Michigan football 147 to 129, Eastern Michigan
  football 135 to 123, Kent State volleyball 23 to 17).
- `scripts/fetch-mac-stats.mjs` now decodes HTML entities in roster names and
  fields before building player IDs. The two duplicate ID rows
  (`Payton O'Malley` and `D'Shawntae Jones`) were merged into single entries
  with their full stats and roster fields. `generatedDataValidation.mjs` now
  treats duplicate player IDs as errors, not warnings.
- `npm run verify:data` passes (124 blocks, 4,551 players, 14 sports, 0
  duplicate player IDs).

### #MSCnarios championship logic

- Football tiebreakers now award championship berths one at a time. After a
  team earns a berth, the process restarts at Step I for all remaining teams in
  the tie. Only places 1 and 2 get berth labels. A tie that needs Step V
  (SportSource Analytics) or Step VI (Commissioner draw / coin toss) is marked
  unresolved; no winner is invented.
- `scripts/verify-scenarios.ts` has 14 checks, including three-, four- and
  five-team ties, a restart that changes who gets berth 2, a tie that spans the
  No. 2 berth only, unresolved Step V ties, basketball ties and the 2027
  bracket.
- Sharing uses `siteUrl()` from `client/src/lib/apiBase.ts`, so links point to
  the public website (or the API host) instead of `capacitor://localhost`.
  `/scenarios` is in the native cold-start shared route list. The sport and
  picks are read back from the shared address and covered by a round-trip
  check.
- `docs/scenarios.md` and `shared/scenarioRules.ts` cite the official rules and
  the November 24, 2025 conference tiebreaker page.

### Standings

- A failed standings fetch now throws. `GET /api/sheets/standings` and
  `GET /api/sheets/standings/:sportId` answer 503 when no verified table exists
  (404 for an unknown sport) instead of a 200 with empty data.
- The last verified tables are kept per sport and served with `stale: true`,
  `staleSports`, `sportUpdatedAt` and `updatedAt` during an outage. The stale
  mark clears when a fresh fetch succeeds.
- StandingsPage and the SchoolProfile standings tab show an amber stale banner
  with the last successful update time, and an error card with Try again when
  no verified table exists. A failed request is never shown as "No data".
- School standings list every sport the school actually appears in that has a
  MAC standings table. The hardcoded football / men's basketball / baseball
  list is gone. Rows are filtered with `isMacMemberForSport`, so affiliates
  (for example Sacramento State football, JMU and App State field hockey,
  Delaware field hockey from July 2027) appear only in their sports.
- `scripts/verify-standings.ts` covers the failure statuses, cache and outage
  behaviour, HTML parsing with membership dates and school sport lists.

### Navigation

- The More menu now lists Today, Scores, Standings and Live first (when they
  are not pinned to the bottom bar), then #MSCnarios, Schools, Championship
  Tracker, News, Highlights, the MAC Legacy / MACtion GameDay / MACtion Media
  hubs, and Settings. Bottom bar picks, the saved storage key and defaults are
  unchanged.
- The Mobile MACtion header still links to Today. Intentionally hidden screens
  were not exposed and category hubs are unchanged.
- The #MSCnarios page shows an error with Try again when the standings feed
  fails.

## Priority 2 — Live scores and data reliability

- School schedules now overlay the same provider score data as Scores and
  Today (`client/src/lib/providerScores.ts`, used by ScoresPage and
  `useSchoolGames`), with the live scoreboard socket updating the shared cache.
- Fixes from the review: a failed fresh board poll no longer serves the older
  snapshot as healthy; a game with no provider copy is not marked stale; a
  refresh that falls back to a stale board copy counts as failed and marks
  unfinished games stale; provider updates mark the verified source so finals
  stay protected; board staleness no longer depends on the reader's local date;
  the team filter uses the shared team-name matcher; the Today favorite result
  shows a Stale badge.
- Verified finals in the game cache are kept 180 days (max 5,000 records) so
  shared final game links last longer than the 7-day general cache. Finals
  older than 7 days stay openable by link but leave recent lists.
- `scripts/verify-live-scores.ts` checks status mapping, overtime, duplicates,
  postponed/cancelled games, doubleheaders, provider outage and recovery,
  simultaneous live boards in two sports, final protection and final link
  retention. The existing score sections of `scripts/verify-services.ts` still
  pass. Details are in `docs/live-scores.md`.

## Priority 3 — Security

- Jailbreak, root and debugger checks are kept. Flags are indicators for
  review; flagged devices keep full app access.
- Duplicate reports: the app does not re-send the same failed check for 24
  hours, and the server ignores a repeat of the same device, platform and check
  inside 24 hours (answers 200 with `duplicate: true`).
- Retry queue: a flag that cannot be sent (network error, 429 or 5xx) is kept
  in local storage and retried on the next launch and on the `online` event.
- `/api/security` response bodies are excluded from the general API request
  log; the `[security-flag]` line still holds no device ID.
- Maintenance runs on a six-hour background schedule (expired rows deleted,
  20,000-row cap) and before each daily database backup. Backups are kept 7
  days, so a flag is gone from backups inside the 180-day promise.
- Debug/development builds are marked (`debugBuild`) and counted apart from
  release reports in the admin list and `/api/status`.
- Device attestation (Play Integrity, App Attest / DeviceCheck) is assessed in
  `docs/security-checks.md`; not implemented.
- `scripts/verify-security.ts` covers validation, saving, duplicate window,
  debug separation, admin access, retention, maintenance, backups and the
  client dedupe/outbox helpers. Java and Swift were not compiled here.

## Priority 4 — MACtion Media

- Fan Blogs keeps only the two real RSS sources and the blog picker; no
  placeholder content was added.
- The feed reports one state per blog (`live`, `stale`, `unavailable`) with
  the last success time, and the pages show a source-specific notice when one
  blog fails while the other still loads.
- Every post is saved in the `fan_blog_posts` SQLite table (newest 200 per
  blog or 12 months) with its original URL. A post that rotates out of the RSS
  feed still opens from a shared link and is marked archived.
- The reader shows a feed-provided preview capped at about 1,200 words with a
  Read on `<platform>` link. It does not scrape article pages. Permissions,
  attribution and removal notes are in `docs/fan-blogs.md`.
- `scripts/verify-fan-blogs.ts` covers RSS parsing, HTML sanitizing, image and
  link hosts, per-source states, the SQLite and memory archive, the two API
  routes and the podcast list.
- Podcasts: all 16 external links returned HTTP 200 on December 24, 2026. The
  Apple link for This Week in Ball State Sports redirects to the renamed show
  "Ball State Sports Network"; the working URL is unchanged. The MAC Sports
  Connection is marked archived (final episode December 2025) and its `/podcast`
  archive stays. Latest episodes and publish dates are left for a later update.

## Priority 5 — Testing and production readiness

- CI (`.github/workflows/ci.yml`, Node 24): data validation, typecheck, service
  checks, production build, then the smoke test against a temporary
  production-mode server with its own database and admin key.
  `scripts/smoke-api.mjs` now requires exact expected status codes and checks
  the shape of every JSON body (rosters, standings, scenarios, fan blogs,
  news, highlights, calendar, game, live score, article), the security flag
  validation and duplicate paths, a valid flag write (when
  `SMOKE_WRITE_SECURITY=1`) and the admin list. It also checks the NCAA
  boxscore (400 on an invalid id and 200 with two teams and teamStats on a
  current game discovered from the public NCAA scoreboard mirror), authorized
  standings and RSS imports when `SMOKE_IMPORT_KEY` is set (missing/wrong key,
  missing URL, non-allowlisted URL and successful GET/POST), and the legacy
  live-statistics routes' JSON 404 contract. The last local run passed 46
  checks with 0 skips. `/api/highlights` accepts either a 200 with videos or
  the documented 503 with Retry-After when YouTube's public RSS feed is down.
- Native build checks: `.github/workflows/native-builds.yml` builds the
  Android debug APK (`android-debug-apk` artifact) and the iOS Simulator app
  (`ios-simulator-app` artifact, unsigned). Both jobs passed on December 24,
  2026 (run 51493577027, commit `6c80a0a`): Android with SDK Platform
  `android-37.0`, Build-Tools 37.0.0, Gradle 9.8.2, AGP 9.4.1 and Java 21;
  iOS with Xcode 26.6. Google does not publish a `platforms;android-37`
  package, so the workflow installs `platforms;android-37.0` (API 37.0) and
  checks that both the APK and `App.app` exist before upload. Default builds
  compile `https://example.invalid` (compilation only); a manual run can set a
  public `api_base_url` for functional testing. Details are in
  `docs/native-builds.md`.
- Physical device testing is still needed. Checklist:
  - Install a Release build on a physical iPhone and Android phone, and a
    debug build under a debugger, and confirm which security flags arrive.
  - Turn on game alerts, receive a game-start alert, tap it, and confirm the
    game opens and the radio call starts; repeat with the app closed.
  - Restart the app, background it, lose connectivity, restore it and check
    stale/offline notes and recovery.
  - Open shared links for a game, school, article, blog post and scenario from
    a message on each phone.
  - Check small (320 px) and large screens, large text and screen reader
    labels.
  - Back up the database, restore it, and confirm push data, cached games,
    standings and flags survive.
- Feedback: Settings now opens the reader's email app with a feedback draft
  that includes app version, platform, screen path and screen size, with a
  reminder not to add personal details. The reader can edit or remove any of
  it. The privacy policy (section 2) covers this. `scripts/verify-services.ts`
  checks the draft contents.
- Crash reporting and usage/retention metrics are not implemented yet. They
  add new data collection, so they need a privacy decision first: a provider
  or a self-hosted endpoint, what is stored (no device ID or personal data for
  crash reports; at most aggregated daily counts, or opt-in, for metrics), the
  retention period and a matching privacy policy update. The app keeps its
  current "no analytics or crash reporting" promise until that is decided.

## Remaining development priorities — December 24, 2026

### Backend stability

- SQLite calls run in a worker thread (`server/lib/dbWorker.mjs`) through an
  async queue (`server/lib/sqliteDb.ts`), so request handlers and the HTTP event
  loop no longer wait on `busy_timeout`. The worker is `unref()`'d while idle
  and `ref()`'d while requests are pending, so scripts exit without a manual
  close.
- `dbWorker.mjs` serializes writes, uses a 50 ms default busy timeout, bounded
  retries with exponential backoff (capped at 5), and returns a controlled busy
  error. The security route answers 503 `The store is busy. Try again in a
  moment.` instead of a 10-second block. Error and feed-health logging now use
  the same async store and queue; feed health hydrates saved last-success times
  before applying new results, so an early failure after restart does not wipe
  them.
- Stress check: during a 15-second external write lock, health probe max was
  13.55 ms (was 10.03 s), `/api/status` answered 200 in 242.8 ms (was a
  connection reset), the locked POST answered 503 in 642.9 ms, and the recovery
  write answered 201 in 35 ms.

### WebSocket stability

- `server/routes.ts` enforces (all env-overridable within hard caps): 16 KiB
  max payload, 2,000 global connections, 100 per IP, 180 connect attempts per
  IP per 10 s, 60 application messages per 10 s per socket, 20 subscriptions
  per socket, 10 invalid messages before close, 30 s heartbeat and a 300 s idle
  timeout (no application messages). Rate-limited and invalid sockets receive
  an error code and close 1008.
- Per-message payload logging is gone. Errors are stored at most once per
  minute under a connection storm. The client's existing 25 s PING heartbeat
  keeps open pages inside the idle timeout.
- Stress check: 50,000 PING messages now yield 6,000 PONGs, 100 rate-limit
  errors and 100 closes 1008; health max during the flood was 161.9 ms (was
  2.27 s) and the log grew 279 bytes (was 1.75 MB). Malformed flood log growth
  was 651 bytes (was 1.95 MB); 1,000 idle clients closed with code 1000 reason
  `Idle timeout`; 1/16/101 MiB payloads rejected with 1009; per-IP caps rejected
  102nd connection and 181st attempt with HTTP 429.

### API performance and data reliability

- Single-sport standings, MAC calendar, school schedule, news, highlights and
  the live scoreboard share in-flight provider calls and remember failures with
  a 15 s to 5 min backoff. Cold failures return 503/502 with Retry-After
  instead of misleading empty 200s; saved copies return 200 with `stale: true`,
  `unavailable`, `lastSuccessAt` and the original `updatedAt`. Scores return
  200 with stale/unavailable flags and `lastSuccessAt: null` when no cold data
  exists, and the client shows a notice with Try again.
- Bounded timeouts: school schedule 5 s overall (two parallel views, 12 s
  provider deadline), highlights 8 s, MAC calendar 10 s, standings ~11 s,
  ESPN scores 12 s, news 12 s per school (7 s primary + 5 s RSS fallback),
  podcast RSS 15 s, fan blogs 12 s.
- Durable snapshots (`feed_snapshots` in SQLite via `feedSnapshotStore.ts`) are
  saved for standings, MAC calendar, school news, By The Belt and highlights.
  On first launch after a restart, saved copies are served immediately marked
  stale and verified in the background; a successful refresh clears the stale
  mark and updates the success time. Verified with a separate restart/outage
  check: standings 13 rows, calendar 714 games and Toledo news 80 stories were
  served from SQLite with old timestamps, then reported degraded with the same
  last-success times after provider failure. With no highlights snapshot,
  `/api/highlights` returned a structured 503.
- Standings parsing uses Cheerio with 2 parse slots and a 12 s timeout instead
  of 14 concurrent jsdom parses. Stress warmup RSS fell from 410.7 MB to
  359.2 MB, and peak RSS during the final run was 519.9 MB (previous run
  645.3 MB after WebSockets; 674 MB during a 16 MiB payload).
- Stress check: 40 concurrent cold outage score requests shared 1 provider call;
  20 concurrent calendar requests shared 1 call (was 20); 30 single-sport
  standings requests made 0 extra calls during the 15 s hang (shared startup
  call); hanging school schedule answered 502 in 5.19 s (was over the 30 s
  client timeout).

### Data integrity and accessibility

- Both duplicate player IDs are fixed at the source (HTML entity decoding) and
  in the merged data file; duplicate IDs are now a validation error. 4,551
  players remain.
- `client/src/lib/colorContrast.ts` (`luminance`, `contrastRatio`,
  `readableText`, `inkOn`) picks a text color at a WCAG contrast ratio of at
  least 4.5:1. It is applied to school header text, buttons and badges on
  SchoolProfile (including EMU's #777 on #777), FeaturedNewsItem, SoundsPage,
  NewsPage, GameDayPage, StandingsTable, UpcomingGameCard, SchoolCard,
  SchoolsPage affiliate headers and fallback initials.
- News, highlights, scores, Today, the school site schedule and standings now
  include loading states, stale banners with the last-success time, and visible
  Try again buttons instead of blank or misleading empty states. The web build
  passed; the visual result was not reviewed in a browser here.

### Outstanding API tests — status

- NCAA live game boxscores: the old `data.ncaa.com/casablanca/...` endpoint now
  returns 404; `server/services/ncaaService.ts` uses the public
  `https://ncaa-api.henrygd.me/game/:id/boxscore` mirror (env
  `NCAA_API_BASE` override), with a 12 s timeout and 400/404/502 errors. The
  client falls back to current-format totals. Smoke validated invalid id 400 and
  a current game id returning 200 with two teams and numeric team stats.
- Authorized standings and general imports: smoke validated missing key 403,
  wrong key 403, missing URL 400, non-allowlisted URL 403, authorized GET
  standings (200, 13 rows) and authorized POST standings and RSS (200, real
  rows, schoolId preserved). Without `SMOKE_IMPORT_KEY` those checks are
  skipped; the final run supplied the key.
- Legacy live-statistics endpoints: `/api/live-stats/data-sources/:gameId/:sport`
  and `/api/live-stats/game-data/:gameId/:sport` remain in
  `server/routes/livestats.ts`, but the current client calls neither and the
  live score path does not fill their private `inMemoryGameCache`
  (`cacheGame` has no callers). Smoke checks their public 404 JSON error
  contract; no consumer depends on their success path.

### Native application testing — not completed here

Still needs physical hardware, signing credentials or a live event:

- Physical iOS and Android device testing (Release and debug builds).
- Push notification delivery and deep linking; background audio and
  lock-screen controls; native navigation gestures and safe areas; suspension
  and resumption; offline behavior and network recovery; preference retention
  after app updates.
- Functional signed TestFlight and Android beta builds. CI previously built an
  unsigned iOS Simulator app and an Android debug APK; signed store builds were
  not made. Java 21 and Node 24 constraints are unchanged.
- Live-event end-to-end QA (real score changes, WebSocket broadcast fan-out).

### Final validation

| Check | Result |
| --- | --- |
| `npm run check` (`tsc`) | passed |
| `npm run test:services` | passed (all service, scenario, standings, live-score, fan-blog, security checks) |
| `npm run verify:data` | passed: 124 team stat blocks, 14 sports, 4,551 players, 0 duplicate IDs |
| Production build | passed |
| `npm run smoke` with `SMOKE_IMPORT_KEY` and `SMOKE_WRITE_SECURITY=1` | passed: 46 checks, 0 failed, 0 skipped |
| First-launch snapshot restore check | passed (`SNAPSHOT_RESTORE_OK`: saved standings, calendar and news served stale with old timestamps, then reported degraded after provider failure) |
| `npm run stress` (`scripts/stress-test.mjs`) | passed: 0 harness errors, 116.8 s; see `docs/stress-test-report.md` for full comparison |

Remaining failures and skips:

- The YouTube RSS feed returned HTTP 503 from this workspace during the final
  smoke run (confirmed with direct curl for several channels). `/api/highlights`
  returned the documented 503 with Retry-After and no saved snapshot; the live
  200 highlights path was not observed in this run. The smoke test accepts that
  structured outage as a pass.
- No automated service, smoke or stress test failed. During a total provider
  outage, bounded waits remain: podcast RSS 15.2 s, fan blogs 12.2 s, news
  12.2 s, ESPN scores 12.1 s, standings 11.3 s, MAC calendar 10.2 s, highlights
  8.2 s, school schedule 5.2 s. Podcast and fan blogs are the longest waits.
- `/api/espn/scores` still answers 200 with `games: []` on a cold provider
  failure, but marks `stale: true`, `unavailable: true` and
  `lastSuccessAt: null`; this is intentional so the client can show a notice
  and retry.
- Production WebSocket heartbeat/idle defaults (30 s / 300 s) were not waited
  out; the stress run used 1 s / 4 s test settings.
- No live sporting event, physical device, signed beta build or push delivery
  was tested.
- Crash reporting and usage/retention metrics remain unimplemented pending a
  privacy decision.

## Development directive

- Branding, layout and existing screens were not redesigned; hidden features
  stay hidden and existing functionality is preserved.
- Every change that could regress has a check in `npm run test:services`,
  `npm run verify:data`, the smoke test or the CI workflow.
- No scores, stats, links or blog posts were invented. When a source has no
  data, the app says so or marks it stale.
