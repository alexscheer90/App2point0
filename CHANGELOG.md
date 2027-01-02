# Changelog

All notable changes to Mobile MACtion are recorded here. Versions follow
Semantic Versioning (`MAJOR.MINOR.PATCH`). Store build numbers (Android
`versionCode`, iOS `CURRENT_PROJECT_VERSION`) increase by one for each upload,
even when the marketing version stays the same.

## [2.2.0] - 2027-01-02 (Native article reader and rivalry record refinements)

### Changes

- **Restored native article reader:** Every article tap opens the themed Mobile
  #MACtion reader immediately with no confirmation dialog, second tap,
  automatic publisher page, website navigation, ads, pop-ups or embedded
  browser. The reader shows the headline, publication date, author and
  publisher attribution, permitted featured image, sanitized article blocks
  (paragraphs, subheadings, lists, quotes, images with captions), Share and an
  explicit **Read original story on …** button.
- **Per-source permissions:** Added `shared/newsSources.ts` with
  `authorized-full`, `feed-excerpt`, `summary-only` and `awaiting-permission`
  policies. Authorized-full sources are the 12 school sites, the Mid-American
  Conference and By The Belt. Yahoo Sports and Athlon Sports carry full
  `content:encoded` in RSS but stay `awaiting-permission` (description excerpt
  only); CBS Sports and fan blogs use `feed-excerpt`; FootballScoop,
  ESPN, AP News, 247Sports, On3 and Google News use `summary-only`. Unknown
  hosts are never fetched. `NEWS_READER_MODE=summary` is now only an emergency
  cap for full-text sources; there is no global full-text mode.
- **RSS ingestion and sanitization:** Added `server/lib/feedXml.ts` for RSS
  `<item>` and Atom `<entry>` fields (`content:encoded`, `description`, Atom
  `content`/`summary`, authors, dates, categories, media and inline images)
  and `server/lib/articleBlocks.ts` for sanitized HTML-to-blocks conversion.
  Card summaries stay capped at 200 characters and separate from article
  bodies. Article blocks and metadata are stored separately under
  `news-content:*` snapshots (not `news:*` card snapshots). By The Belt uses
  full RSS without a page request; 11 schools use the Sidearm story detail
  API, Western Michigan and the conference use authorized page extraction.
- **All entry points:** Native routing applies to Today, the News feed
  (Conference News, National Media, By The Belt and school filters), School
  Profiles, Fan Blogs post cards (native `/blogs/:source/:slug` reader; no
  automatic browser), championship and standings source links, news
  notification clicks, shared article links and app-link alert taps. Publisher
  browser opens only from explicit original-source actions; failures show the
  shared Retry / optional **Open in External Browser** dialog. The app WebView
  is never navigated to third-party content.
- **Cache and feed position:** The reader uses a versioned local cache key
  (`article:v2:<url>`) so permitted content loads immediately, and full
  authorized stories are cached server-side. Feed return links use a safe
  `returnTo` plus the existing scroll map so the previous feed and position are
  restored. Old global client reader-mode preload was removed; the
  `/api/news/reader-mode` endpoint remains for compatibility and diagnostics.
- **Source report:** Added `docs/news-source-content-report.md` and
  `docs/native-article-reader.md` with the source-by-source RSS audit,
  permissions, complete-story sources and device checklist.
- **Rivalry records:** Cards, series summaries, head-to-head ring center and
  legend, and three-way win lists now show the leading school's win total
  first. Favoriting a school reorders card sides without changing win totals
  or reversing the summary record.
- **Rivalry archive accuracy:** Corrected Wagon Wheel from the 27-game 15–12
  listing to the verified 69-game all-time archive total, Akron 37–30–2, with
  a transparent record note. Battle of the Bricks now counts only the 98
  played meetings (55–41–2) while retaining its unplayed 2020 archive row as
  "No result." Every published series total agrees with its verified archive;
  the three conflicting series still publish no single win total and keep
  their record notes and sources.
- **Tests:** Rewrote `scripts/verify-article-routing.ts` for native routing,
  source policies, return targets, explicit-only browser actions, failure
  state and all entry points. Rewrote `scripts/verify-publisher-preview.ts` for
  HTML sanitization, RSS/Atom field parsing, 200-character card caps,
  per-source content shaping, Sidearm API full stories, cache reuse,
  non-authorized no-fetch behavior and the legacy summary cap. Updated
  `verify-news-experience.ts`, `verify-national-news.ts`,
  `verify-publisher-browser.ts` and `verify-rivalries.ts`.
- **Docs:** Updated `docs/in-app-publisher-browser.md`,
  `docs/privacy-data-inventory.md`, `docs/third-party-privacy-inventory.md`,
  `shared/legal.ts`, `docs/ip-content-rights-register.md`,
  `docs/rivalries-expansion-2027-01-02.md`, and added the native reader guide
  and source content report.

### Verification

- Automated checks: `npm run check`, `npm run build`, `npm run test:services`,
  `npm run verify:data`, `npm run verify:deps`, `npm run cap:sync` and
  `SMOKE_READ_ONLY=1 npm run smoke` all PASS (smoke: 50 passed, 0 failed,
  9 read-only skips). Focused results: `verify-article-routing.ts` 255
  assertions, `verify-publisher-browser.ts` 252 assertions,
  `verify-publisher-preview.ts` 80 assertions, `verify-rivalries.ts` 1451
  assertions (28 rivalries, 13 external opponents), `verify-native-readiness.ts`
  169 assertions, `verify-ux-refinement.ts` 332 assertions;
  `verify-news-experience.ts`, `verify-national-news.ts`, `verify-fan-blogs.ts`,
  `verify-release-readiness.ts`, `verify-privacy.ts`,
  `verify-privacy-client.ts`, `verify-cache.ts` and `verify-reliability.ts`
  PASS.
