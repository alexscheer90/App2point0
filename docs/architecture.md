# Architecture and maintenance guide

This page explains how Mobile #MACtion is built, where each part lives, and how
to add a school, sport, news source or feature without redesigning the app.
Version numbers and release status are kept in `package.json`, `CHANGELOG.md`,
`docs/beta-readiness.md` and `docs/release-process.md`.

## System overview

Mobile #MACtion is one repository with three delivery targets:

1. **Web app** — React 18, Vite, Tailwind CSS and shadcn/ui in `client/`.
2. **Phone apps** — Capacitor 9 wraps the built web app in `ios/` and `android/`.
   The iOS bundle ID is `CSC-POD.MAC-APP-Like-ESPN`. The Android application ID
   is `com.mobilemaction.app`.
3. **Backend** — one Node 24 process in `server/` serves the API, WebSocket
   updates, the built web app, and public `/privacy` and `/support` pages.

Production runs this stack as one Render web service
(`https://mobile-maction-api.onrender.com`) with a persistent SQLite disk.
Phone builds compile the API address at build time. The server updates without
a store release.

```text
Phone app / Web browser
        |
        | HTTPS /api, WSS /ws, static app files
        v
Express server (single Node 24 process)
  |-- routes and validation (server/routes.ts, server/routes/*)
  |-- feed services and parsers (server/services/*)
  |-- cache, single-flight and feed health (server/lib/*, feedSnapshotStore)
  |-- SQLite worker thread (server/lib/dbWorker.mjs, sqliteDb.ts)
  |-- WebSocket live-score hub
  |
  +--> Public sources: MAC site, school Sidearm sites, ESPN, NCAA,
       Google News, outlet RSS, YouTube RSS, podcast RSS, fan blog RSS
```

## Runtime model

- **Port and process:** Node 24 is required for built-in `node:sqlite`.
  `npm run build` writes `dist/public` (web app) and `dist/index.js` plus
  `dist/dbWorker.mjs` (server). `npm start` runs the production bundle.
- **One instance only:** SQLite, WebSocket connection limits, HTTP rate limits,
  in-memory game caches and single-flight maps are not shared between
  instances. Running two instances would split state and break limits.
- **Persistent disk:** `DATA_DB_PATH` points at `/var/data/mobile-maction.sqlite`
  on the Render disk. A disk also prevents zero-downtime deploys, so each deploy
  causes a short restart. After a restart the server serves saved snapshots as
  stale and verifies them in the background.
- **Startup:** `server/routes.ts` opens the database and restores saved games
  before routes read the cache. Startup schedulers run:
  - daily SQLite backups (`VACUUM INTO`, seven copies kept);
  - security-flag expiry and table cap every six hours;
  - beta retention cleanup every six hours.
- **Shutdown/failure:** uncaught exceptions are logged and recorded in SQLite,
  then the process exits. Unhandled rejections are logged and recorded.
- **Security middleware:** every `/api` route passes a broad rate limit. CORS
  echoes allowed origins; `CORS_ORIGINS` can limit browser origins, and phone
  origins `capacitor://localhost` and `https://localhost` are always allowed.
  JSON bodies are limited to 100 kB. Sensitive `/api/security` and `/api/beta`
  response bodies are left out of the request log.
- **Server-side caching and protection:** `server/lib/singleFlight.ts` joins
  duplicate provider reads. `server/lib/fetchWithTimeout.ts` bounds upstream
  waits. `server/services/feedSnapshotStore.ts`, `feedHealth.ts` and
  `scoreboardStore.ts` / `gameCacheStore.ts` save last-known-good data. Routes
  set shorter `Retry-After` and structured `stale` / `unavailable` flags where
  providers fail.

## Directory structure

