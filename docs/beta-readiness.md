# Public beta readiness

Status: December 30, 2026. This page tracks the Development Priorities list
against the code. The 2.0.1 stabilization pass is recorded at the end of this
page. "Checked" means an automated check or a live request in this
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
  school, required fields, finite stats, a season line per player, one row per
  player identity per school and sport (diacritic-normalized name), unique bio
  IDs and season labels inside each school/sport, and current stats equal to
  the first season line. Statistics floors require at least 1,500 players with
  current-season stats, 1,800 with any-season stats and 9 sports with reported
  statistics. Counts must keep at least 80% of the committed roster total and
  70% of each school/sport group; coverage must keep 85% of the total, 75% of
  each sport and 70% of each school/sport group. A failed check exits non-zero
  and leaves the verified files untouched. Writes use a temp file and rename,
  so a crash cannot leave a half-written file. Identical stat lines with real
  numbers are warnings, not errors: five football backup lines were checked
  against the official cumulative pages and are real (Akron, Ball State,
  Toledo, Western Michigan; details in the December 25 data-reliability section
  below). `npm run verify:data` also runs negative guard checks (dropping one
  school/sport group or one team block must fail).
- School roster pages: coach and staff cards (bio links under `/roster/coaches/`
  or `/roster/staff/`) are skipped, and Team IMPACT honorary members (name with
  `(Team IMPACT)` or position `Team IMPACT Player`) are skipped. For
  calendar-year sports the fetch reads the roster for the statistics season
  first (`/roster/2026` for 2026 baseball, softball and lacrosse), then the
  base roster and older archives; split-year sports use the base roster. If no
  roster players can be read, the previous verified players for that school and
  sport are kept.
- `scripts/verify-roster-ingestion.mjs` checks next-gen and legacy parser
  fixtures (athletes kept; coach, staff and Team IMPACT cards dropped), rejects
  known staff names (Toledo's Brandon Hannum and Carrie Schonter-Cherry),
  staff-like rows with no athlete fields and Team IMPACT rows, and checks the
  committed file for those rows plus season lines, eligibility years, positions,
  numbers, bio IDs and finite statistics. It runs in `npm run test:services`.
- `.github/workflows/refresh-data.yml` runs on Node 24, runs `npm run fetch:stats`
  and `npm run fetch:logos`, then `npm run verify:data`, fails if any file
  outside the four generated files changed, and commits
  `client/src/data/espnTeamLogos.ts`, `client/src/data/macTeamStats.ts`,
  `server/data/macPlayers.ts` and `docs/stats-coverage.md`.
- Why only 325 of 3,617 players had numeric statistics before: the fetch used
  only NCAA leaderboards, which list national leaders rather than every roster
  athlete; school cumulative stats pages were not read for roster athletes;
  zero values were dropped; archive seasons were attached only to players who
  came from NCAA leaderboards; and roster bio IDs were not stored. The fetch
  now reads each school's Sidearm cumulative page
  (`/sports/<sport>/stats/<year>`) as the primary source for the current and
  archive seasons. Newer Sidearm pages ship the numbers in a Nuxt data payload;
  older Sidearm sites (Western Michigan and Sacramento State) render the same
  cumulative tables as HTML, and both templates are parsed into the same player
  records. Sidearm links a season by its start year, so 2026-27 basketball is
  `/stats/2026` and 2025-26 is `/stats/2025`. NCAA current leaderboards fill
  per-game averages and any key a school page does not publish. It matches each
  row inside one school by Sidearm bio ID, then exact
  full name (token order insensitive, accents normalized), then unique last name
  plus jersey number. A bio-ID conflict needs extra proof (same jersey number
  for an exact name, or compatible first name for last name plus number); the
  stale bio ID becomes an alias and the roster bio ID stays canonical.
  Ambiguous matches are rejected. Missing seasons or keys left by a failed
  import are filled from the previous verified numbers (`preserveSeasonStats`).
  Real zeros from school pages stay as 0; `-1`, blank and `-` are unavailable
  and dropped.
- Regenerated all rosters, team statistics and individual statistics on
  December 25, 2026: 124 team stat blocks and 3,574 players across 14 sports and
  13 schools, with 2,296 players (64%) holding current-season statistics (was
  325 before the school-page import and 1,865 before this pass) and 2,426 (68%)
  holding statistics in any season. The data file exports
  `macPlayersUpdatedAt`, shown as "Last successful data update" on team and
  player screens and exposed by `/api/status` and the roster response header
  `X-Players-Updated-At`. That pass's value was `2026-12-25T04:14:56.965Z`;
  the later data-reliability pass below adds per-season timestamps and a
  separate `macPlayersRefreshedAt` / `X-Players-Refreshed-At`. The player count
  stayed at 3,574 after the earlier change from 3,617 (calendar-year sports use
  the roster for the 2026 statistics season and one accent-variant duplicate
  identity was merged).
- Individual coverage: 5,641 player-season lines, 4,363 with reported numbers,
  120,636 stat values and 41,750 real zero values. By sport (current / any
  season): football 801 / 849, baseball 346 / 365, women's soccer 243 / 262,
  softball 221 / 235, volleyball 164 / 166, field hockey 124 / 127, women's
  lacrosse 99 / 118, men's basketball 156 / 157, women's basketball 142 / 147.
  At that point wrestling, gymnastics, men's and women's tennis and women's
  swimming had 0 numeric lines; the later pass below adds wrestling and tennis
  statistics. Men's and women's basketball current-season pages then filled
  every roster athlete at 11 of 13 schools; Ohio's 2026-27 pages were empty
  until the short-slug fix below restored its rosters and pages (15 men and 13
  women with current-season numbers). Western
  Michigan's older Sidearm pages now give current numbers for football (65 of
  104), men's basketball (13 of 14), women's basketball (13 of 13), baseball
  (28 of 30), softball (20 of 21), women's soccer (27 of 29) and volleyball (13
  of 13); Sacramento State football has 72 of 116. Football per-game yardage
  from both Sidearm templates and the NCAA leaderboard now uses one key per
  category, so player details show each per-game value once. `docs/stats-coverage.md`
  lists players, current and any-season counts and seasons with statistics by
  school and sport, with reported zero values and the last successful update;
  `npm run stats:coverage` rebuilds it and `npm run stats:coverage -- --check`
  fails when it is out of date. The refresh workflow commits it.