- Live provider API audit (Jan 2, 2027): all 12 school feeds returned cards with
  summaries capped at 200 characters and `fullText: true` from the Sidearm
  story detail API (Western Michigan uses authorized page extraction); the
  Mid-American Conference returned 13 cards and full page-extracted text; By
  The Belt returned 15 cards and 37 RSS blocks (image, paragraph, heading,
  list) with no page request; National Media returned 22 cards with summaries
  capped at 52 characters. Summary-only national stories (247Sports via Google
  News and FootballScoop) returned `fullText: false`, `partialReason: "summary"`
  and no publisher fetch; Yahoo/Athlon via Google News stayed summary-only with
  outlet attribution.
- Live web preview: tapping BGSU and Miami stories on `/news` opened the native
  reader (`/news/article?url=...&returnTo=%2Fnews`) with headline, byline or
  publisher and date, permitted image, paragraphs and **Read original story on
  …**; no popup and no external document request occurred. With
  `/api/news/article` delayed 2.5 s, reopening the cached Miami story rendered
  all 7 paragraphs in 444 ms with no skeleton. The return link restored the
  feed to `scrollTop 650`. Clicking **Read original story on Miami University
  RedHawks** opened a publisher tab only on that explicit click. A Fan Blogs
  card opened the native `/blogs/bg-football-talk/...` post with no popup; a
  Today story opened the native reader with `returnTo=%2Ftoday`; a 247Sports
  summary-only story rendered its summary, notice and original-source button.
- Native workflow readiness: Codemagic `ios-testflight` and `android-play-beta`
  definitions and the GitHub native-build workflow are validated by
  `verify-native-readiness.ts` and `verify-release-readiness.ts`.
- Physical-device testing (iOS/Android native reader taps, in-app browser open,
  return scroll position, push notification taps) and signed TestFlight/Play
  builds are **NOT VERIFIED** in this Linux workspace; a new Codemagic build is
  required. See `docs/news-source-content-report.md` for the source-by-source
  report.

## [2.1.1] - 2026-12-31 (iOS Live Activities and Dynamic Island fix; internal TestFlight candidate)

### Fixes

- **Follow Live plugin registration:** `AppBridgeViewController` in
  `ios/App/App/CapacitorView.swift` now registers `LiveActivityPlugin()` in
  `capacitorDidLoad()` and keeps `SecurityChecksPlugin()`. The missing
  registration made `LiveActivity.isSupported()` reject and showed "Live
  tracking is not available in this app build yet."
- **Team logos in the Lock Screen and Dynamic Island:** the Live Activity
  widget extension now uses bundled local logo assets instead of remote
  `AsyncImage`. Live Activity widgets cannot load remote images, so logos
  previously fell back to monograms. All 168 teams in the local logo library
  have 32 pt (Lock Screen) and 22 pt (Dynamic Island) 1x/2x/3x imagesets in
  `ios/App/LiveActivityWidget/Assets.xcassets`; the shared content state adds
  `awayLogoKey` and `homeLogoKey`, and the server keeps those keys across score
  refreshes. Unknown teams still show a monogram. Names, scores, period,
  overtime and game clock remain in both presentations.
- **Live Activity push token sync:** the iOS plugin sends the current
  ActivityKit push token when it starts or reattaches to an activity, then
  each token rotation. `getActive()` includes the current token. The client
  keeps tokens that arrive before the local record is adopted and posts stored
  tokens during launch reconciliation to
  `POST /api/live-activities/:activityId/token`.
- **Automatic end and clear errors:** a finished local state ends the native
  activity; the server continues to end activities at final, cancellation,
  postponement or inactivity. Missing-plugin errors now tell the reader to
  install the latest update; turned-off Live Activities and server push
  configuration get separate clear messages.
- **Version:** `2.1.1`; Android `versionName 2.1.1` and `versionCode 4`; iOS
  `MARKETING_VERSION 2.1.1`; Live Activity widget `Info.plist` `2.1.1`.

### Post-review corrections (same 2.1.1 build, before Codemagic upload)

- **CORS allowlist:** `server/lib/cors.ts` now includes
  `X-Live-Activity-Secret` in `Access-Control-Allow-Headers`, so Live Activity
  token, status and stop requests work from `capacitor://localhost` and
  `https://localhost`. The origin allowlist is unchanged: configured
  `CORS_ORIGINS` plus the two Capacitor origins, with unlisted origins getting
  403 on preflight and no `Access-Control-Allow-Origin` header.
- **Regression tests:** `verify-live-activities.ts` starts the real Express
  Live Activity routes with the CORS guard and checks OPTIONS preflight,
  authenticated token registration, status and stop from both Capacitor
  origins, missing/wrong credential rejection and blocked unlisted origins.
  `smoke-api.mjs` also checks the preflight on the running production server.
- **Game-specific Live Activity deep links:** the iOS widget sets `widgetURL`
  on the Lock Screen scoreboard and on the Dynamic Island to
  `mobilemaction://games/<gameId>`. `Info.plist` registers the scheme;
  `App.swift` passes incoming URLs to `LiveActivityPlugin`, which validates the
  path, emits `liveActivityLink` while running or stores it for
  `consumePendingLink` on cold launch. JavaScript opens `/games/<gameId>` in
  Game Details. Paths outside the app route allowlist are rejected.
- **Secure randomness:** Live Activity ids and credentials use Web Crypto
  (`crypto.randomUUID` and 32 bytes from `crypto.getRandomValues`). The
  `Math.random` fallback is removed; if no secure source exists, Follow Live
  stops with a clear message instead of creating a weak credential.
- **Render persistence instructions:** `docs/operational-runbook.md` section 4
  now gives exact Render dashboard steps (disk, mount path, environment,
  `PUSH_STORE_PATH` pitfall) and copy/paste verification commands to confirm
  the VAPID fingerprint, subscription counts and active Live Activity counts
  survive two deployments.
- **Preserved:** version `2.1.1`, bundle/application IDs, approved theme,
  existing notification behavior and TestFlight groups are unchanged.

### Release verification