| Path | Purpose |
| --- | --- |
| `client/src/App.tsx` | Wouter routes, app shell, theme, banner, update dialog, error boundary |
| `client/src/pages/` | Screen components (Today, Scores, GameDetails, SchoolProfile, News, Highlights, Podcasts, Standings, Scenarios, Championships, Legacy, Settings, legal, etc.) |
| `client/src/components/` | Shared UI: header, bottom nav, cards, tables, dialogs, banner, error boundary, share button, logo plate |
| `client/src/hooks/` | React Query hooks for scores, calendar, news, standings, players, articles, highlights, podcasts, live data |
| `client/src/lib/` | API base and fetch/retry helper (`http.ts`), query client, storage keys, favorites/following, team themes, contrast helpers, share/deep-link helpers, security/beta clients |
| `client/src/data/` | Static reference data: schools, sports, rankings of local data, rivalries, sounds, eats, podcasts, logos, championship tracker and current champions |
| `client/src/services/` | Client-side RSS/podcast parsing helpers and news feed calls |
| `client/src/context/` | Global audio player provider and split subscription hooks (transport, playback, saved progress) |
| `server/index.ts` | Express setup, CORS, request logging, middleware, schedulers, listen |
| `server/routes.ts` | Public API routes, health/status/update notice, WebSocket hub, route mounts |
| `server/routes/` | Imports, standings sheets, security flags, push alerts, beta monitoring, live stats, audio proxy, public pages |
| `server/services/` | Feed clients and parsers: news, national news, articles, scores, schedules, standings, highlights, podcasts, game media, push alerts, beta monitor, error monitor |
| `server/lib/` | SQLite worker client, timeouts, single-flight, rate limits, URL allowlist, game status mapping, request metrics, news merge |
| `server/config/schoolFeeds.ts` | School-side feed and color configuration (legacy/auxiliary source map) |
| `server/data/macPlayers.ts` | Generated player and team-stat dataset served by the API (about 2.6 MB; not bundled into the client) |
| `shared/` | Types and pure logic used by both client and server |
| `scripts/` | Data generation and validation, sync version, smoke/stress tests, service verification scripts |
| `public/` | Static logos, icons, images, service worker `sw.js`, fallback assets |
| `ios/`, `android/` | Capacitor native shells, signing configuration, icons and splash screens |
| `docs/` | Deployment, release, security, data coverage, monitoring, architecture and audit records |
| `render.yaml` | Render Blueprint: one web service, persistent disk, environment names |
| `codemagic.yaml` | Manual signed iOS TestFlight workflow for the existing App Store Connect app |
| `.github/workflows/` | CI checks, native debug/simulator builds, data refresh, scheduled uptime check |

## Data flows

### Scores and schedules

- `server/routes/importer.ts` reads the MAC calendar RSS and serves
  `/api/import/mac-calendar`. The MAC calendar only lists current/upcoming
  games; the server merges it with school-site schedules from
  `server/services/schoolScheduleService.ts` and provider scores.
- `server/services/espnScoreboardService.ts` reads ESPN scoreboards for sports
  ESPN publishes. `server/services/ncaaScoreboardService.ts` and `ncaaService.ts`
  cover other sports and box scores. `liveScoreService.ts` and
  `scoreboardService.ts` refresh live games, match provider copies and push
  updates over `/ws`.
- `shared/gameMatching.ts` normalizes team names and start times, merges
  provider copies, removes duplicates, and records score conflicts. It is
  shared by client and server so a calendar game and its ESPN/NCAA copy are
  treated as one event.
- `server/services/gameScheduleService.ts` keeps the combined game cache and
  restores it from SQLite. School pages also read `/api/schools/:id/site-schedule`
  (season schedule from the school site) and merge it on the client.

### News and national media

- `server/services/newsService.ts` reads each school's Sidearm news feed, with
  fallback feeds and snapshots, plus the official Mid-American Conference
  homepage story component and By The Belt's Ghost RSS feed. Western Michigan's
  RSS paths include `all`, hockey and soccer. Sidearm promos that redirect to
  non-news pages are skipped, and same-site `/news/` redirects are kept. Bylines
  are stored on each item. Partial or empty refreshes merge with the last good
  list via `server/lib/newsMerge.ts`; cached stories are kept when a provider
  fails. News is sorted by publication date and shared story keys live in
  `shared/newsIdentity.ts`.
- `server/services/nationalNewsService.ts` reads fixed outlet RSS feeds and
  fixed Google News searches defined in `shared/nationalNews.ts`. Every story
  passes `matchMacStory()` for conference words, school names and active
  affiliate rules. Unavailable providers are merged with the last good list;
  one provider failure does not disable the feed. Expired and saved snapshots
  are served at once while refreshing in the background.