- Unavailable sources and limits: tennis cumulative pages publish win-loss
  records (now imported as numeric singles and doubles records by the tennis
  importer); wrestling pages are empty or PDF only (now imported from school
  PDFs for Buffalo, Central Michigan, Kent State and Ohio; Eastern Michigan has
  no PDF and Ohio's only PDF is 2025-26); gymnastics and swimming and diving
  still publish no cumulative player statistics. Ohio men's and women's
  basketball, volleyball, field hockey and swimming roster pages now load
  through Ohio's short Sidearm slugs; Eastern Michigan lacrosse still returns
  an empty shell, so previous verified players are kept there. Western Michigan
  does not sponsor wrestling, gymnastics or women's swimming (those pages
  return 404).
  Sacramento State is a football-only MAC affiliate, so it is only fetched for
  football; its football pages use the older Sidearm HTML tables, which are now
  parsed. Archive seasons cover athletes who are still on the current or season
  roster, so lines for players who have left the roster are not added unless
  they were preserved from earlier verified data. Older Sidearm pages publish
  fewer per-game columns than newer pages, so a few derived averages are absent
  rather than calculated. Identical stats are not invented for missing rows.
- Data audit of the regenerated file: 0 rows matching known staff, staff-like
  rows or Team IMPACT; seasons 3,574/3,574; position 92%; eligibility year 94%;
  jersey number 86%; image 89%; 2,426 players have numeric statistics in at
  least one season. Two same-school names appear in two sports (Kent State
  lacrosse/soccer and Ohio football/wrestling), which are real dual-sport
  athletes, not staff duplicates.
- `scripts/fetch-mac-stats.mjs` decodes HTML entities in roster names and
  fields before building player IDs. Earlier duplicate ID rows (`Payton
  O'Malley` and `D'Shawntae Jones`) are merged into single entries, and the
  accent-variant duplicate identity (`Núria` / `Nuria Jurjo`) is now merged.
  `generatedDataValidation.mjs` treats duplicate player identities per
  school/sport as errors, not warnings.
- `scripts/verify-stats-ingestion.mjs` covers Nuxt payload and older Sidearm HTML
  fixtures (football, basketball, volleyball and baseball), matching, the
  season-year rule, per-game key unification, preservation of old per-game
  keys and committed-data guards (including rejection of the old duplicate
  football per-game keys); `scripts/verify-stats-presentation.ts` checks sport
  groups, zeros, sorting and every committed player line. The unused duplicate
  legacy parser in `scripts/fetch-mac-stats.mjs` was removed; one shared parser
  handles both templates.
  `npm run verify:data`, `verify-roster-ingestion.mjs`,
  `verify-stats-ingestion.mjs` and `verify-stats-presentation.ts` pass.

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
  hubs, and Settings. Bottom bar picks and the saved storage key are unchanged.
  The default bar is Today, Scores, GameDay and Standings. Live stays in More
  and in the bottom bar editor, and the bar label for GameDay stays "GameDay".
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
  live-statistics routes' JSON 404 contract. `/api/health` and `/api/status` now
  report `storage.durable`, and the smoke test requires it to be `true`. The
  last local run passed 57 checks with 0 skips. `/api/highlights` accepts
  either a 200 with videos or
  the documented 503 with Retry-After when YouTube's public RSS feed is down.
- Native build checks: `.github/workflows/native-builds.yml` builds the
  Android debug APK (`android-debug-apk` artifact) and the iOS Simulator app
  (`ios-simulator-app` artifact, unsigned). Both jobs passed on December 24,
  2026 (run 51493577027, commit `6c80a0a`): Android with SDK Platform
  `android-37.0`, Build-Tools 37.0.0, Gradle 9.8.2, AGP 9.4.1 and Java 21;
  iOS with Xcode 26.6. Google does not publish a `platforms;android-37`
  package, so the workflow installs `platforms;android-37.0` (API 37.0) and
  checks that both the APK and `App.app` exist before upload. Since the 2.0.1
  stabilization pass default builds compile the production API
  `https://mobile-maction-api.onrender.com`; a manual run can override
  `api_base_url`. Details are in `docs/native-builds.md`.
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
- Opt-in beta monitoring is now implemented: off-by-default anonymous usage
  counts, D1/D7 retention, feature categories and JavaScript/WebView error
  reports, plus an in-app beta feedback form and admin-only
  `/api/beta/metrics`, `/api/beta/crashes` and `/api/beta/feedback` routes.
  No third-party SDK is used; see `docs/beta-monitoring.md`. Native process
  crashes outside the WebView are still not captured.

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
| `npm run check` (`tsc`) | passed locally and in CI on `416e675` |
| `npm run test:services` | passed, including score timestamp, NCAA box score fallback, beta retention and API request metric checks |
| `npm run verify:data` | passed in CI on `416e675`: 124 team stat blocks, 14 sports, 4,551 players, 0 duplicate IDs |
| Production build | passed locally and in CI |
| `npm run smoke` with `SMOKE_IMPORT_KEY` and `SMOKE_WRITE_SECURITY=1` | passed on `416e675`: 54 checks, 0 failed, 0 skipped |
| First-launch snapshot restore check | passed (`SNAPSHOT_RESTORE_OK`: saved standings, calendar and news served stale with old timestamps, then reported degraded after provider failure) |
| Restart and backup-restore check on `416e675` | passed (`RESTART_RESTORE_OK`: beta rows survived backup restore; saved standings 13 rows and calendar 714 games returned stale offline with original success times; Toledo news 80 stories) |
| `npm run stress` main run | passed: 0 harness errors, 116.8 s; see `docs/stress-test-report.md` |
| `npm run stress -- --skip-build` repeat on `416e675` | passed: exit 0, 0 harness errors; fast outage 1 provider call for 40 requests; hanging outage 15.14 s with health max 103.24 ms; see report |
| GitHub Actions CI run 51621549454 | passed on `416e675` |
| GitHub Actions Native app builds run 51621549365 | passed on `416e675`: Android debug APK and iOS Simulator app both built and uploaded |

Remaining failures and skips:

- The YouTube RSS feed returned HTTP 503 during the earlier smoke run and
  `/api/highlights` returned the documented structured 503. In the repeat smoke
  run on `416e675`, `/api/highlights` returned 200 with live videos. The
  external feed can still return 503; the smoke test accepts that structured
  outage as a pass.
- No automated service, smoke or stress test failed. During a total provider
  outage, bounded waits remain: podcast RSS about 15.1 s, fan blogs 12.3 s,
  news 12.2 s, ESPN scores 12.2 s, standings 11.4 s, MAC calendar 10.1 s,
  highlights 8.1 s, school schedule 5.1 s. Podcast RSS is the longest wait.
- `/api/espn/scores` still answers 200 with `games: []` on a cold provider
  failure, but marks `stale: true`, `unavailable: true` and
  `lastSuccessAt: null`; this is intentional so the client can show a notice
  and retry.
