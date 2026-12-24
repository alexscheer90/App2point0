Mobile MACtion App quicksheet 	

- found a potential way to pull data from the ncaa.com website using code from this github: https://github.com/henrygd/ncaa-api 
- **NEED**: Live scoring not functioning/populating, could be an API issue. I like how I have the scoring bubbles set, but I need to change it up somehow to get scores to populate. Perhaps using the above API?
  
- **NEED**: standings only pulling data for conference games (which is accurate), want to also populate overall record

-**NEED**: Under each School page, need to work on importing stats (using Sidearm, perhaps NCAA website to get accurate stats? this is hidden for now. Wonder if the data from the api above can support this?)
    - Get all stats for all sports each school has, not just football, baseball, and basketball. The style/layout is good, just want to populate the data. Doesn’t need to be live data; it can update as the NCAA website updates. (Might need to reach out to Genius Sports and see what we can collaborate on for live data?)
    
- **NEED**: allow sorting by team/by player via dropdown (Similar to this: https://www.bergathletics.com/sports/baseball/stats)   
  
- **NEED**: if you designate a school as your favorite, all data for that school is immediately prioritized, and not have to adjust the dropdowns each time. If I pick Toledo, I want Toledo stuff prioritized. 

- **Sounds**: lyrics display well, can’t get songs to play, don’t have all songs yet, but need to work out the path and then drop the song files in the assets folders? Would like it to play natively in case of a bad signal area during tailgating, but flexible

- **Podcast page**: Eventually want to add other Mac-focused podcasts to be sorted from, and then you can listen to your favorite MAC podcast in the app. Prioritization of the MAC Sports Connection, which plays fine, thanks to the RSS feed. 

**GOOD SO FAR** (may need some tweaking, noted below) 
- Also, update each “Buy Tickets” link to be mapped to each school’s ticket outlet (currently hidden) 
    
- On the Affiliate pages, that’s all set. They redirect to their school’s webpages, don’t want to give them too much attention since they are only in the league for one or two sports.
    - **NEED** Add Sacramento State football ONLY, remove all Northern Illinois content from main teams page) 

- Schedule page, overall, is good. No changes here for the time being. Perhaps just some minor cleanup, but this looks fine overall. 

- News page, overall good. No changes here.

- Rivalries page, overall good. No changes here. (hidden for now)

- Eats page, overall good. No changes here. Evantually want to prioritize certain businesses (perhaps a "coaches choice") but no tweaks at this time  (hidden for now)

## Today, MACtion Live and #MSCnarios