- `server/services/articleService.ts` reads allowed MAC school, conference and
  By The Belt story pages for the in-app reader. It keeps byline, publisher,
  lead image and publication date from meta tags, schema.org JSON-LD, story
  date elements and the `/news/YYYY/M/D/` URL; scoreboard times are ignored.
  `server/lib/urlAllowlist.ts` limits which URLs can be fetched. The reader
  shows the lead image and a share button, and falls back with a link to the
  source when no preview is available.
- Fan blogs come from `shared/fanBlogs.ts` through `fanBlogService.ts`. Saved
  posts are shown first on a cold start and refreshed in the background; old
  shared links open from the archive.
- `server/services/backgroundRefresh.ts` includes `news` (schools, conference,
  By The Belt), `national-news` and `fan-blogs` tasks with forced refreshes.

### Highlights, podcasts and audio

- `server/services/highlightsService.ts` reads the MAC YouTube channel feed
  and returns video IDs and metadata. `client/src/pages/HighlightPlayerPage.tsx`
  opens the native YouTube player on phones or the official embed on the web.
  It pauses global audio first, watches the embed state for later starts, keeps
  an official YouTube watch link and keeps the return link to the highlights
  feed. `client/src/App.tsx` restores the feed scroll position. See
  `docs/multimedia-playback-audit.md`.
- `server/services/podcastFeedService.ts` proxies only feed IDs in
  `shared/podcasts.ts`. The client parses RSS, durations and artwork fallbacks
  in `client/src/services/podcastFeedParser.ts` and filters episodes by show
  title.
- `client/src/context/AudioPlayerContext.tsx` wraps the app above the router
  and exposes `useAudioTransport`, `useAudioPlayback` and
  `useAudioSavedProgress`. `client/src/lib/audioController.ts` is the single
  playback authority for live radio, podcasts and authorized school songs.
  Starting a new source stops the old engine session. Status only becomes
  `playing` after the engine confirms real playback. `client/src/lib/webAudioEngine.ts`
  lazily creates one `HTMLAudioElement`; `client/src/lib/nativeAudioEngine.ts`
  lazily loads `@smartcompanion/native-audio-player` for background audio and
  lock-screen controls. Podcast progress is saved per episode in
  `maction.audio-progress.v1`; no account is used. Radio stream URLs come from
  game media resolution (`server/services/gameMediaService.ts`); the audio
  proxy route is `/api/audio/proxy`. Provider audit, native caveats and
  verification limits are recorded in `docs/multimedia-playback-audit.md`.

### Standings, #MSCnarios and championships

- `server/routes/googleSheets.ts` and `server/services/googleSheetsService.ts`
  read the MAC standings sheet, cache it, and expose `/api/sheets/standings`
  with stale and update metadata. `client/src/lib/standings.ts` builds school
  standings views.
- `server/services/scenarioService.ts` builds scenario data for
  `/api/scenarios/:sportId`. Rules and the projection engine are shared pure
  TypeScript in `shared/scenarioRules.ts`, `shared/scenarioEngine.ts` and
  `shared/scenarioApi.ts`. Rules are tied to a season and have an effective
  window, official source links and unresolved notes.
- `client/src/data/championshipTracker.ts` holds season championship entries
  and the list of required titles per phase. `currentChampions.ts` holds the
  current champion per sport for Today and Standings. Both are static data
  checked by tests. Keep them consistent when a title is decided.

### Statistics data pipeline

`npm run fetch:stats` runs `scripts/fetch-mac-stats.mjs` with helper parsers in
`scripts/lib/`. It reads school Sidearm roster and cumulative stat pages, NCAA
leaderboards, plus wrestling and tennis importers. It writes:

- `client/src/data/macTeamStats.ts` — team stat blocks;
- `server/data/macPlayers.ts` — the player/roster/stat dataset;
- `docs/stats-coverage.md` — coverage report.

`npm run verify:data` validates generated data before and after writes,
including overwrite guards, roster checks, stat coverage and duplicate-stat
warnings. `server/routes.ts` serves players by school and sport from
`macPlayers.ts` via `/api/schools/:schoolId/players`. The weekly refresh
workflow commits only those generated files when validation passes.