- Local checks passed on code commit
  `b6e04b3c7abd60320785c2c81ad8d117abd66611`: `check:version`, `verify:deps`
  (0 critical, 5 accepted high `domutils`/`cheerio`, 0 moderate/low),
  `verify:data`, `check`, `test:services` (including new plugin, logo asset,
  token sync and release guards) and `build`. Local production-server API
  smoke passed 67 checks with 0 failed and 0 skipped.
- GitHub Actions CI run 52887476553 and Native app builds run 52887476499
  passed on `b6e04b3`. The downloaded unsigned iOS Simulator artifact contains
  `App.app` (`CSC-POD.MAC-APP-Like-ESPN`, `2.1.1`, build `1`,
  `NSSupportsLiveActivities = true`) and
  `PlugIns/LiveActivityWidgetExtension.appex`
  (`CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget`, `2.1.1`, build `1`,
  `com.apple.widgetkit-extension`) with a 3,546,968-byte `Assets.car` holding
  the team logo assets. The Android debug APK built (23,855,094 bytes).
- Codemagic `ios-testflight` remains on `main`. Before upload it now also
  verifies the widget extension point, `NSSupportsLiveActivities` and the
  widget logo `Assets.car`. It still uses no `beta_groups`, does not set
  `testFlightInternalTestingOnly`, does not expire existing builds, does not
  submit to the public App Store and leaves the external `MAC Chat` group and
  invitation link untouched.
- Production serves `2.1.1` with `storage.durable: true`; `/api/push/config`
  reports `web: true`, `ios: true`, `android: false`. Production read-only
  smoke passed 47 checks with 0 failed and 7 admin/write checks skipped.
- **NOT VERIFIED:** signed Codemagic IPA/TestFlight upload, real APNs Live
  Activity delivery and physical-device Lock Screen/Dynamic Island testing. The
  owner reports standard push notifications work on a physical iPhone and
  Apple Watch; that does not verify Live Activities.
- **FAIL / owner action:** the Web Push public key changed again after the
  Render deploy (`BHTk…` to `BJG3…`), so production SQLite is still recreated
  on deploy. Confirm the Render persistent disk and `DATA_DB_PATH` before
  testing; Live Activity rows and tokens would be lost on each deploy until
  then. See `docs/v2.1.1-verification-report.md`.

## [2.1.0] - 2026-12-30 (personalized notifications and Live Activities; internal TestFlight candidate)

### Headline features

- **Personalized push notifications:** shared preference model with 11 opt-in
  categories (team/school news, conference news, national media, game
  reminders, game start, live score changes, period/quarter/half/set updates,
  final scores, schedule changes/cancellations, championship updates and
  podcast/media releases), filters for schools, sports, followed/favorite
  teams, conference-wide coverage and specific games, master switch, quiet
  hours, low/balanced/high frequency limits, a Settings preferences card and a
  once-a-minute notification engine. Existing beta testers keep their
  game-start behavior; all new categories start off. News, national and media
  polls baseline on the first successful read so pre-deploy stories are never
  replayed. Stable event keys, persisted delivery records and an in-flight
  guard prevent duplicate sends; stale events are dropped by category max age
  and deployment time.
- **Native Live Activities and lock-screen scores:** **Follow Live** on Scores
  and Game Details starts an iOS Lock Screen / Dynamic Island Live Activity
  (ActivityKit, WidgetKit, SwiftUI) or an Android ongoing live score
  notification promoted to a Live Update where supported. Covers the nine MAC
  sports with reliable score feeds, shows school names/logos, verified scores,
  status, sport-aware period/half/inning/set, clock, overtime and final, marks
  stale data and never invents a score. The server watcher sends APNs/FCM
  updates, ends activities at final/cancellation or after 12 hours of no
  changes and keeps Live Activity tokens separate from alert tokens. Website
  Follow Live falls back to specific-game notification scope. Android ongoing
  notifications show all scoring fields as text but do not show team logo
  images (known limitation); iOS shows both logos when available.
- **Push pipeline and security:** separate notification and Live Activity
  token tables, device registration, token rotation listeners, unsubscribe,
  platform availability in `/api/push/config`, APNs Live Activity topic
  `CSC-POD.MAC-APP-Like-ESPN.push-type.liveactivity`, and rate-limited
  `/api/live-activities` routes.
- **Version and release safeguards:** version `2.1.0`; Android `versionCode 3`;
  widget bundle `CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget`; widget version
  kept in sync from `package.json`. Codemagic uploads to TestFlight with no
  `beta_groups`, initially for internal testing only, without setting
  `testFlightInternalTestingOnly`; the build stays eligible for external
  **MAC Chat** after internal testing and owner authorization, and the
  existing group and invitation link stay untouched.
- **Documentation and checks:** added `scripts/verify-notifications.ts`,
  `scripts/verify-notification-migration.ts` and
  `scripts/verify-live-activities.ts` to `npm run test:services`,
  `docs/push-notifications-live-activities-setup.md` for Apple/Firebase/Render/
  Codemagic setup and `docs/v2.1.0-verification-report.md` with PASS / FAIL /
  NOT VERIFIED results.

### Release finalization (December 30, 2026)

- **Android compile fix:** removed the unsupported
  `Notification.Builder.setSilent(true)` call from the Live Activity ongoing
  notification service. The notification channel is already low importance
  with no sound and uses `setOnlyAlertOnce(true)`. GitHub Native app builds
  now pass Android and iOS on release code commit `455fc9c` (run 52846239750),
  including an uploaded debug APK.
- **iOS signing safeguards:** added
  `ios/App/App/App.entitlements.release` with `aps-environment = production`
  for Release builds; Debug keeps `App.entitlements` (`development`). Codemagic
  now verifies the signed IPA embeds
  `PlugIns/LiveActivityWidgetExtension.appex`, both bundle IDs and application
  identifiers, matching 2.1.0 version and build numbers, the embedded web
  build marker, `aps-environment = production`, and valid app and widget
  signatures before upload. The workflow has no `beta_groups` and does not set
  `testFlightInternalTestingOnly`, so the build is internal-first but can be
  added to external **MAC Chat** later.