- Production WebSocket heartbeat/idle defaults (30 s / 300 s) were not waited
  out; the stress run used 1 s / 4 s test settings.
- No live sporting event, physical device, signed beta build or push delivery
  was tested.
- Native iOS/Android process crashes outside the WebView are not captured by
  the opt-in error reporter; store diagnostic reports or a native SDK would be
  needed to cover them.

## Final Beta Deployment Directive — December 24, 2026

Code, CI and documentation work for this directive is committed and pushed.
Items marked `[x]` were checked here; `[ ]` items need an external account,
signing key, hardware or a live event.

### 1. Remaining technical issues

- [x] Score refresh timestamp reflects successful provider retrieval: the
  scores hook uses only `lastSuccessAt`/`updatedAt` from the server and no
  longer falls back to the device fetch clock (`client/src/lib/scoreFeedTime.ts`).
- [x] NCAA box score failure resolved with fallbacks: the smoke test now picks
  a completed game, not a pregame ID. The route tries the public mirror, then
  NCAA's official public endpoint, then the last saved SQLite copy; a game
  without stats answers 404 instead of 502. Checked live (200) and with
  simulated primary failure, pregame 404, stale saved copy and cold 502.
- [x] Canceled iOS simulator build completed: the earlier iOS job on `b5f7500`
  was cancelled before any step; the new run 51621549365 on `416e675` passed
  the iOS Simulator job (Xcode 26.6, Simulator SDK 26.5, 15 MB app zip) and the
  Android job.
- [x] GitHub CI passes for both platforms on `416e675`: CI run 51621549454
  passed; Native app builds run 51621549365 passed Android and iOS.
- [x] API smoke and provider-outage tests repeated: local smoke passed 54
  checks, 0 failed, 0 skipped; stress repeat passed with 0 harness errors.

### 2. Production environment

- [ ] Deploy backend to a public HTTPS endpoint: not deployed. `render.yaml`
  is ready, but this workspace has no Render account or API key. Render needs
  a paid service plan for a persistent disk.
- [ ] Configure production API URL for both phone apps: blocked until a public
  URL exists. The native workflow already accepts `api_base_url`.
- [x] Persistent database storage and automated backups are implemented:
  SQLite on `DATA_DB_PATH`, daily backup scheduler with seven copies,
  `npm run backup:data`, and a verified restore procedure.
- [ ] Off-site backup copies (Render disk snapshots or downloaded backups) are
  not configured; current backups sit on the same disk.
- [x] Server error and feed monitoring is implemented: `/api/health`,
  `/api/status`, durable error log, feed health, opt-in crash reports and
  admin API request metrics.
- [ ] External uptime alerts, deploy failure alerts and log drain destination
  are not configured (need the hosting account and alert destination).
- [x] Production environment variables are documented in `.env.example` and
  `docs/deployment.md`; no secrets are in Git. The Render Blueprint generates
  the admin key.
- [x] Local restart and backup-restore recovery passed
  (`RESTART_RESTORE_OK`); production restart still needs one check after the
  first deploy.

### 3. Beta distribution

iOS

- [x] Existing App Store Connect application reused for iOS: **Mobile #MACtion**,
  bundle ID `CSC-POD.MAC-APP-Like-ESPN`, Apple ID `6463467308`, SKU `111946`.
- [ ] Apple Developer signing and provisioning: distribution certificate and
  App Store provisioning profile for `CSC-POD.MAC-APP-Like-ESPN` (with Push
  Notifications enabled) still need to be added to Codemagic.
- [x] Bundle identifier, version and build numbers finalized: iOS
  `CSC-POD.MAC-APP-Like-ESPN`, marketing version `2.0.1`, automatic build
  number increment from TestFlight/latest Codemagic build; Android remains
  `com.mobilemaction.app`, version `2.0.1`, build `1`. Both versions come from
  `package.json` `version` (`npm run sync:version`).
- [ ] Signed release build: not generated (needs Apple signing in Codemagic).
- [ ] App Store Connect upload and TestFlight distribution: Codemagic workflow
  prepared (`submit_to_testflight: true`, `submit_to_app_store: false`); not
  run yet (needs signing assets and `VITE_API_BASE_URL` in Codemagic).
- [x] Unsigned iOS Simulator build passes in CI and uploads an artifact.

Android

- [ ] Signed Android App Bundle: not generated; no upload keystore or Play
  Console account. The debug APK artifact builds and is 22 MB.
- [ ] Google Play Console app record and internal/closed testing tracks: not
  configured (no account).
- [x] Application id, version name `2.0.1` and versionCode `1` finalized in
  `android/app/build.gradle`; signing steps are in `docs/release-process.md`.

### 4. Physical device testing

- [ ] Install and launch, push and deep links, background audio and lock-screen
  controls, live scores/stats, offline recovery, update preference retention,
  and screen-size/navigation checks: all remain untested on physical hardware.
  The sandbox has no iPhone, Android phone, Xcode simulator runtime or push
  credentials. The checklist is in the section above.

### 5. Store compliance

- [x] Privacy Policy and Terms of Use are finalized in `shared/legal.ts`,
  updated for opt-in diagnostics, feedback and retention, and served at
  `/privacy` and `/support`; the in-app page reads the same text.
- [ ] Public privacy/support URLs for store listings: blocked until the
  backend is deployed.
- [ ] Apple App Privacy and Google Play Data Safety forms: draft answers are
  in `docs/store-compliance.md`; forms are not submitted (no store accounts).
- [x] Third-party sources, disclaimers, attribution and removal path are
  documented.
- [ ] Legal clearance of third-party marks, feed terms, audio streams and
  highlight embedding is not completed; owner/counsel review is needed.
- [x] App icons and splash screens are finalized from existing brand artwork:
  iOS 1024×1024 opaque icon; Android adaptive icon with navy background and
  foreground shield, legacy and round mipmaps 48–192 px; iOS and Android splash
  images on MAC navy; and `store-assets/play-icon-512.png` (512×512). On-device
  appearance and adaptive safe zones were not checked on hardware.
- [x] Store listing descriptions and keywords are drafted in
  `docs/store-compliance.md`.
- [ ] Real store screenshots are not created (need a functional build with the
  production API on device sizes).
- [x] Support contact is set to `Mobilemaction@gmail.com` by default with
  environment overrides, and in-app feedback routes exist. The owner still
  needs to confirm the mailbox is monitored.

### 6. Beta monitoring

- [x] Privacy-conscious crash reporting: opt-in JavaScript/WebView error
  reports with message/stack/category, no device ID, kept 90 days. Native
  process crashes outside the WebView remain uncovered.
- [x] Daily and monthly active user tracking: opt-in, 30-day unique hashed
  beta IDs, shown in `/api/beta/metrics`.