### Update notice

`GET /api/app-version` uses `shared/appUpdate.ts` with the server's
`package.json` version. Beta is the default. It separates `serverVersion` from
the tester version, returns null public store links and no mandatory update
during beta, and only uses public store rules when `APP_PUBLIC_STORE=true`.
See `docs/app-updates.md`.

## Shared modules

| Module | Used for |
| --- | --- |
| `shared/schema.ts` | Shared schemas and TypeScript types for schools, games, news, players, stats and other API objects |
| `shared/appConfig.ts` | Production API base URL constant |
| `shared/appUpdate.ts` | Version parsing and comparison, beta and public update notice rules |
| `shared/conferenceMembership.ts` | Full members, affiliate memberships by sport and date, membership checks |
| `shared/gameMatching.ts` | Team name normalization, sport aliases, game merging, duplicate removal and score conflict records |
| `shared/nationalNews.ts` | National outlet list, fixed searches, keyword filter, school and affiliate rules, sport classification |
| `shared/podcasts.ts` | Allowlist of podcast feed IDs and URLs |
| `shared/media.ts` | Game audio and watch link types |
| `shared/fanBlogs.ts` | Fan blog source allowlist and metadata |
| `shared/scenarioRules.ts`, `scenarioEngine.ts`, `scenarioApi.ts` | Official scenario rules, projection engine and API response types |
| `shared/statPresentation.ts` | Stat category labels, season labels and update time formatting |
| `shared/legal.ts` | Privacy, terms and support text shown in app and public pages |
| `shared/beta.ts`, `shared/betaSummary.ts` | Beta event names, retention and summary helpers |
| `shared/security.ts` | Security flag payload validation |

## API and server route map

| Area | Main routes |
| --- | --- |
| Health/status | `GET /api/health`, `GET /api/status`, `GET /api/app-version` |
| Scores and games | `GET /api/espn/scores`, `GET /api/live/score/:gameId`, `GET /api/games/:gameId`, `GET /api/games/:gameId/media`, `GET /api/espn/game-stats`, `GET /api/ncaa/game/:gameId/boxscore` |
| Calendar and school schedules | `GET /api/import/mac-calendar`, `GET /api/schools/:schoolId/site-schedule` |
| Standings and scenarios | `GET /api/sheets/standings`, `GET /api/sheets/standings/:sportId`, `GET /api/scenarios/:sportId` |
| Players and stats | `GET /api/schools/:schoolId/players` |
| News and articles | `GET /api/news`, `GET /api/news/article?url=...`, `GET /api/fan-blogs`, `GET /api/fan-blogs/:sourceId/:slug` |
| Highlights and podcasts | `GET /api/highlights`, `GET /api/podcasts/:podcastId/feed` |
| Push and alerts | `/api/push/config`, `/api/push/subscribe`, `/api/push/unsubscribe`, `/api/push/test` |
| Security and beta | `/api/security/flags`, `/api/beta/events`, `/api/beta/crash`, `/api/beta/feedback`, admin `/api/beta/metrics`, `/api/beta/summary`, `/api/beta/crashes`, `/api/beta/feedback` |
| Admin imports | `/api/import`, `/api/import/standings/:sportId` (require `IMPORT_API_KEY` with `x-import-key` or Bearer token in production) |
| Live WebSocket | `/ws` (subscribe/unsubscribe to game IDs, rate limited, payload capped) |
| Public pages | `/privacy`, `/support`, static web app and SPA fallback |

## How to add a school

School identity appears in several places. Keep them consistent and add tests.

1. `shared/conferenceMembership.ts` — add a full member to
   `MAC_FULL_MEMBER_IDS`, or add affiliate entries with `sportId` and optional
   `from` / `until` dates.
2. `client/src/data/macSchools.ts` — add the school record: id, names, mascot,
   city, state, colors, logo path and conference info. Add the logo under
   `public/` or `client/src/assets/`.
3. `client/src/data/teamLogos.ts`, `client/src/data/espnTeamLogos.ts` and
   `client/src/utils/teamLogo.ts` — add logo aliases and ESPN/NCAA logo entries.
   `SchoolProfile.tsx` also has a logo switch to update.