- **Disabled state until server push is ready:** phone builds check
  `/api/push/config`; while `ios` or `android` is false, notifications explain
  that the server push service is not configured and native **Follow Live**
  does not start a card that cannot update. The website Follow Live fallback
  is unchanged.
- **Release checks added:** `scripts/verify-notification-migration.ts`
  exercises the real client localStorage migration for 2.0.x installs, fresh
  installs and existing 2.1.0 preferences. `scripts/smoke-api.mjs` now checks
  `/api/push/config`, invalid push subscribe/unsubscribe/test requests, invalid
  Live Activity start/id requests and both 2.0.2 and 2.1.0 beta app-version
  queries.
- **Verification and blockers:** release code commit `455fc9c` passed GitHub
  Actions CI (run 52846239718: dependency check, data validation, typecheck,
  service checks, production build and API smoke) and Native app builds (run
  52846239750: Android debug APK and unsigned iOS Simulator app; the
  downloaded iOS artifact contains the embedded widget with matching bundle
  ID, version `2.1.0` and build `1`). Local checks passed, local API smoke
  passed 66 checks, production read-only smoke passed 46 checks with 7 skipped,
  and production serves `2.1.0` with `storage.durable: true`. The signed
  Codemagic IPA, APNs/FCM credentials and delivery, and physical-device
  push/Live Activity checks are **NOT VERIFIED**. Production
  `/api/push/config` currently reports `ios: false` and `android: false`, and
  its Web Push public key changed after the Render redeploy; the owner must
  verify the Render persistent disk and `DATA_DB_PATH` before push testing (see
  `docs/v2.1.0-verification-report.md`).

Automated checks, GitHub CI, Android compilation and unsigned iOS Simulator
compilation (including the embedded widget) pass on release code commit
`455fc9c`. Signed iOS distribution through Codemagic, real APNs/FCM delivery,
production storage persistence across Render deploys and physical-device Live
Activities remain **NOT VERIFIED / owner actions**; see
`docs/v2.1.0-verification-report.md`.

## [2.0.2] - 2026-12-30 (reliability, accuracy and readiness pass)

### Final release stabilization at commit c10b4e2 (December 30, 2026)

- **Dependency security update:** updated dependencies within compatible major
  chains and removed unused packages (including `drizzle-kit`,
  `drizzle.config.ts` and `db:push`). `npm audit` now reports 0 critical, 5
  high, 0 moderate and 0 low findings; the five high entries are one accepted
  `domutils`/`cheerio` chain documented in `docs/security-audit.md` because
  the patched `domutils@4.1.2` breaks parsing. Added `npm run verify:deps`,
  which fails on any critical finding or an unlisted high finding and runs in
  GitHub Actions CI and Codemagic.
- **Cache isolation and offline news:** persistent cache reads and writes are
  key-scoped, invalid or unavailable responses are rejected, and the
  all-school news feed stores the newest 120 stories (about 67 KB) for offline
  use. Added regression checks in `scripts/verify-cache.ts`.
- **Schedule reconciliation:** school-site and MAC calendar schedules use
  canonical team and event IDs, strict date parsing, home/away score sides and
  conflict flags for differing final scores. Ambiguous names such as a bare
  "Miami" stay unmatched instead of being guessed; doubleheaders and
  neutral-site games are handled.
- **Native build-number flow:** Codemagic and CI resolve the build number
  before the web build, compile `VITE_APP_BUILD` into the web bundle, and
  verify it against the signed or simulator app's `CFBundleVersion` and the
  Android `versionCode`. Added `scripts/native-build-number.ts` and
  `scripts/verify-native-build.ts`. Per-platform tester variables
  (`APP_IOS_TESTER_*`, `APP_ANDROID_TESTER_*`) override the shared tester
  settings when present, and forced updates stay off in beta.
- **Statistics preservation:** refreshed statistics keep stat-bearing players
  when a roster page changes. Three stat-bearing Toledo football players
  (Israel Petite, Lucas Lambert-Pipkin, Nathaniel Chandler) were restored; two
  roster-only rows were left out. The snapshot is 3,753 players (2,452 with
  current-season stats, 2,638 with any-season stats), and the importer and
  validator now reject losing a verified stat-bearing athlete.
- **Release documentation:** refreshed release, security, data-quality,
  native-build and readiness records for the final `c10b4e2` build.

### Reliability, accuracy and commercial readiness (December 30, 2026)

- **Faster, resilient startup:** the app shows the last good public data
  immediately from a small persistent cache (24-hour limit, public sports data
  only) while fresh data loads. Today no longer sends duplicate favorite-news
  requests, and secondary sections and School Profile tabs load only when
  opened. Unavailable data, empty schedules, cached results and connection
  errors show distinct messages with retry actions instead of indefinite
  loading screens. Returning online refreshes visible data.
- **Platform-aware update notices:** `/api/app-version` now distinguishes
  TestFlight, Google Play testing, public app store and web builds. Beta
  testers get only a matching testing invite (never a public store link), web
  beta gets no phone-style notice, build numbers are compared, a minimum
  version above the latest version is ignored, forced updates stay off in
  beta, and the app rechecks after 15 minutes in the background without ever
  locking users out when the endpoint fails.
- **School profiles and schedules:** full-season school-site schedules and the
  MAC calendar now merge and deduplicate by Eastern date, opponent and home
  status. Final results from the school site fill in scheduled calendar rows,
  older results stay available when the calendar drops them, and every
  sponsored or active affiliate sport remains selectable even when one source
  is down. Date-only schedule values no longer shift back a day in Eastern
  time.
- **Scores, standings and Game Details:** standings show the season, source
  and last update time, and distinguish official regular-season tables from
  #MSCnarios projections. Game Details adds a clear unavailable state, retry,
  stale-stat warnings, unpublished/live/final/scheduled statistics messages
  and no placeholder box scores. School and team sport names use consistent
  labels.