- [x] User retention metrics: D1 and D7 cohorts and rates, only counted when
  the measurement day has passed.
- [x] Feature usage analytics: broad screen categories, once per category per
  session; hidden screens map to `other`.
- [x] API performance and failure monitoring: per-route counts, 4xx/5xx
  counts, average and max duration since server start, plus the durable error
  log and feed health.
- [x] In-app beta feedback submission: Settings → Beta Program form, stored
  up to 90 days with no ID or email; existing email draft option remains.
- [x] Privacy policy updated for all new data; details in
  `docs/beta-monitoring.md`.
- [ ] No third-party crash/analytics service is configured; the opt-in
  self-hosted path is used instead.

### 7. Release management

- [x] Reproducible build process: CI on Node 24 and Java 21, fixed `npm ci`,
  build commands and checks documented in `docs/release-process.md`; Android
  debug APK and iOS Simulator app artifacts build on `416e675`.
- [x] Version numbering and changelog: `2.0.1` / build `1`, one version source
  in `package.json`, bump rules and `CHANGELOG.md` added.
- [x] Rollback procedure documented: Render deploy rollback, SQLite backup
  restore, `git revert`, and store rollout halt/fix steps.
- [x] Remaining known issues are documented in this file and
  `docs/release-process.md`.
- [x] Installable compilation-only test artifacts exist: `android-debug-apk`
  and `ios-simulator-app` from run 51621549365. Those older artifacts compiled
  `https://example.invalid`; the 2.0.1 native workflow now defaults to
  `https://mobile-maction-api.onrender.com`.
- [ ] Installable functional/signed beta builds for testers: blocked by the
  missing deployed API URL, Apple/Google accounts, signing keys and store
  records.

## Development directive

- Branding, layout and existing screens were not redesigned; hidden features
  stay hidden and existing functionality is preserved.
- Every change that could regress has a check in `npm run test:services`,
  `npm run verify:data`, the smoke test or the CI workflow.
- No scores, stats, links or blog posts were invented. When a source has no
  data, the app says so or marks it stale.

## Final Beta Development Priorities — December 24, 2026

Status of the eight-section "Final Beta Development Priorities" list. `[x]`
items were checked locally; `[ ]` items need an external account, signing key,
physical device or live event.

### 1. Player data accuracy

- [x] Roster ingestion excludes coaches, administrators and support staff:
  next-gen cards with `/roster/coaches/` or `/roster/staff/` bio links are
  skipped, and legacy parser links to coach/staff slugs are rejected. Team
  IMPACT honorary members (name `(Team IMPACT)` or position
  `Team IMPACT Player`) are also skipped as non-varsity entries.
- [x] Toledo staff Brandon Hannum and Carrie Schonter-Cherry are absent from
  all sports in the regenerated file; the validator rejects those names and
  any staff-like row with no athlete fields.
- [x] All schools and sports regenerated and audited: 3,574 players, 124 team
  stat blocks, 14 sports, 0 staff rows, 0 Team IMPACT rows, 0 duplicate
  identities or season labels; seasons/positions/years/numbers/bio IDs/stats
  checked by `scripts/verify-roster-ingestion.mjs` and `npm run verify:data`.
  Individual statistics now cover 2,296 players in the current season (was 325
  before the school-page import) and 2,426 in any season; basketball school
  pages use the Sidearm start-year link, and older Sidearm HTML tables at
  Western Michigan and Sacramento State are parsed. `docs/stats-coverage.md`
  lists coverage by school, sport and season.
- [x] Automated regression fixtures for next-gen/legacy parsing, staff-like
  rows, known staff names, Team IMPACT rows, Sidearm stats parsing/matching,
  zero versus unavailable, season preservation and committed-file checks are
  part of `npm run test:services`.

### 2. Statistics presentation

- [x] Sport-specific categories are defined in `shared/statPresentation.ts`;
  empty categories are hidden and an unknown key is kept under "Other".
- [x] Baseball and softball no longer show a Yardage (football) category;
  `verify-stats-presentation.ts` checks every committed team block.
- [x] Missing values are omitted (team cards) or shown as "—" with a note
  (game comparisons), not as zero; a real zero still shows as zero. Player
  cards group reported numbers by sport category, show "Not reported" when the
  sorted stat is missing, and keep zeros as 0.
- [x] The Players tab can sort by sport-specific stats (high to low or low to
  high). Athletes with a reported number come first and athletes without one
  stay at the end; missing is never treated as zero.
- [x] Season and last successful data update are shown on team stat cards and
  player stat headings; the generated player update time is exported as
  `macPlayersUpdatedAt`, sent in `/api/status` and the `X-Players-Updated-At`
  header, and shown in the school Players tab as "Last successful data
  update". Season by Season lists earlier archive seasons and says when a
  season has no reported numbers.
- [x] Checked the Players tab in the preview browser at a 390 px mobile width
  on December 24, 2026: Toledo showed 105 football players after the sport
  filter, the sort list offered 81 football stats, sorting by Rushing Yards
  Per Game showed 78.5, 65.2 and 41.4 before "Not reported" rows, player
  details showed grouped categories with real zeros, Connor Walendzak listed
  2026, 2025, 2024 and 2023 seasons, a player with no current stats showed the
  "No statistics reported" message, the update time was visible and the page
  had no horizontal overflow. Other schools and screens were not rechecked.

### 3. Image handling

- [x] `SafeImage` provides one fallback chain for external images: source →
  optimized fallback source → local team logo library → ESPN logo list →
  initials or the branded `/maction-logo.svg` placeholder. It is used by
  player, news, game, score, standings, school, podcast, highlights, sounds,
  settings and other screens that display remote images.
- [x] Local bundled/public logos remain as before. Broken external images do
  not leave broken icons or empty boxes because the fallback keeps the same
  container size. The Today screen was checked in the preview browser during an
  earlier pass, and the Toledo Players tab was checked again in this pass (279
  players with a data update time, no staff names and loaded logos; see the
  player statistics section); other screens were not individually reviewed.

### 4. Production infrastructure

- [x] `render.yaml` uses the `1c-2g` plan (1 CPU, 2 GB RAM, above the 1 GB
  minimum) with a 1 GB disk at `/var/data`.
- [ ] Deploy the production backend: blocked, no Render account or API key in
  this workspace. See `docs/deployment.md`.
- [ ] Configure production API endpoints for iOS and Android: blocked until
  the public HTTPS URL exists; the native workflow and `VITE_API_BASE_URL`
  steps are ready.
