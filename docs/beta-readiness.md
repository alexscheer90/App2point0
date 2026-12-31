# Release readiness — Mobile #MACtion 2.0.2 (historical record)

> This page records the shipped 2.0.2 release. For the current 2.1.1
> Live Activities fix release candidate, use
> `docs/v2.1.1-verification-report.md` (2.1.0 results are in
> `docs/v2.1.0-verification-report.md`).

Status: December 30, 2026. Release `2.0.2`, commit
`c10b4e234198bbf47525ccfdcedd808da0ee2277` on `main`. This page records the
verified release checks for that build and the owner actions that remain before
the external TestFlight release.

## Release state

- Web app, server, iOS and Android share marketing version `2.0.2` from
  `package.json` `version` (`npm run check:version` passed).
- Android: application ID `com.mobilemaction.app`, `versionName 2.0.2`,
  `versionCode 2`.
- iOS: bundle ID `CSC-POD.MAC-APP-Like-ESPN`, marketing version `2.0.2`,
  App Store Connect Apple ID `6463467308`, SKU `111946`. The Xcode project's
  default `CURRENT_PROJECT_VERSION` stays `1` for unsigned simulator builds.
- Codemagic `ios-testflight` calculates the final iOS build number before the
  web build: latest TestFlight build + 1, or the Codemagic `BUILD_NUMBER`
  fallback when no higher build exists. It writes `ios_build_number.txt` during
  the run (the file is empty in the repository), compiles `VITE_APP_BUILD` into
  the web bundle, and before upload checks that the signed IPA's
  `CFBundleVersion` and the embedded `mobile-maction-build:<number>` marker
  match. Any mismatch fails the build.
- Beta update rules: `mandatoryUpdatesEnabled: false`, no public store URLs for
  beta testers, TestFlight group `MAC Chat`, `expire_build_submitted_for_review:
  false`, `submit_to_app_store: false`. `APP_IOS_TESTER_VERSION`/`_BUILD` and
  `APP_ANDROID_TESTER_VERSION`/`_BUILD` override the shared `APP_TESTER_*`
  values per platform when present.
- Production API: `https://mobile-maction-api.onrender.com` (Render, auto-deploy
  from `main`).
- Ownership and design: the MIT declaration in `package.json`, repository
  visibility, branding, theme, navigation and intentionally hidden screens were
  not changed.

## Verified checks for commit `c10b4e2`