- The app opens on **Today** (`/`): a personalized MAC homepage with a favorite-school next matchup, live games, highlights, news and links to the conference tools. The news feed is still one tap away.
- **MACtion Live** (`/live`) groups live games, today's schedule, today's results, close-game labels and real radio and watch options. It does not label upsets because the app has no rankings feed.
- **More** holds the main sections (#MSCnarios, Schools, Championship Tracker, News, Highlights, Settings) and three category hubs: **MAC Legacy** (`/legacy`) for Conference History, Rivalries, Beyond the MAC, Championship Archives, School Traditions and Notable Alumni; **MACtion GameDay** (`/gameday`) for Local Eats, Tickets, venue, parking, campus and broadcast links; and **MACtion Media** (`/media`) for fan content: Fan Blogs (`/blogs`, with an in-app reader and a blog picker for live posts from Ball State of the Union on Substack and BG Football Talk on Medium through their public RSS feeds at `/api/fan-blogs`) and Podcasts (`/podcasts`, a directory in ABC order with links to each show; the older `/podcast` episode page still works). Old links such as `/news`, `/rivalries`, `/sounds` and `/eats` still work and can still be pinned to the bottom bar.
- **#MSCnarios** (`/scenarios`) projects a sport's order from current MAC standings, complete regular-season conference games and the official MAC tiebreakers for football and men's and women's basketball. It links to each official rule page, shows the tiebreaker step that set each order, and flags ties that need SportSource ratings or a coin flip. The 2027 top-eight basketball bracket and the football championship matchup are projected. Picks are saved on the device and a link can share them. See `docs/scenarios.md`. Other sports still show conference win percentage only.
- Scores and standings show when the server last read the provider successfully. A failed or empty score answer keeps the old time (or shows no time), never the device clock. A failed score or schedule feed keeps the last verified copy and marks it stale. An unavailable feed is shown as a feed problem, not as an empty schedule. Feed health for monitoring is available from `GET /api/status`. NCAA box scores use the public mirror, then NCAA's official public endpoint, then the last saved SQLite copy; a game that has not started answers 404, not 502.
- The server needs **Node 24 or newer** because its durable store uses the built-in `node:sqlite` module. Push data, feed health, recent server errors, score snapshots and cached games are kept in `data/mobile-maction.sqlite` (set `DATA_DB_PATH` to move it). Shared game links and score data survive a server restart. The server writes a daily backup to `data/backups`; run `npm run backup:data` for an extra copy. The old `data/push-store.json` is imported once on first start.
- `POST /api/import` and `GET /api/import/standings/:sportId` are admin-only. Set `IMPORT_API_KEY` and send it as `x-import-key` or a Bearer token. In production they return 404 when no key is set.
- Native iOS Live Activities and Android ongoing score notifications are not built yet.
- Checks: `npm run check` (TypeScript), `npm run verify:data` (generated statistics and roster files), `npm run test:services` (alert retry and delayed starts, status mapping, game matching, verified final and stale handling, durable store, shared game links after restart, simultaneous score requests, rate limits, URL allowlists, official MAC tiebreakers, standings failure and stale handling, fan blog RSS parsing and archive, security flag store and endpoints, feedback email, score refresh timestamps, NCAA box score fallback, beta monitoring retention and API request metrics), `npm run smoke` (API smoke test with exact status and body checks, security flag validation, beta route validation and admin checks, and a simultaneous request burst; the last run passed 54 checks with 0 skips when given the admin key), `npm run stress` (production build under HTTP, WebSocket, database lock and provider outage load; see `docs/stress-test-report.md`) and `npm run build`. CI runs data validation, typecheck, service checks, build and the smoke test on Node 24 for pushes to `main` and pull requests. `.github/workflows/native-builds.yml` builds the Android debug APK (`android-debug-apk` artifact) and the iOS Simulator app (`ios-simulator-app` artifact); see `docs/native-builds.md`. The data refresh workflow is in `.github/workflows/refresh-data.yml`. See `docs/beta-readiness.md` for the public beta status list, and `docs/deployment.md`, `docs/beta-monitoring.md`, `docs/release-process.md` and `docs/store-compliance.md` for the deployment directive work.

## NCAA data migration

See `docs/scenarios.md` for the sourced MAC tiebreaker rules, data checks and unresolved steps.

See `docs/ncaa-data-migration.md` for a step-by-step guide to replacing ESPN data with NCAA data for live scoring, standings, and stats.

## Phone apps (Capacitor)

The same web build runs inside native shells for iOS and Android. The config is
in `capacitor.config.ts` (app id `com.mobilemaction.app`, name `Mobile MACtion`).
The 1.0.0 beta candidate uses version `1.0.0` and build number `1` on both
shells; see `docs/release-process.md` before each upload.

A phone build loads its files from the device, so it needs the public server
address when the web files are built:

```bash
VITE_API_BASE_URL=https://your-domain.example \
npm run cap:sync
```

`npm run cap:sync` runs `vite build` into `dist/public` (including the team
logos and images from `public/`) and copies the result into `ios/` and
`android/`.

CI builds both shells on every push and pull request. The default CI build is
compilation-only and compiles `VITE_API_BASE_URL=https://example.invalid`, so
it cannot reach an API. To make a functional test build, run the Native app
builds workflow by hand and set `api_base_url` to a public testing or
production API address. Never put credentials or secrets in that address.
Signed release builds with store signing keys are separate and are not part
of CI. See `docs/native-builds.md` for the artifacts, SDK and Xcode versions.

- Android: open the project with `npm run cap:android` in Android Studio. The
  project targets API level 37.
- iOS: on a Mac with Xcode 26, run `npm run cap:ios`.
- When `CORS_ORIGINS` is set on the server, include the phone origins
  `capacitor://localhost` (iOS) and `https://localhost` (Android).
- `VITE_PUBLIC_WEB_URL` (optional) sets the website origin used for share
  links. When it is empty, the app uses `VITE_API_BASE_URL`, then the page
  origin.
- The support address defaults to `Mobilemaction@gmail.com`. Set
  `VITE_SUPPORT_EMAIL` at build time to bake a different address into the app.

### Store listing pages

The server also publishes plain HTML pages for app store listings:

- Privacy Policy and Terms of Use: `/privacy`
- Support: `/support`

The support address defaults to `Mobilemaction@gmail.com`. To use a different
address (for example, a secondary support email), set `SUPPORT_EMAIL` in the
server environment and `VITE_SUPPORT_EMAIL` at build time for the app. Both
pages read the same text as the in-app Privacy & Support page
(`shared/legal.ts`), which covers the opt-in beta diagnostics, crash reports,
beta feedback and retention periods. The pages need a deployed public HTTPS
host before they can be used in store listings.

### Game-start alerts

Readers can turn on **Game-start alerts** in Settings. A push alert goes out
when a followed school starts a football, men's or women's basketball, baseball
or softball game, and only after a live score feed confirms the game is in
progress. Tapping the alert opens the game and starts the radio call.

- Website alerts use Web Push and need no keys: the server creates a VAPID key
  pair on first start and keeps it in the durable SQLite store
  (`data/mobile-maction.sqlite`).
- The Android app needs a Firebase `google-services.json` in `android/app/`
  and an FCM service account on the server.
- The iPhone app needs the Push Notifications capability in Xcode and an APNs
  key on the server.

See `docs/push-alerts.md` for the steps and the server environment variables.

### Device security checks

The iPhone and Android apps run basic checks at launch for signs of a
jailbreak, root access and an attached debugger. When a check fails, the app
sends a flag to the server with the time and a random app device ID (kept in
the app's local storage; not a phone or advertising ID). When all checks pass,
nothing is sent. The website does not run these checks. A flag is a hint for
review; it does not block the app.

- `POST /api/security/flags` stores one row per failed check in the
  `security_flags` table of `data/mobile-maction.sqlite` and writes a
  `[security-flag]` line to the server log (no device ID). Flags are kept for
  up to 180 days. The same check from the same device is saved at most once
  every 24 hours, and the app does not re-send it inside that window.
- If a flag cannot be sent, the app keeps it in local storage and retries on
  the next launch or when the connection returns. Debug/development builds are
  marked and counted apart from release reports.
- `GET /api/security/flags` lists recent flags (with the device ID and build
  type) for an admin. It uses the same `IMPORT_API_KEY` (`x-import-key` or a
  Bearer token) as the import routes and stays closed in production when no key
  is set. In local development, with no key set, the list is open.
- `GET /api/status` shows counts only (`securityFlags.total`, `.devices`,
  `.lastFlagAt`, `.production`, `.debug`). Request logs never include the
  response body of `/api/security` routes.
- Expired flags are removed by a six-hour maintenance job and before each
  daily database backup; backups are kept 7 days.
- The privacy policy in `shared/legal.ts` (section 4) covers the checks, the
  flag details, the 24-hour limit, the retry queue and the backups.

See `docs/security-checks.md` for the check list, flag format, limits, the
attestation assessment and how to test the checks on Android and iOS.

### Fan blogs and standings data

- Fan blog feeds report a per-source state (`live`, `stale`, `unavailable`)
  with the last good read time, and the reader shows saved posts when a feed
  fails. Every post is saved in the `fan_blog_posts` table (newest 200 per blog
  or 12 months) with its original URL, so old links still open after a post
  leaves the RSS feed. See `docs/fan-blogs.md`.
- Standings requests return an error instead of an empty success when no
  verified table exists. Saved tables stay available during a feed outage with
  a `stale` flag and last-updated time; school pages list only the sports a
  school actually competes in. See `docs/beta-readiness.md`.

### Feedback and beta monitoring

Settings → About → Send feedback opens the reader's own email app with the app
version, platform, screen path and screen size filled in; the reader can edit
or remove any of it, and nothing is sent until they press send.

Settings → Beta Program adds:

- **Share anonymous beta diagnostics** — off by default. When on, the app sends
a random beta ID (stored only as a SHA-256 hash on the server), platform, app
version, a broad screen category and script/WebView error details. No account,
phone ID, advertising ID, full path or query string is sent. Turning it off
deletes the local beta ID. Usage rows are kept 120 days; error reports 90 days.
- **Send beta feedback** — posts a message (up to 2,000 characters) to the
server with platform, app version and screen category. It stores no email or
device ID and is kept 90 days. The email option stays for readers who want a
reply.

Admin reads use `IMPORT_API_KEY` and stay closed in production without a key:
`GET /api/beta/metrics` (DAU, 30-day MAU, D1/D7 retention, feature use, crash
and feedback counts, plus in-memory API route timings and error counts since
server start), `GET /api/beta/crashes` and `GET /api/beta/feedback`. See
`docs/beta-monitoring.md` for definitions, limits and privacy details.

Native process crashes outside the WebView are not captured; TestFlight/App
Store Connect and Play Console reports cover that gap for now.

### Public beta status

`docs/beta-readiness.md` lists each public beta priority and the final
deployment directive status. Deployment needs a hosting account; signed
TestFlight/Play builds need Apple/Google accounts and signing keys; physical
device and live-event checks need hardware and a live event. See
`docs/deployment.md`, `docs/store-compliance.md` and `docs/release-process.md`.