4. `server/config/schoolFeeds.ts` — add school feed base, colors and ESPN team
   ID if the school uses those services.
5. `server/services/schoolScheduleService.ts` — add the school site base URL and
   self-name hints for schedule parsing.
6. `server/services/newsService.ts` — add the school's Sidearm news source and
   fallback if available.
7. `shared/nationalNews.ts` — add school names, aliases, mascots, short place
   rules and query terms so national stories match the new school correctly.
8. `client/src/lib/ticketLinks.ts`, local eats, sounds and social data — add
   entries only when verified.
9. Run `npm run check`, `npm run test:services`, `npm run verify:data` and
   update `CHANGELOG.md`. Add a `verify-release-readiness.ts` assertion if the
   new school adds a fixed config rule.

Do not add placeholder stats. If a source is missing, let the feed show
unavailable or empty and state the reason.

## How to add a sport

1. `client/src/data/macSports.ts` — add the sport record (id, name, gender,
   display name, official URL). Add its icon in `client/src/data/sportIcons.ts`
   and its stat labels and field order in `shared/statPresentation.ts` and
   `client/src/pages/GameDetails.tsx`.
2. `shared/gameMatching.ts` — add sport aliases in `SPORT_ALIASES` so provider
   and calendar spellings merge into one game.
3. Server score support:
   - ESPN-published sports: add the path in `ESPN_SPORT_PATHS` in
     `server/services/espnScoreboardService.ts`;
   - NCAA-only sports: add mapping in `server/services/ncaaScoreboardService.ts`
     and team resolution in `ncaaService.ts`;
   - game stats: update `server/services/espnGameStatsService.ts` and
     `client/src/pages/GameDetails.tsx` stat field order if needed.
4. Data pipeline: add sport mappings and stat category rules in
   `scripts/fetch-mac-stats.mjs` and `shared/statPresentation.ts`. Add a
   special parser only if the source format is not Sidearm tables or NCAA
   leaderboards. Run `npm run fetch:stats`, review `docs/stats-coverage.md`, and
   run `npm run verify:data`.
5. Standings: confirm the MAC standings sheet has the sport and mapping in
   `client/src/lib/standings.ts`.
6. Schedule pages and hooks: confirm sport aliases in
   `client/src/hooks/useScores.ts` (`SPORT_MATCH_BASES`),
   `client/src/lib/sportMatch.ts`, and sport labels in SchoolProfile/GameDetails.
7. If the sport has a championship: add entries and requirement rows in
   `client/src/data/championshipTracker.ts`, update `currentChampions.ts` only
   when the title is actually decided, and update any championship history
   file. If the sport uses #MSCnarios, add rules in `shared/scenarioRules.ts`
   and tests in `scripts/verify-scenarios.ts`.
8. Add regression checks for new aliases, stat categories or rules.

## How to add a news source

- **School news:** add or change the source in `server/services/newsService.ts`
  (Sidearm API / RSS URL). Add a fallback feed only when verified. Add
  fixtures or coverage in `scripts/verify-national-news.ts` or
  `verify-services.ts` as appropriate. Verify the saved snapshot behavior when
  the source returns an empty body or HTTP error.
- **National outlet:** update `shared/nationalNews.ts` — outlet metadata, fixed
  RSS feed or Google News query, allowlist rules, and keyword filters. Update
  `docs/national-news.md` and add kept/irrelevant examples to
  `scripts/verify-national-news.ts`. Use `matchMacStory()` rules; never add a
  bare "MAC" match or a lone ambiguous place name.
- **In-app full article reader:** only add a host to
  `server/lib/urlAllowlist.ts` and `server/services/articleService.ts` after
  confirming permission to read and show the text. Keep a link to the original
  source and a clear fallback when retrieval fails.
- **Fan blog:** add the source to `shared/fanBlogs.ts` with a public RSS feed
  and keep the preview/source-link rules in `docs/fan-blogs.md`.