- **#MSCnarios sharing:** copied scenario results now carry conditional
  projection, unresolved-tiebreaker, standings-verification and data-review
  warnings, not only the on-screen disclaimers.
- **News, podcasts and links:** article shares use absolute public URLs,
  failed article loads show the original publisher link and a retry, podcast
  filters are case-insensitive and never fall back to unrelated episodes, and
  failed episode playback offers an external player. Back navigation falls
  back to a sensible parent page, deep links cover games, schools, podcasts,
  articles, highlights, blogs and scenarios, and shared links open in the app.
- **National Media health:** each outlet feed and Google News search is tracked
  separately; a failing provider no longer disables the rest of the feed. The
  new read-only endpoint `GET /api/national-news/providers` reports per-provider
  status for operations.
- **Security and privacy hardening:** web push endpoints are restricted to real
  browser push services (blocking SSRF), response security headers are set,
  CORS is fail-closed except configured origins and the phone shells, `.env`
  and signing files are ignored, error responses and logs are sanitized, and
  the privacy notice discloses stored alert records and 14-day delivery
  retention. Dependency advisories were resolved by the update listed above;
  five high `domutils`/`cheerio` entries remain accepted and documented in
  `docs/security-audit.md`.
- **Accessibility:** visible keyboard focus rings use the existing team colour
  token, reduced-motion preferences are respected, and loading/error states use
  status roles and labels.
- **Documentation:** added architecture, data-quality, content-ownership,
  security-audit, acquisition-readiness and notification-audit documents for
  maintainers and commercial evaluation.

### Beta stabilization and QA pass (December 30, 2026)

- **TestFlight update notice:** `/api/app-version` now separates the deployed
  server version (`serverVersion`) from the version offered to testers
  (`testerVersion`). Beta is the default. Legacy requests and beta requests get
  `latestVersion: null` unless `APP_TESTER_VERSION` is set, so testers are not
  sent to an unavailable public App Store page. `minVersion` is `null`,
  mandatory updates are disabled in beta, and store URLs are `null`. The beta
  dialog has only **OK** and never opens a store link. Public store rules need
  `APP_PUBLIC_STORE=true` and use `APP_LATEST_VERSION` only.
- **Cold starts and recovery:** added `client/src/lib/http.ts` with 5 attempts
  for safe requests, a 15-second timeout, backoff with jitter, `Retry-After`
  support and no retry for 404 or unsafe methods. Added
  `ServerStatusBanner` with **Try again** and automatic online/offline
  recovery, WebSocket reconnect with backoff, retries for scores, standings,
  calendar, news, highlights, podcasts, game data and alerts, and session
  cache fallback for news, highlights, standings and the MAC calendar. The
  screen error boundary now resets on route change, so a screen that failed
  while offline loads again when the reader moves to another tab.
- **Production API:** confirmed `https://mobile-maction-api.onrender.com` in
  `shared/appConfig.ts`; phone builds use it when `VITE_API_BASE_URL` is empty.
  Codemagic fails unless `VITE_API_BASE_URL` is the production address, and the
  native GitHub workflow defaults to it.
- **Preferences:** extracted the existing `localStorage` keys to
  `client/src/lib/storageKeys.ts` without changing them, so favorite schools,
  followed sports, settings and notification preferences survive an update.
- **National Media:** searches cover all 12 full members, Sacramento State
  football and non-revenue sports. Affiliates are recognised only in their MAC
  sport and membership dates. Field Hockey is separate from Hockey, and
  basketball, swimming and diving, tennis and golf use the named gender or map
  to both sport ids.
- **News recovery and sharing:** partial or empty national, Sidearm and RSS
  refreshes merge with the last good stories instead of replacing or clearing
  them. News share links use `/news/article?url=...` for MAC site stories and
  the original outlet URL for national stories. Podcast episodes are filtered
  strictly and never fall back to unrelated episodes. Podcast share links use
  app routes, not audio URLs.
- **This Year's Champions:** a phase or season is complete only when all
  applicable championships are decided (Fall 9, Winter 11, Spring 14
  requirements; Men's Swimming and Diving is excluded because the MAC no
  longer sponsors it). Phase pills show decided and required counts.
- **Duplicate athlete statistics:** re-checked all 19 duplicate-stat warnings
  against the live school sources (football cumulative pages, tennis pages and
  wrestling PDFs). Each pair is two different athletes with equal real numbers;
  no misattribution was found, so data was not changed.
- **QA and checks:** added `scripts/verify-release-readiness.ts` to
  `npm run test:services`; expanded app-update and national-news checks; updated
  documentation and workflows for beta rules and the production URL.

### Version baseline (December 30, 2026)

- Set the app version from `package.json` `version` for the web app, server,
  iOS and Android. During beta, TestFlight sends its own update notice and the
  server does not point testers to a public store page. See
  `docs/app-updates.md` for beta and public store settings.
- This release includes the opponent logo fix and the sport icons for event
  rows, plus the changes listed below.

### Opponent logo fix (December 30, 2026)

- Michigan and Notre Dame now use their real logos instead of the generic NCAA
  image. Their school records held the NCAA image as a placeholder, and the
  game row showed that placeholder before it looked for the local or ESPN logo.
  The game row now skips the NCAA placeholder and uses the real logo.
- Tournament and meet entries have no school logo (for example the Midlands
  Championships and the Soldier Salute). Game rows, Live cards, Game Details
  and school site schedules now show the sport icon (for example wrestling) in
  the logo plate instead of the generic NCAA image, so an event no longer looks
  like a missing logo.

### App update pop-up (December 29, 2026)

- Added an update pop-up that shows when a newer app version is out. On a
  phone it says **Update available** and opens the App Store or Google Play;
  on the website it offers **Refresh**. With `APP_MIN_VERSION` set, older
  builds see **Your app needs an update** and cannot dismiss the pop-up.