- [x] Uptime, durable-storage and feed-failure alert workflow prepared in
  `.github/workflows/uptime-check.yml`: runs `scripts/check-production-health.mjs`
  (logic in `scripts/lib/uptimeChecks.mjs`), which checks `/api/health` and
  `/api/status` with retries. It fails when either response is not HTTP 200,
  when `storage.durable` is not `true` (the database can fail while
  `/api/health` still answers), or when `/api/status` lists any feed as `down`.
  On failure it fails the workflow and opens/comments on the issue `Production
  health check failed`. It skips until the repository variable
  `PRODUCTION_API_URL` is set after deployment. Local checks simulate database
  storage failure, down feeds, provider errors and timeouts; not run against a
  live production URL because none exists yet.
- [x] Automated local backups (daily, seven copies) and restore procedure are
  implemented and were verified locally with `RESTART_RESTORE_OK`.
- [ ] Off-site backup copies are not configured: backups currently sit on the
  same Render disk. Needs Render disk snapshots or separate storage credentials.
- [x] Local restart persistence verified; production restart verification is
  blocked until deployment.
- [x] Stress harness repeated locally on the final production bundle: 128.6 s,
  0 harness errors, 503 during the 15 s database lock after 660 ms while health
  probe max was 20.64 ms, 40 cold-outage score requests shared 1 provider call,
  WebSocket limits and rate limits held. Deployed-environment stress testing
  is blocked until deployment.

### 5. Beta monitoring

- [x] Foreground/background tracking: WebView `visibilitychange`,
  `pause`/`resume`, `focus`/`blur` and `pagehide`/`pageshow` mark the session
  in background and start a fresh session (with `app_open` and current screen
  category) when it returns. Daily active users remain unique per hashed
  install per UTC day.
- [x] 60-second session timer fixed: the timer runs only while the document is
  visible, and hidden focus/resume/pageshow events do not start a session or
  send `app_open`. Genuine foreground returns start one session and send one
  `app_open` without duplicate events. `scripts/verify-beta-session.ts` is a
  regression test for hidden timer ticks and foreground return, and runs in
  `npm run test:services`.
- [x] DAU/MAU and D1/D7 retention checks pass, including new sessions on
  return from background and on a new UTC day.
- [x] Scheduled retention cleanup runs 90 s after startup and every 6 h, with
  a 15-minute retry on failure; covered by service checks.
- [x] Crash reports exclude sensitive information: client and server redact
  emails, Authorization/Bearer values, password/secret/token/key pairs, URL
  query strings/fragments, UUIDs, IP addresses, phone numbers and long mixed
  tokens. Unit checks and smoke checks confirm redaction.
- [x] Accessible summary: admin-only `GET /api/beta/summary` combines
  engagement, errors, feedback, feed reliability and API timings; the
  `README` documents `npm run beta:summary`, which prints a readable Markdown
  report. Checked against a local production-mode server (exit 0; redacted
  crash visible in the output). `docs/beta-monitoring.md` is updated.

### 6. Native application testing

- [x] Android debug APK and unsigned iOS Simulator app builds compile in
  GitHub Actions: Native app builds run 51671261546 on `62e5b0c` passed the
  Android and iOS jobs with the finalized icons and splash screens. On
  `6701a57`, run 51693452785 built the Android debug APK; its iOS job was
  cancelled by GitHub after 15 minutes queued for a macOS runner without
  starting. Run 51681230180 on `4878ddb` built and uploaded both artifacts.
- [ ] Signed iOS release build/archive and signed Android App Bundle: blocked
  (no Apple Developer or Google Play signing credentials, keystore or store
  records).
- [ ] Physical-device installation, push notifications in foreground,
  background and terminated states, poor connectivity/offline recovery, deep
  links, external links, sharing and saved preferences, and live-event score/
  schedule/standings validation: all blocked on physical hardware and push
  credentials. The detailed checklist is earlier in this file.

### 7. App Store and beta distribution

- [x] Branded app icons and splash screens replace the default Capacitor
  placeholder using the existing MAC shield on MAC navy: iOS 1024×1024 opaque
  icon, Android adaptive/legacy/round mipmaps, iOS and Android splash images,
  and `store-assets/play-icon-512.png` (512×512). Checked by file inspection;
  not viewed on a device.
- [ ] Apple Developer/App Store Connect and Google Play signing configuration,
  store records and TestFlight/Play closed-testing releases: blocked on
  accounts and signing material; steps are in `docs/release-process.md`.
- [ ] Real store screenshots: blocked on a functional build with the
  production API and device sizes.
- [x] Privacy disclosures, support links, listing drafts and retention text
  are documented in `shared/legal.ts` and `docs/store-compliance.md`; public
  URLs await deployment.
- [ ] Content/branding permissions and legal clearance remain owner/counsel
  decisions; no new branding was designed here.
- [ ] Initial controlled beta of about 15 testers: blocked until signed builds
  and a deployed API exist.

### 8. Final quality assurance

- [x] All automated service and API tests repeated: see the verified results
  table below.
- [x] Critical/high-priority defects in this list fixed (staff rows, stat
  categories/missing values, image fallbacks, monitoring gaps, placeholder
  icons/splash).
- [x] Outdated README quicksheet replaced with current setup, checks, data
  pipeline, monitoring, phone build and blocker documentation.
- [x] Existing branding, navigation, screens and intentionally hidden
  features preserved.

### Verified results on the final working tree (December 25, 2026)

| Check | Result |
| --- | --- |
| `npm run verify:data` | passed: 124 team stat blocks, 14 sports, 3,574 players, 2,296 with current-season stats, 2,426 with stats in any season, 9 sports covered; stats-coverage report matches; overwrite guards passed |
| `npm run check` (`tsc`) | passed (exit 0) |
| `npm run test:services` | passed (exit 0): 70 service `ok` lines plus scenarios, standings, live scores, fan blogs, security, roster ingestion, statistics ingestion, statistics presentation, beta session and uptime check scripts |
| `npm run build` | passed: web bundle and `dist/index.js` built |
| `npm run smoke` with `SMOKE_IMPORT_KEY` and `SMOKE_WRITE_SECURITY=1` on a fresh production-mode database (port 3299) | passed: 57 passed, 0 failed, 0 skipped; includes `/api/beta/summary`, crash redaction, `playersUpdatedAt` on `/api/status`, `X-Players-Updated-At` and `storage.durable: true` on `/api/health` and `/api/status` |
| Preview browser check of the Players tab at 390 px width | passed: Western Michigan football (104 players) sort list has 43 choices, including one Rushing Yards Per Game and one Receiving Yards Per Game, with no duplicate labels; Jalen Buckley detail shows Rushing Yards Per Game once per section (91.5 yards per game, 206 attempts, 1,098 net yards, 14 touchdowns; seasons 2026, 2025, 2024); Western Michigan men's basketball (14 players) Augustinas Kiudulas shows 2026-27 13 games, 12 starts, 302 minutes, 12.2 points per game and 4.5 rebounds per game; Sacramento State football (116 players) Adam Taylor shows 2026 defensive and kick-return stats |
| `npm run beta:summary` (earlier pass on `62e5b0c`) | passed (exit 0): Markdown summary printed; crash email/token redacted |
| `node scripts/stress-test.mjs --skip-build` (earlier pass on `62e5b0c`) | completed in 128.6 s with 0 harness errors; health ramp all 200 (c=500: 1,526.5 req/s, p95 1,645.55 ms); roster 800×200; DB lock 503 after 660.15 ms, health max 20.64 ms; WS idle 0/1000 open; payloads 1/16/101 MiB rejected 1009; fast outage 1 provider call for 40 requests; hanging provider groups 15.3 s with 0 client timeouts; RSS peak 469.6 MB |
| Native icon/splash files | generated and inspected: iOS 1024×1024 RGB no alpha; Android mipmaps 48–192 px plus 108–432 px adaptive foregrounds on navy background; iOS 2732×2732 splash; Play icon 512×512 |
| GitHub Actions CI run 51723365910 | passed on `52f1053` (basketball and legacy Sidearm ingestion corrections) |
| GitHub Actions Native app builds run 51723365936 | passed on `52f1053`: Android debug APK and iOS Simulator app both passed |