- **Podcast feed:** add the ID and URL to `shared/podcasts.ts`. The server
  rejects any feed not in this list. Add the show to
  `client/src/data/macPodcasts.ts` (or the show registry) with a title filter
  that matches only its own episodes. Add tests in
  `scripts/verify-release-readiness.ts` or `verify-services.ts`.

## How to add a feature

Keep the existing design language and avoid new dependencies unless needed.

1. Define shared request/response types in `shared/` when both client and
   server need them.
2. Add a server service with a bounded upstream timeout, validation and cache
   or snapshot policy. If it reads an external URL, use an allowlist and a
   fetch timeout. Record feed health with `recordFeedResult` so `/api/status`
   and uptime checks see failures.
3. Add a route in `server/routes.ts` or a file in `server/routes/` with a
   tighter rate limit if it is expensive. Do not return 200 with empty data
   when the feed failed; use `stale` / `unavailable` flags or a structured
   error. Admin or write routes must use `requireImportAdmin` or the existing
   key middleware.
4. Add a client hook using `fetchWithRetry` (retries safe requests, times out,
   and reports server status) and React Query with a stable query key. Show
   cached data while fresh data loads where practical. Show distinct states for
   loading, unavailable, empty, and connection error. Provide **Try again**.
5. Add a page component and a route in `client/src/App.tsx`. Keep pages lazy
   loaded. Load tab-specific data only when the tab opens. Use `useGoBack` for
   back actions and `siteUrl` / `newsShareTarget` for share links.
6. Add a smoke/verify check. Wire the script into `npm run test:services`.
   Update `CHANGELOG.md` and the relevant docs.
7. Run the release checks and verify mobile layouts at 320 px and 390 px.

## Architectural constraints and known limits

- **Single process, single instance:** SQLite, WebSocket limits, rate limits
  and in-memory caches are per process. A multi-instance deployment needs a
  shared database (for example Postgres), shared cache/rate limit store,
  WebSocket fan-out and a move of snapshots/rate state out of memory. Document
  and test that change before scaling out.
- **Persistent disk restart:** Render persistent disks prevent zero-downtime
  deploys. Each deploy restarts the service and briefly shows saved snapshots
  until fresh reads finish.
- **External source coupling:** the app depends on Sidearm HTML/API pages, the
  MAC calendar RSS, ESPN endpoints, the NCAA API mirror and public GraphQL,
  Google News RSS, outlet RSS, YouTube RSS and podcast feeds. A provider change
  can break one section; it must not take down other sections.
- **Static data in the bundle:** schools, sports, logos, rivalries, sounds,
  local eats, championship tracker, current champions and scenario rules ship
  with the app. Content changes need a web/main deploy and a new phone build
  only when the app code or bundled data changes. Generated player data is
  served by the server and can change without a store build.
- **Phone builds are offline shells:** the service worker `public/sw.js`
  handles push notifications; it does not cache the full app shell or all lazy
  chunks. Screens already loaded may show cached query data offline. A screen
  never opened before losing connectivity shows the error boundary with
  **Reload** and **Back to Today**.
- **No user accounts:** favorite schools, followed sports, notification
  settings and local caches live in device storage. There is no server account
  or preference sync. Keep existing storage key names for upgrades.
- **No full native crash SDK:** beta error reports capture WebView JavaScript
  errors only, and only when opt-in beta diagnostics are on. Native iOS/Android
  process crashes need store diagnostics or a separate reviewed SDK.
- **No physical device automation in this repository:** GitHub Actions
  compiles a debug Android APK and an unsigned iOS Simulator app. Codemagic
  produces the signed TestFlight build. Physical device checks for push,
  background audio, YouTube playback, lock-screen controls and upgrade
  retention need real hardware and signing accounts.
- **Large components and route file:** `client/src/pages/TodayPage.tsx`,
  `SchoolProfile.tsx`, `GameDetails.tsx`, `ScenariosPage.tsx` and
  `server/routes.ts` contain many responsibilities. Refactor incrementally with
  tests; do not rewrite the app shell or visual identity.
- **Trademark and content rights:** school and conference logos, editorial
  content, video, audio streams and historical material belong to their
  owners. Nominative use is not a legal clearance. Review rights before
  commercial transfer or wider distribution. See `docs/content-ownership.md`
  and `docs/store-compliance.md`.
