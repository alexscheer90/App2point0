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
- Regenerated on December 24, 2026: 124 team stat blocks and 4,553 players
  (was 4,609). The fetch run wrote both files first. During that run Akron's
  football roster page showed only 2027 coaches, so the Akron football block
  had 19 players. The roster fallback above was added, and the Akron football
  block was rebuilt with the fetch script's own roster functions from Akron's
  2026 roster archive (117 players, was 120). The remaining difference is
  normal roster movement (for example Central Michigan football 147 to 129,
  Eastern Michigan football 135 to 123, Kent State volleyball 23 to 17).
- `npm run verify:data` passes (124 blocks, 4,553 players, 14 sports).
  `GET /api/schools/toledo/players?sportId=football` returns the regenerated
  roster (139 players) and `GET /api/schools/akron/players?sportId=football`
  returns 117. Player ID warnings exist for two names with HTML-encoded
  apostrophes; that is a known small cleanup, not a bad import.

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
  `SMOKE_WRITE_SECURITY=1`) and the admin list. The last local run passed 32
  checks with 5 documented skips.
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

## Development directive

- Branding, layout and existing screens were not redesigned; hidden features
  stay hidden and existing functionality is preserved.
- Every change that could regress has a check in `npm run test:services`,
  `npm run verify:data`, the smoke test or the CI workflow.
- No scores, stats, links or blog posts were invented. When a source has no
  data, the app says so or marks it stale.