- Added `GET /api/app-version`, `shared/appUpdate.ts`,
  `client/src/components/UpdateDialog.tsx`, `docs/app-updates.md` and
  `scripts/verify-app-update.ts`. The server reads `APP_LATEST_VERSION`,
  `APP_MIN_VERSION` and `APP_UPDATE_MESSAGE` from the environment, with the
  `package.json` version as the default newest version.
- The app version now has one source: `package.json` `version`, set to `2.0.0`
  for the web app, server, iOS and Android. `scripts/sync-app-version.ts`
  (`npm run sync:version`, also run by `npm run build:web`) writes that value
  into the iOS `MARKETING_VERSION` and the Android `versionName`, and
  `scripts/verify-app-update.ts` fails when they differ. Before this, iOS was
  `2.0.0` while `package.json` and Android were `1.0.0`, so a TestFlight build
  reported `1.0.0` to the update check. With the versions aligned, a newer
  server version and build trigger the pop-up for older installs.

### Back arrow on every page and navigation cleanup (December 29, 2026)

- Removed **MACtion Live** (`/live`), because Today's Live Now panel and Scores
  show the same games. The Fan Central card, the GameDay "Radio & Broadcast"
  card, the More menu row and the bottom-bar pin option are gone. The old
  `/live` path now opens Scores, so old shortcuts still work.
- The Schedule changes list (postponed, cancelled, delayed and suspended games)
  moved from the removed Live page to the top of Scores.

- Renamed **Championship Tracker** to **This Year's Champions** (short tab label
  "Champs"). The page shows the current 2026–27 MAC team titles and marks Fall
  as complete, with Winter and Spring still to be decided. The Fan Central card
  and the source-article return button use the new name.

- Removed the descriptive sentence under each page title. Short data lines stay
  where they carry facts: date and venue on a game, city and state on a school,
  host on a podcast, and source on a fan blog post.

- The header now shows a back arrow on every page except Today. It returns to
  the previous page. If a page was opened with no history (for example from a
  shared link), it goes to the nearest parent page, such as Scores for a game
  or News for an article.
- Removed the duplicate page-level Back buttons (the `BackLink` component) from
  every page, because the header arrow now covers them.
- Removed repeated links that went to the same page inside one screen: the
  second "Full history" and "All MAC news" links on Today, the bottom "All
  results" and "All upcoming games" links on Today (the "All scores" link is
  still at the top), and the second "Legendary Moments" card on MAC Legacy that
  opened the same Conference History page.

### National Media news feed (December 29, 2026)

- Added a **National Media** news source in the News page dropdown. It is
  separate from the school news feed and All News. It reads CBS Sports, Yahoo
  Sports and Athlon Sports RSS feeds plus fixed Google News searches for ESPN
  and AP News.
- Every story must match a MAC keyword: the Mid-American Conference, a MAC
  school name, or a unique team nickname. Short place names such as Buffalo
  and Toledo only count with a sport word, so Buffalo Bills, Toledo Blade and
  Ohio State stories stay out. Only the listed outlets are kept.
- Added FootballScoop (direct RSS and Google News), 247Sports and On3, plus a
  Google News search for coaching hires, staff changes, transfers and
  recruiting. This catches stories such as Toledo planning to hire Cal Poly
  offensive coordinator Anthony Soto (FootballScoop, December 27, 2026).
- National cards show the outlet name and open the full story on the outlet's
  site. Each story carries its matched school and sport when known.
- Added `shared/nationalNews.ts`, `server/services/nationalNewsService.ts`,
  `docs/national-news.md` and `scripts/verify-national-news.ts`.

### Separate fan and school media (December 29, 2026)

- MACtion Media now has two sections: **Fan Media** (Fan Blogs and Fan
  Podcasts) and **School Media** (School Podcasts). The Podcasts page shows
  **Fan Podcasts** and **School Podcasts** as two separate lists, so the two
  kinds of show are not mixed. Each show has a Fan show or School show tag.
- Added the **Ball State of the Union** fan podcast to Fan Podcasts. It plays
  in the app from its Anchor RSS feed and has a link to its show page.

### Game-day theme across the app (December 29, 2026)

- Eastern Michigan's secondary color is now white (`#FFFFFF`) instead of the
  neon green, in the team themes, logo map and school feeds. Active EMU tabs
  are white with dark green text.
- The game-day design now covers every screen: School Profiles, Game Details,
  news articles, fan blog posts, highlight videos, podcasts, legal and legacy
  pages, and the 404 page.
- School Profiles have a scrolling game-day tab bar and schedule rows with team
  logos. Game Details use the game-day panels, tabs and buttons, with readable
  sport names such as "Women's Basketball" in place of short codes.
- School sound cards use only the school's primary color, so titles and lyrics
  stay readable on white. Older white cards across the app now use the
  game-day borders and shadows.
- Added 13 school logos for smaller opponents (for example Davenport, Indiana
  Wesleyan and Wayne State) and name aliases so alternate spellings find the
  same logo. Every real school on a MAC schedule now has a logo; generic images
  remain only for tournament and event entries.
- The `ios-testflight` Codemagic workflow now distributes each new build to the
  existing external TestFlight group **MAC Chat** after beta review. Earlier
  TestFlight builds stay available (`expire_build_submitted_for_review: false`),
  and the app is not submitted for public App Store release.

## [Unreleased] - 2026-12-27 (beta feedback)

### Beta feedback fixes (December 27, 2026)

- Highlights now play in the app on iPhone and Android through the native
  YouTube player. The old embedded iframe stays on the web; on phones it
  failed with YouTube error 153 because the local WebView origin is not a
  valid HTTP referer.
- Every podcast in the directory now plays in the app. Each show has its own
  episode page (`/podcasts/<id>`, with the MAC Sports Connection archive at
  `/podcast`) that reads its public RSS feed through an allowlisted server
  route (`/api/podcasts/:id/feed`). The old `/api/fetch-podcast-rss` route is
  kept for older clients.