| Check | Result |
| --- | --- |
| `npm ci` | passed (exit 0); lockfile installs the audited dependency versions |
| `npm run check:version` | passed; web, server, iOS and Android match `2.0.2`; Android `versionCode 2` |
| `npm run verify:deps` | passed; `npm audit --omit=dev` and `npm audit` report 0 critical, 5 high, 0 moderate, 0 low, all 5 in the documented `domutils`/`cheerio` allowlist |
| `npm run verify:data` | passed; 124 team stat blocks, 14 sports, 13 schools, 3,753 players, 2,452 with current-season stats, 2,638 with any-season stats; 19 duplicate-stat warnings checked as distinct athletes |
| `npm run check` (`tsc`) | passed (exit 0) |
| `npm run test:services` | passed (exit 0); includes cache, reliability, app-update, national-news, release-readiness, security, roster/stats ingestion, stats presentation, beta session and uptime checks |
| `npm run build` | passed; web bundle in `dist/public` and server bundle in `dist/index.js` |
| Local API smoke (production mode, fresh temp database, port 3100) | passed: 57 passed, 0 failed, 0 skipped |
| Production read-only smoke (`SMOKE_READ_ONLY=1`, before and after push) | passed: 39 passed, 0 failed, 7 admin/write checks skipped by design |
| Render production | `/api/health` returns `{"ok":true,"version":"2.0.2","storage":{"durable":true}}`; `/api/app-version?channel=beta&platform=ios&version=2.0.2` returns `mandatoryUpdatesEnabled: false`, `latestVersion: null`, `iosUrl: null`, `androidUrl: null`; `/api/schools/toledo/site-schedule?sportId=football` returns 14 games with parsed `eventId` values (sample `401866419`); `/privacy` and `/support` return HTTP 200 |
| Browser functional walkthrough (Playwright, production build, headless) | passed: all primary routes, redirects, 404, school profile tabs, slow Toledo→Ohio switch without stale data, Scores/Standings sport switching, #MSCnarios picks and sport switch, news dialog and article page, blog post, podcast MP3 playback, radio stream through `/api/audio/proxy`, YouTube highlight embed, favorite school/theme/following persistence, cached scores/news during API failure, error banner with **Try again** recovery |
| Offline news cache | passed online and offline: `news:all` stores the newest 120 stories (about 67 KB) |
| GitHub Actions CI run [52799885575](https://github.com/alexscheer90/App2point0/actions/runs/52799885575) | passed on `c10b4e2`: dependency security check, data validation, typecheck, service checks, build and API smoke |
| GitHub Actions Native app builds run [52799885417](https://github.com/alexscheer90/App2point0/actions/runs/52799885417) | passed on `c10b4e2`: Android debug APK built and uploaded; iOS Simulator app built, packaged and uploaded; Android `versionCode` and iOS project build number plus embedded web build marker verified |
| Ownership and release configuration | MIT declaration, repository visibility, theme and hidden screens unchanged; Codemagic bundle ID, Apple ID, SKU, `MAC Chat` group, `expire_build_submitted_for_review: false` and `submit_to_app_store: false` preserved |

## What shipped in 2.0.2

### Reliability, caching and updates

- The app shows the last good public data immediately from a 24-hour persistent
  cache while fresh data loads. Cache reads and writes are key-scoped, and
  invalid or unavailable responses are rejected instead of being stored.
- Lazy sections and School Profile tabs load when opened. Today no longer sends
  duplicate favorite-news requests. Unavailable data, empty schedules, cached
  results and connection errors show distinct states with retry actions.
- Returning online refreshes visible data. WebSocket reconnects with backoff;
  safe API requests retry up to 5 times with a 15-second timeout, jitter and
  `Retry-After`, while 404 and unsafe methods do not retry.
- `/api/app-version` distinguishes TestFlight, Play testing, public store and
  web builds. Beta testers get only a matching testing invite and never a
  public store link; forced updates stay off in beta; build numbers are
  compared; a minimum version above the latest version is ignored; the app
  rechecks after 15 minutes in the background without locking readers out when
  the endpoint fails.

### Schedules, scores, standings and #MSCnarios

- School-site schedules and the MAC calendar merge and deduplicate by Eastern
  date, opponent and home status. Canonical team and event IDs, strict date
  parsing, home/away score sides, doubleheader and neutral-site handling, and
  conflict flags for differing final scores are in place. Ambiguous names such
  as a bare "Miami" stay unmatched instead of being guessed.
- Final results from the school site fill scheduled calendar rows; older results
  stay when the calendar drops them; every sponsored or active affiliate sport
  stays selectable when one source is down. Date-only values no longer shift
  back a day in Eastern time.
- Standings show season, source and last update time and mark official tables
  separately from #MSCnarios projections. Game Details adds an unavailable
  state, retry, stale-stat warnings and published/unpublished/live/final/
  scheduled messages without placeholder box scores.
- #MSCnarios results use official rules for supported sports, award berths one
  at a time with a restart after each berth, leave unresolved Step V/VI ties
  unresolved, and include conditional-projection, unresolved-tiebreaker,
  standings-verification and data-review warnings in shared text.

### News, National Media, podcasts, links and accessibility

- National Media tracks each outlet feed and Google News search separately so
  one failing provider does not disable the rest; read-only
  `GET /api/national-news/providers` reports per-provider status. Partial or
  empty refreshes merge with the last good stories and never overwrite them.
- Article shares use absolute public URLs and fall back to the original
  publisher link with a retry. Podcast filters are case-insensitive, never fall
  back to unrelated episodes, and offer an external player when playback fails.
- Deep links cover games, schools, podcasts, articles, highlights, blogs and
  scenarios; shared links open in the app; back navigation falls back to a
  sensible parent page.
- Visible keyboard focus rings use the team colour token, reduced-motion
  preferences are respected, and loading/error states use status roles and
  labels.

### Security, privacy and dependencies

- Web push endpoints must be HTTPS push-service hosts on the default port with
  no credentials or IP literals (SSRF protection). Response security headers
  are set, CORS is fail-closed except configured origins and phone shells,
  `.env` and signing files are ignored, and error responses and logs are
  sanitized. The privacy notice discloses stored alert records and the 14-day
  delivery retention.
- Dependency updates within compatible major chains and removal of unused
  packages (including `drizzle-kit`, `drizzle.config.ts` and `db:push`) cleared
  all critical advisories. Current audit: 0 critical, 5 high, 0 moderate, 0 low.
- The five remaining high findings are one `domutils@3.2.2` chain through
  `cheerio@1.2.0` (`domutils`, `htmlparser2`, `css-select`, `cheerio-select`,
  `cheerio`). The patched `domutils@4.1.2` breaks parsing (`adapter.isTag is not
  a function`, missing `_compileToken`), so those overrides were reverted. The
  server parses only allowlisted external HTML with timeouts and caps, so the
  practical risk is CPU/stack exhaustion (denial of service), not disclosure or
  code execution. Details are in `docs/security-audit.md`.
- `npm run verify:deps` fails on any critical finding and on any high finding
  outside the exact advisory allowlist in `scripts/verify-dependencies.mjs`. It
  runs in GitHub Actions CI and in `codemagic.yaml` before the web build.

### Data snapshot

- Final generated data: **3,753 players** across 14 sports and 13 schools, 124
  team stat blocks, 2,452 players with current-season statistics (65.3%) and
  2,638 with statistics in any season (70.3%). See `docs/data-quality.md` and
  `docs/stats-coverage.md`.
- The December 30 refresh dropped 5 Toledo football players when the roster page
  changed. The 3 stat-bearing players (Israel Petite, Lucas Lambert-Pipkin and
  Nathaniel Chandler) were restored from the previous verified snapshot; the 2
  roster-only rows (Ahmad Carwise and Luke Rector) stay out because they hold
  no statistics and are not on the current roster.
- `scripts/lib/playerHistory.mjs` now carries forward any previously stored
  athlete with recorded statistics after a successful roster read, and
  `scripts/lib/generatedDataValidation.mjs` fails the refresh if a verified
  stat-bearing athlete disappears. Regression checks are in
  `scripts/verify-generated-data.mjs`.
- All 19 identical-stat warnings were checked against live school sources
  (football cumulative pages, tennis pages, Central Michigan and Kent State
  wrestling PDFs). Each pair is two different athletes with equal real numbers;
  no misattribution was found.

## Browser walkthrough notes

The functional walkthrough ran headless against the production build. It
confirmed navigation, data loading, slow-switch behavior, dialogs, media
playback paths, preference retention and offline/error recovery listed in the
table above. It was a functional check, not a visual or screenshot review.
Device safe areas, native media controls, push delivery and layout on physical
hardware are covered by the owner checklist below.

## Production deployment

- Render service `mobile-maction-api` auto-deploys `main` with the SQLite disk
  at `/var/data`. After the `c10b4e2` deploy, `/api/health` reports version
  `2.0.2` and `storage.durable: true`; the uptime value was consistent with the
  auto-deploy restart.
- Read-only production smoke passed 39 checks with 0 failed. The 7 skipped
  checks are admin and write routes that need the dashboard admin key.
- Public `/privacy` and `/support` pages return HTTP 200 on the production host.

## Owner actions before the external TestFlight release

### Codemagic signed build and TestFlight

1. Confirm the Codemagic `production` environment group has
   `VITE_API_BASE_URL=https://mobile-maction-api.onrender.com` (the workflow
   rejects any other value).
2. Confirm the App Store Connect integration `Mobile MACtion`, the Apple
   Distribution certificate and the App Store provisioning profile for
   `CSC-POD.MAC-APP-Like-ESPN` with Push Notifications enabled.
3. Start the `iOS Signed Build and TestFlight` workflow manually. It checks
   `npm run verify:deps`, calculates the final build number, builds the web app
   with that number, verifies the signed IPA's `CFBundleVersion` and embedded
   `mobile-maction-build:<n>` marker, uploads to App Store Connect and adds the
   build to the external group `MAC Chat`. TestFlight only; no public App Store
   submission.
4. Wait for processing and TestFlight beta review, complete Test Export
   Compliance and App Privacy answers, then confirm `MAC Chat` testers can
   install the build.

### Physical-device checks

These checks need real signed builds and hardware:

- Fresh install, and update over an existing install on iPhone and Android;
  confirm favorite school, followed schools, bottom tabs, alert settings and
  beta diagnostics choice survive.
- Game-start alerts: enable alerts, receive an alert in foreground, background
  and terminated states, tap it, and confirm the game opens; repeat with the
  app closed and check cold-start deep links.
- Shared links from a message on each phone for a game, school, article, blog
  post and #MSCnarios result.
- Background audio and lock-screen controls for radio and podcasts; YouTube
  highlight playback inline and in the native player.
- Real offline and slow-network recovery, cached data display and error
  recovery.
- Update dialog and version gating (`/api/app-version` beta behavior).
- Small (320 px) and large screens, large text, screen-reader labels, safe
  areas, app icon and splash appearance, and Android themed icons.
- Physical-device security flag reports (Release build, debug build under a
  debugger, jailbreak/root if available).

### Other owner actions

- Android signed distribution: create an upload keystore (keep it out of Git),
  create the Play Console record, build and sign the AAB, and run
  internal/closed testing. Increase `versionCode` for each upload.
- Production admin/write checks: the read-only production smoke skipped 7
  admin/write checks by design. Run the admin/write smoke with the Render
  dashboard `IMPORT_API_KEY` when needed.
- Monitoring and backups: set the repository variable `PRODUCTION_API_URL` to
  activate the scheduled uptime workflow; configure Render alert recipients,
  external log retention, and off-site backup copies of `/var/data/backups`.
- Store compliance and legal: complete Apple App Privacy and Google Play Data
  Safety forms, content rating and store listings; capture real store
  screenshots from a device build; confirm support mailbox monitoring; obtain
  owner/counsel review of trademarks, logos, feed terms, audio streams and
  highlight embedding (see `docs/store-compliance.md` and
  `docs/content-ownership.md`).
- Live-event QA: confirm real score changes and WebSocket fan-out during a live
  event. Native process crashes outside the WebView remain covered only by
  store diagnostic reports; the in-app opt-in reporter covers WebView errors.
- Push delivery readiness: confirm APNs and FCM credentials and delivery on
  physical devices; see `docs/notifications-audit.md`. Treat push as
  production-ready only after those device checks pass.

## Related records

- `docs/data-quality.md` — 3,753-player snapshot, Toledo restoration and
  coverage limits.
- `docs/stats-coverage.md` — coverage by school, sport and season.
- `docs/security-audit.md` — dependency update, accepted `domutils`/`cheerio`
  chain and audit scope.
- `docs/release-process.md` — version rules, reproducible checks, native build
  flow and rollback.
- `docs/native-builds.md` — CI native artifacts and last verified run.
- `docs/deployment.md` — Render service, environment, backups, restore and
  monitoring.
- `docs/store-compliance.md` and `docs/content-ownership.md` — store and rights
  checklists.