Still blocked outside this workspace: Render deployment and public URL,
production API configuration, external alert destination activation
(`PRODUCTION_API_URL`), off-site backup storage, Apple/Google signing accounts
and store records, physical devices, push credentials, real store screenshots,
live-event validation and legal clearance.

## Remaining priorities — December 25, 2026 (data reliability and coverage)

Scope of this pass: data reliability, statistical coverage, repeat automated
validation and updated limitation/blocker notes. No redesign, navigation change
or unrelated feature was added. Deployment and store items below still need
external accounts, credentials or hardware.

### 1. Data reliability

- [x] Last refresh attempt is separate from the last successful source update:
  - Every season line in `server/data/macPlayers.ts` now has optional
    `updatedAt` (when the source last supplied numbers for that line).
  - `preserveSeasonStats` stamps fresh source numbers with the run time and
    keeps the old timestamp when numbers are retained from the previous file;
    older lines without their own stamp use the previous file's
    `macPlayersUpdatedAt`.
  - `macPlayersUpdatedAt` is now the newest line timestamp (last successful
    statistical update). The new `macPlayersRefreshedAt` is the time of the
    completed refresh run, even when no new numbers arrived.
  - `/api/status` sends both `playersUpdatedAt` and `playersRefreshedAt`; roster
    responses send `X-Players-Updated-At` and `X-Players-Refreshed-At`, both
    exposed through CORS. `usePlayers` reads both headers. SchoolProfile shows
    "Last successful data update" and "Last refresh attempt"; PlayerCard shows
    "Updated ..." on each season line; Settings has a Data Sources card with
    the player timestamps and each feed's status, last attempt, last success and
    last error when not OK. The Settings and SchoolProfile changes were checked
    by typecheck/build and API smoke, not viewed in a browser here.
  - This run produced `macPlayersUpdatedAt = 2026-12-25T18:40:05.102Z` and
    `macPlayersRefreshedAt = 2026-12-25T18:40:05.102Z`. Of 4,684 numeric season
    lines, 4,336 received the run timestamp and 348 retained the earlier
    timestamp `2026-12-25T04:14:56.965Z` (for example Akron men's and women's
    basketball 2025-26 archive lines that were not re-read this run). A failed
    archive fetch therefore did not move the retained line's time forward.
- [x] Five existing identical-stat warnings verified on the official cumulative
  pages with the same parser (`parseSidearmSeason`):
  - Akron football 2026: Charlie Volpe and Brandon Smith (12 GP, 1 tackle, 1
    solo, 0 assists); Ty Watkins and DaWayne Galloway Jr. (3 GP, 4 tackles, 3
    solo, 1 assist).
  - Ball State football 2025: Eli Hohlt and Caden Britton (12 GP, 1 tackle, 1
    solo, 0 assists).
  - Toledo football 2026: Tyler Hackenbracht and Jordan Fox (2 GP, 2 tackles, 0
    solo, 2 assists).
  - Western Michigan football 2026: Carlos Mitchell Jr. and Angelo Chapman (1
    GP, 1 tackle, 1 solo, 0 assists).
- [x] New identical-stat warnings from the added importers were also checked
  against the source rows. The refresh now reports 19 warnings: the 5 verified
  football lines plus 14 real duplicates from the new sports. In tennis,
  Bowling Green women's 2024-25 (Lucia Gaio and Qianyu Liu repeat Konstantina
  Adamopoulou: 1-0 singles and 1-0 doubles) and Buffalo women's 2025-26 (Maria
  Glowacka repeats Julia Laspro: 0-2 singles and 0-2 doubles, 0-1 conference)
  come from distinct rows on the official cumulative pages. In Central Michigan
  wrestling, David McCarthy Jr. and Cristian Haslem both appear in the PDF with
  3-4 overall/tournament, 2 bonus wins, 1 fall and 1 technical fall. In Kent
  State wrestling, ten repeated lines come from distinct PDF rows (for example
  Braxton Quaintance, Jake Landis and Ronald Dimmerling repeat Aiden Milam's
  4-4 overall, 0-0 dual/MAC, 4-4 tournament line; Holden Martin, Jake Jonker
  and Tommy Reed repeat Billy Hoelscher's 0-2 line). These are real ties in
  small records, not wrong athlete associations.

### 2. Statistical coverage

- [x] Ohio basketball and roster gaps: Ohio's short Sidearm slugs (`mbball`,
  `wbball`, `wvball`, `fhockey`, `wswim`) are now used for both rosters and
  cumulative stats pages. Ohio men's basketball has 15 players with 15
  current-season stat lines (2026-27, plus 2025-26); Ohio women's basketball
  has 16 players with 13 current-season lines (2026-27) and 14 with stats in
  any season. Ohio volleyball has 16 players (15 current), field hockey 23 (23
  current) and women's swimming and diving 26 roster players (no cumulative
  player stats feed).