- Championship History now has its own page and route
  (`/championship-history`) from MAC Legacy. Old `/history?section=championships`
  links redirect there instead of landing on Conference History.
- The Conference History closing facts are split into separate paragraphs.
- The 1964 Ohio Elite Eight note now credits Kent State's 2002 Elite Eight run
  as the shared deepest men's NCAA Tournament run by a MAC team.
- Added the **Flagship Cup** (Buffalo vs. Massachusetts) to Rivalries, with the
  verified series record (Buffalo leads 11–6), first meeting (1964), 2026
  result and sponsorship note. Rivalries without archived game rows now show
  their published series totals in the details dialog.

## [1.0.0] - 2026-12-24 (beta candidate)

### Existing App Store Connect app for iOS (December 25, 2026)

- The iOS app now targets the existing App Store Connect application **Mobile
  #MACtion**: bundle ID `CSC-POD.MAC-APP-Like-ESPN`, Apple ID `6463467308`,
  SKU `111946`. The Xcode project bundle ID and marketing version (`2.0.0`) are
  updated, and the Codemagic workflow uses the existing bundle ID and Apple ID
  for App Store signing, provisioning and TestFlight uploads (no automatic
  App Store release).
- Added the iOS Push Notifications entitlement and updated the server's default
  APNs topic to `CSC-POD.MAC-APP-Like-ESPN` so alerts target the legacy bundle
  ID. Android keeps application ID `com.mobilemaction.app` and version `1.0.0`.

### Remaining priorities: data reliability and coverage (December 25, 2026)

- Data timestamps now separate the last successful source update from the last
  refresh attempt. Each player season line has an optional `updatedAt` (retained
  numbers keep their old stamp); `macPlayersUpdatedAt` is the newest line
  stamp and `macPlayersRefreshedAt` is the completed refresh run time.
  `/api/status` and roster responses expose both (`playersUpdatedAt` /
  `playersRefreshedAt`, `X-Players-Updated-At` / `X-Players-Refreshed-At`).
  SchoolProfile shows both times, player season cards show when each season was
  updated, and Settings has a Data Sources card with player timestamps and each
  feed's status, last attempt and last success.
- Verified the five existing identical-stat warnings against the official
  cumulative pages (Akron, Ball State, Toledo and Western Michigan football);
  the 14 additional warnings from the new importers were also checked against
  their source rows (3 tennis, 1 Central Michigan wrestling, 10 Kent State
  wrestling).
- Ohio's short Sidearm slugs (`mbball`, `wbball`, `wvball`, `fhockey`, `wswim`)
  fix its roster and cumulative stats pages: men's basketball now has 15
  players with current-season stats and women's basketball 13 of 16.
- New importers add wrestling stats PDFs (Buffalo, Central Michigan, Kent State
  and Ohio's 2025-26 archive) and tennis singles/doubles W-L records (2026-27
  and 2025-26 through 2023-24 archives). Gymnastics uses the
  `womens-gymnastics` roster path and Miami's combined men's/women's swimming
  roster is skipped; those two sports remain standings/rosters only. Coverage
  rises from 9 to 12 sports with statistics, with player and season coverage
  increasing in that pass.

### Review corrections (December 25, 2026)

- Sidearm cumulative stats pages are now read from both templates: the newer
  Nuxt data payload and the older server-rendered HTML tables. Western Michigan
  and Sacramento State use the older template, so their football, basketball,
  baseball, softball, soccer and volleyball players now get their school
  numbers instead of only the few athletes who appeared on NCAA leaderboards.
- Basketball cumulative stats pages use the Sidearm season start year
  (`/stats/2026` for 2026-27 and `/stats/2025` for 2025-26). The fetch used to
  request `/stats/2027` (an empty page) and shift every archive label forward
  by one season. School pages now fill current-season basketball stats for all
  roster athletes, and earlier seasons keep the correct labels.
- The unused duplicate legacy parser in `scripts/fetch-mac-stats.mjs` was
  removed. One shared parser in `scripts/lib/sidearmStatsParsing.mjs` handles
  both templates, and `scripts/verify-stats-ingestion.mjs` covers legacy
  football, basketball, volleyball and baseball tables plus the season-year
  rule.
- Football per-game yardage now uses one key per category
  (`passingYardsPerGame`, `rushingYardsPerGame`, `receivingYardsPerGame`) for
  both Sidearm templates and NCAA fill. Player details show each per-game
  value once instead of twice, and earlier data with the old
  `*AveragePerGame` keys is read into the same key.
- Documentation no longer lists Western Michigan wrestling, gymnastics and
  swimming as roster failures: Western Michigan does not sponsor those sports
  and their pages return 404. Sacramento State is only fetched for football.

### Final beta development priorities

- Individual player statistics now come from every school's Sidearm cumulative
  stats pages for the current season and earlier seasons. NCAA current-season
  leaderboards fill per-game averages and any key a school page does not
  publish. Rows are matched per school by Sidearm roster bio id, exact full
  name, or a unique jersey number plus last name; conflicting or ambiguous rows
  are rejected.
- Real zeros from the school pages are kept as 0. Unavailable values (`-1`,
  blank, `-`) are left out, so missing never looks like zero. Previously
  verified numbers fill any season or key a failed import does not return, and
  failed school roster pages keep that school's previous verified players.
- Player cards group numbers under sport-specific categories and show a short
  note that 0 is real while a missing stat is unavailable. The player roster
  can sort by name, position, or any sport-specific stat; athletes without a
  reported number sort last. The school Players tab shows the last successful
  statistical update time.
- `docs/stats-coverage.md` reports individual statistics coverage by school,
  sport and season. `npm run stats:coverage` rebuilds it and `npm run verify:data`
  checks it matches the player data. Validation now rejects duplicate athlete
  identities, duplicate roster bio ids, duplicate season labels and current
  stats that differ from the first season line, blocks significant coverage
  drops against the previous verified file, and warns on identical stat lines.
  Unavailable sources (tennis win-loss records; wrestling, gymnastics and
  swimming pages with no numeric tables) are documented.
- The beta session timer now runs only while the app is visible. A hidden or
  backgrounded app sends no new `app_open`, hidden focus/resume/pageshow events
  are ignored, and duplicate foreground events do not duplicate events.
  `scripts/verify-beta-session.ts` reproduces and guards the background timer
  bug.
- `/api/health` now includes `storage.durable`. The scheduled production uptime
  check (`scripts/check-production-health.mjs`) fails when durable database
  storage is unavailable even if `/api/health` answers HTTP 200, when any feed
  is down, or when the status endpoint fails. Simulated database, provider,
  timeout and recovery checks are in `scripts/verify-uptime-checks.mjs`.
- The default bottom bar is now Today, Scores, GameDay and Standings. Live stays
  available in More and in the bottom bar editor, and saved bottom bar picks are
  kept.
- Roster ingestion now skips coach/staff bio links and Team IMPACT honorary
  members, and rejects staff-like rows and known staff names in validation.
- All rosters and team stats were regenerated from the sources; player rows
  keep season lines, eligibility years, positions, numbers and finite stats.
- Team and player statistics use sport-specific categories. Baseball no longer
  shows a Yardage category, empty categories are hidden, and missing values
  are omitted instead of shown as zero.
- Team and player stat screens show the season and last successful data update.
  `/api/status` and the `X-Players-Updated-At` roster header expose the player
  data update time.
- External and school images now use `SafeImage`, which falls back through the
  local logo library, the ESPN logo list and a branded MACtion or initials
  placeholder so failed images do not leave broken icons or blank boxes.
- Beta monitoring tracks foreground/background transitions, crash reports are
  redacted on the client and server (emails, tokens, query strings, UUIDs, IP
  addresses and similar sensitive text), and a combined
  `GET /api/beta/summary` endpoint plus `npm run beta:summary` gives one
  readable report of engagement, errors, feedback and feed reliability.
- Native app icons and splash screens now use the existing MAC shield on MAC
  navy instead of the default Capacitor placeholder; the 512×512 Play listing
  icon is in `store-assets/play-icon-512.png`.
- The scheduled GitHub production check also fails and opens an issue when any
  feed reports `status: "down"`.
- The README now describes the current app, checks, data pipeline and blockers.

### Beta release directive

- Count a reader as active on a new UTC day when the app stays open past
  midnight or resumes on a later day. The resumed session sends `app_open` and
  the current screen category again.
- Add a scheduled beta retention task that deletes expired usage, crash and
  feedback rows 90 seconds after startup and every six hours, even without new
  writes. Failed runs retry after 15 minutes. Add indexes for the retention
  columns.
- Raise the Render Blueprint service to the `1c-2g` plan (1 CPU, 2 GB RAM) to
  meet the 1 GB memory minimum for the initial beta.
- Add a scheduled GitHub production health check workflow (`uptime-check.yml`)
  that runs once `PRODUCTION_API_URL` is set, and opens or updates an issue on
  failure.

### Reliability and data

- Move SQLite access to a worker thread with an async queue, bounded retries
  and controlled busy errors, so a locked database no longer blocks the server.
- Add WebSocket limits: payload size, connections, connect and message rates,
  subscriptions, invalid-message cutoff, heartbeat and idle cleanup.
- Share provider calls, back off on failure and return structured 503/502
  answers on cold failures instead of empty successes.
- Save verified snapshots for standings, MAC calendar, news, highlights and
  scoreboards in SQLite, and restore them stale on restart while checking again.
- Fix duplicate player IDs at the source and in the generated data; duplicate
  IDs are now validation errors. Generated data has 124 team stat blocks,
  14 sports and 4,551 players.
- Add NCAA box score fallback: public mirror, then NCAA's official public
  endpoint, then the last saved SQLite copy. Games that have not started answer
  404 instead of 502.
- Use only the server's successful provider read time for the "Scores updated"
  label; a failed or empty answer no longer looks fresh.

### Accessibility and screens

- Apply contrast-safe text colors across school headers, buttons and badges.
- Add loading, stale and retry states for news, highlights, scores, Today,
  school schedules and standings.
- Keep existing branding, navigation, screens and intentionally hidden
  features unchanged.

### Beta operations

- Add opt-in anonymous beta diagnostics: active users (daily and monthly),
  retention cohorts, feature categories and JavaScript/WebView error reports.
  It is off by default, uses a random beta ID stored as a one-way hash on the
  server, and deletes the local ID when turned off.
- Add an in-app beta feedback form in Settings (no account, no device ID; kept
  90 days). The existing email feedback option stays.
- Add admin-only `/api/beta/metrics`, `/api/beta/crashes` and
  `/api/beta/feedback` routes, protected by `IMPORT_API_KEY`, plus in-memory API
  route timings and error counts since server start.
- Update the Privacy Policy, Terms and public `/privacy` and `/support` pages
  to describe the opt-in diagnostics, feedback form and retention periods.
- Add automated API smoke checks for NCAA box scores, beta routes, authorized
  imports and legacy live-stat routes.
- Add a Render Blueprint (`render.yaml`) with a persistent disk and generated
  admin key. The production backend runs on Render at
  `https://mobile-maction-api.onrender.com`; see `docs/deployment.md`.

### Release preparation

- Set the app version to 1.0.0 with build number 1 for both phone shells.
- Keep reproducible CI builds for the Android debug APK and unsigned iOS
  Simulator app on Node 24 and Java 21.
- Add deployment, beta monitoring, store compliance and release process docs.
- Signed iOS TestFlight builds use `codemagic.yaml` and are started by the
  owner in Codemagic with Apple signing assets; Google Play signing needs an
  upload keystore and Play Console account.

### Known issues

See `docs/beta-readiness.md` for the current list, including external provider
outages, remaining bounded timeout waits, untested physical-device behavior
and required store credentials.