- [x] Wrestling importer: `scripts/lib/pdfTextExtraction.mjs` reads the PDFs
  (classic/compressed objects, Form XObjects, ToUnicode maps, text positioning)
  and `scripts/lib/wrestlingStatsParsing.mjs` maps the four school layouts by
  column x position so blank cells do not shift columns. `fetch-mac-stats.mjs`
  finds each school's wrestling statistics PDF link and downloads it through
  `/documents/download/`. Results: Buffalo 31 of 32 rows matched (2026-27),
  Central Michigan 24 of 24 (2026-27), Kent State 37 of 38 (2026-27) and Ohio
  16 of 24 under 2025-26 because Ohio's only PDF is the 2025-26 archive.
  Eastern Michigan publishes no wrestling stats PDF. Total: 153 wrestling
  roster players, 92 with current-season stats and 108 with stats in any
  season. Columns missing from a layout stay absent; printed zeros are kept.
- [x] Tennis importer: `scripts/lib/tennisStatsParsing.mjs` reads singles and
  doubles win-loss records from the newer Nuxt payload and older HTML tables,
  sums a player's lineup rows and skips Total/percentage rows. Stats-page bio
  ids are dropped because they can differ from current roster bio ids; matching
  uses the athlete's full name. Seasons are addressed by label: current 2026-27
  and archives 2025-26, 2024-25 and 2023-24. Results: men's tennis has 34 roster
  players, 14 with archive stats (27 stat lines) and 0 current; women's tennis
  has 79 roster players, 8 current (Eastern Michigan, the only school with a
  2026-27 page) and 34 with stats in any season (57 lines).
- [x] Gymnastics and swimming/diving: documented limitation, no invented
  numbers. Gymnastics uses the `womens-gymnastics` roster path, which adds the
  available rosters (120 players across six schools) with MAC standings only.
  Women's swimming and diving has 212 roster players across eight schools with
  MAC standings only; Miami's `swimming-and-diving` page lists men and women
  together, so it is skipped for women's swimming. Neither sport publishes a
  cumulative player statistics table.
- [x] Preserved data and safeguards: `preserveSeasonStats` keeps previously
  verified numbers and their timestamps; standings-only sports now keep previous
  verified players when a roster page fails (and for skipped rosters). The
  validation guards still pass (overall/group keep ratios, coverage floors,
  no duplicate identities/bio ids/seasons, current stats equal the first season
  line), and a season line's `updatedAt`, when present, must be a valid date.
  Team stat blocks remain at 124; players rose from 3,574 to 3,755 because the
  Ohio, gymnastics and swimming roster pages now load.
- [x] Coverage totals after the pass: 3,755 players, 2,449 with current-season
  stats (65%), 2,636 with any-season stats (70%), 5,990 player-season lines
  (4,684 with numbers), 126,767 stat values and 43,063 real zeros across 12
  sports with statistics (was 9). `docs/stats-coverage.md` was regenerated.

### 3. Beta deployment — remaining blockers

- [ ] Deploy the production backend on the configured 2 GB plan (`1c-2g` in
  `render.yaml`): blocked; this workspace has no Render account or API key.
  The Render signup/setup button was shown in chat. Steps remain in
  `docs/deployment.md`.
- [ ] Production API endpoints (`VITE_API_BASE_URL` for native builds): blocked
  until the public HTTPS URL exists.
- [ ] External uptime monitoring activation: prepared in
  `.github/workflows/uptime-check.yml`; it skips until the repository variable
  `PRODUCTION_API_URL` is set after deployment. Local alert-logic checks pass.
- [ ] Automated off-site backups: local daily backups and restore were already
  verified; copies currently sit on the same Render disk. Off-site copies need
  Render disk snapshots or separate storage credentials.
- [ ] Signed iOS/Android release builds, TestFlight and Google Play closed
  testing, physical-device/push/connectivity recovery checks: blocked on Apple
  and Google accounts, signing assets, store records and hardware. CI still
  builds the Android debug APK and unsigned iOS Simulator app.

### 4. Final validation on this working tree

| Check | Result |
| --- | --- |
| `npm run fetch:stats` | passed: 124 team stat blocks, 3,755 players, 2,449 with current-season stats, 2,636 with any-season stats; validation passed before writing |
| `npm run check` (`tsc`) | passed (exit 0) |
| `npm run verify:data` | passed: coverage matches, overwrite guards passed; 19 identical-stat warnings all checked against source rows (5 football, 3 tennis, 1 Central Michigan wrestling, 10 Kent State wrestling) |
| `npm run test:services` | passed (exit 0): service, scenarios, standings, live scores, fan blogs, security, roster ingestion (3,755 players, 0 staff rows), statistics ingestion (12 sports covered), statistics presentation (3,755 players), beta session and uptime checks |
| `npm run build` | passed: web bundle and `dist/index.js` built |
| `npm run smoke` on a fresh production-mode database (port 3299, `SMOKE_IMPORT_KEY` and `SMOKE_WRITE_SECURITY=1`) | passed: 57 passed, 0 failed, 0 skipped; includes `/api/status` with valid `playersUpdatedAt`/`playersRefreshedAt`, and `X-Players-Updated-At`/`X-Players-Refreshed-At` on the roster response with refreshed time not earlier than updated time |
| New tests added | timestamp retention/migration in `verify-stats-ingestion.mjs`, tennis Nuxt/legacy-table fixtures, wrestling season-label fixtures, PDF/legacy name fallback matching, wrestler/tennis presentation groups and committed wrestling/tennis assertions in `verify-stats-presentation.ts`, and refreshed timestamp/header checks in `verify-roster-ingestion.mjs` and `smoke-api.mjs` |

Documentation updated: `README.md` (pipeline and timestamps), `docs/live-scores.md`
(statistics are separate from score feeds), `docs/stats-coverage.md`
(regenerated), `CHANGELOG.md` and this page. Existing branding, navigation and
intentionally hidden features were preserved; the only UI additions are the
Settings Data Sources card, the SchoolProfile refresh-attempt line and the
per-season update time on player cards.

## 2.0.1 stabilization and QA pass — December 30, 2026

### Release blockers addressed

- **Beta update notice:** `/api/app-version` now returns `serverVersion` (the
  deployed server code) and `testerVersion` separately. Beta is the default:
  `latestVersion` is `null` for legacy and beta requests unless
  `APP_TESTER_VERSION` is set, `minVersion` is `null`, mandatory updates are
  disabled, and `iosUrl`/`androidUrl` are `null`. The beta dialog has only
  **OK** and never opens a store link. Public store behavior needs
  `APP_PUBLIC_STORE=true` and uses `APP_LATEST_VERSION` only. See
  `docs/app-updates.md`.
- **Production API base URL:** confirmed as
  `https://mobile-maction-api.onrender.com` in `shared/appConfig.ts`. Phone
  builds use it when `VITE_API_BASE_URL` is empty. The Codemagic workflow stops
  if `VITE_API_BASE_URL` is not this address. The GitHub native workflow now
  defaults to this address.
- **Cold starts and recovery:** `client/src/lib/http.ts` retries safe requests
  (5 attempts, 15-second timeout, backoff with jitter, `Retry-After`; no retry
  for 404 or unsafe methods). `ServerStatusBanner` shows retrying, offline or
  failed state with **Try again**, and refetches active data when the device
  comes online. WebSocket reconnects with backoff. Scores, standings, calendar,
  news, highlights, podcasts and alerts use the retry helper. The session cache
  fallback covers news, highlights, standings and the MAC calendar. The screen
  error boundary resets on route change.
- **Preference retention:** the existing `localStorage` keys are unchanged and
  now live in `client/src/lib/storageKeys.ts` (favorite school, following,
  bottom tabs, game alerts, push token, beta diagnostics, install id, security
  outbox). `parseFollowing` is exported and tested. The iOS bundle ID
  `CSC-POD.MAC-APP-Like-ESPN` and Android application ID
  `com.mobilemaction.app` are unchanged.

### Functional corrections addressed

- **National Media:** searches cover all 12 full members, Sacramento State
  football and non-revenue sports. Affiliates are recognised only in their MAC
  sport and membership dates. Field Hockey is separate from Hockey. Basketball,
  swimming and diving, tennis and golf use the named gender or map to both
  sport ids.
- **News preservation:** partial or empty national, Sidearm and RSS refreshes
  merge with the last good stories; an empty answer never overwrites the cache
  or snapshot.
- **Sharing:** MAC site news shares `/news/article?url=...`; national news
  shares the outlet URL. Podcast shares use app routes, not audio URLs.
- **Podcasts:** episode filtering is strict and returns an empty list when no
  episode matches; unrelated episodes are never a fallback.
- **This Year's Champions:** a phase or season is complete only when all
  applicable championships are decided (Fall 9, Winter 11, Spring 14;
  Men's Swimming and Diving excluded because the MAC no longer sponsors it).
- **Duplicate athlete warnings:** all 19 warnings from `npm run verify:data`
  were checked against live school sources (Akron, Ball State, Toledo and
  Western Michigan football cumulative pages; BGSU and Buffalo tennis pages;
  Central Michigan and Kent State wrestling PDFs). Each pair is two different
  athletes with equal real numbers. No misattribution was found and no data was
  changed.

### Final validation

| Check | Result |
| --- | --- |
| `npm ci --no-audit --no-fund` | passed (exit 0) |
| `npm run check:version` | passed; native versions match `package.json` 2.0.1 |
| `npm run check` (`tsc`) | passed (exit 0) |
| `npm run verify:data` | passed; 124 team stat blocks, 14 sports, 3,755 players, 2,450 with current-season stats, 2,637 with any-season stats; 19 duplicate-stat warnings re-verified live (no misattribution) |
| `npm run test:services` | passed (exit 0); includes expanded app-update, national-news and new release-readiness checks |
| `npm run build` | passed; web bundle and `dist/index.js` built |
| Local API smoke (`SMOKE_BASE_URL=http://localhost:3123`, production-mode build, fresh database, `SMOKE_IMPORT_KEY`) | passed: 57 passed, 0 failed, 0 skipped; includes `/api/app-version` beta and legacy null responses |
| Production read-only smoke, first run (`SMOKE_BASE_URL=https://mobile-maction-api.onrender.com`, `SMOKE_READ_ONLY=1`) | 37 passed, 7 skipped, 2 failed. Both failures were `/api/app-version` checks because Render still served the old server code before the auto-deploy finished. |
| Production read-only smoke, after Render auto-deploy (`https://mobile-maction-api.onrender.com`, `SMOKE_READ_ONLY=1`) | passed: 39 passed, 0 failed, 7 skipped. `/api/app-version?channel=beta&platform=ios&version=2.0.1` and `/api/app-version` both return `channel: "beta"`, `latestVersion: null`, `minVersion: null`, `serverVersion: "2.0.1"`, `testerVersion: null`, `mandatoryUpdatesEnabled: false`, `iosUrl: null`, `androidUrl: null`. Admin and write checks were skipped by design. |
| Browser QA (Chromium, built app) | 15 routes loaded at 390×844 and 320×568 with no horizontal overflow: Today, Scores, Standings, #MSCnarios, Schools, Toledo profile, News, Highlights, Podcasts, Champions, Settings, Rivalries, History, Media, Fan Blogs. Bottom navigation, podcast link, in-app back, browser back, shared `/news/article?url=...` route, news dialog **Read Full Article** link and podcast share route checked. Favorite-school theme switched the root to `toledo`. Offline banner appeared; cached News stayed visible offline; first two injected 503 score responses were retried and the Scores page loaded with the banner cleared. After an offline lazy-load error, changing route cleared the error boundary. |
| Safe areas and layout | `index.html` uses `viewport-fit=cover`; `--safe-top/right/bottom/left` use `env(safe-area-inset-*)`. Device notch and home-bar padding were not checked on hardware. |
| Native workflow and Codemagic config | `verify-release-readiness.ts` confirmed bundle ID, Apple ID, SKU, `MAC Chat` beta group, `expire_build_submitted_for_review: false`, `submit_to_app_store: false`, automatic build number, and production API URL enforcement. Native app builds run `52676316490` on commit `71eeaa6`: both the Android debug APK job and the iOS Simulator app job passed. Signed iOS/Android builds are not available in this sandbox. |

### Remaining limitations from this pass

- **Server deploy completed:** Render auto-deployed the `main` branch after
  commit `71eeaa6` was pushed on December 30, 2026. Production
  `/api/app-version` now returns the beta-safe response for beta and legacy
  requests, verified by read-only smoke. If Render rolls back or a future
  deploy fails, deploy the new server code before the TestFlight build.
- **No physical device test here:** clean install and upgrade on iOS, and
  Android install/upgrade, were not run. Preference retention is checked by
  code, key names and route tests, not by a device WebView upgrade.
- **Native signed builds:** GitHub Actions run `52676316490` compiled the
  debug Android APK and unsigned iOS Simulator app successfully. The signed
  TestFlight build is made by Codemagic when the user starts the workflow; it
  was not run in this sandbox.
- **External highlights feed:** during local browser QA the MAC highlights
  feed answered 503, so the Highlights page showed its unavailable state;
  layout and navigation were checked, but live highlight playback was not.
- **Offline limits:** the app has no full app-shell cache. Screens already
  loaded keep cached data offline; a screen never opened before going offline
  shows the error boundary with **Reload** and **Back to Today**, and loads
  again after the connection returns and the reader changes route.
- **Theme contrast:** contrast was sampled by script only; the low-contrast
  hits from the sample were labels on gradient or transparent backgrounds, so
  they were not confirmed failures. Manual visual contrast review remains
  recommended.
