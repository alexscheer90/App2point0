# Beta monitoring and feedback

Status: implemented in the app and server; opt-in and off by default. It uses
the existing Node server and SQLite database, with no third-party analytics,
crash-reporting or advertising SDK.

## 2.1.1 engagement reporting review (December 31, 2026)

No new tracker, SDK or client event was added. The admin-only
`GET /api/operations/diagnostics` response now includes an `engagement`
section that aggregates data already stored for alerts, opt-in beta diagnostics
and Live Activities. It returns only counts and totals; it never returns a
token, endpoint, install hash, activity id or per-device row. Because beta
diagnostics are opt-in, engagement and app-version adoption describe only
participating testers, not all installations.

| Measure | Source | Current status |
| --- | --- | --- |
| Participating testers, active installations, daily/weekly/monthly use, returning users | `beta_activity` (opt-in hashed install ID) via `beta` metrics and retention | Available for opted-in testers; D1/D7 retention cohorts included. |
| Notification opt-in rate and category preferences | `push_subscriptions` preferences aggregate | Available as `subscriptions.notificationsEnabled/Disabled`, `categoryOptIn` (11 categories), `legacyWithoutPreferences`. |
| Followed schools and followed games | `push_subscriptions` scope/schools aggregate | Available as distinct schools, average schools per subscription, followed game event count. |
| Notification delivery success rates | `alert_deliveries`, `notification_deliveries` status counts | Available as sent/gone/failed/skipped (and suppressed for notification events), plus per-category counts. |
| Live Activity usage | `live_activities` aggregate counts and counters | Available as active/ending/endedLast24h, tokens, failures, active games, starts/stops/token registrations and update/end counters. |
| Most frequently accessed app sections | `beta_activity` feature usage | Available as top 10 broad features for opted-in testers (hidden screens stay in `other`). |
| Crash and error reports | `beta_crashes`, `beta_feedback`, server `operational_errors` | Counts here; details in `/api/beta/crashes`, `/api/beta/feedback`, diagnostics `errors.recent` (sanitized). |
| Tester feedback | `beta_feedback` count + `/api/beta/feedback` | Available. |
| Application update adoption | `beta_activity.app_version` counts over 30 days | Available as `appVersionAdoption` for opted-in testers. |

Privacy disclosures in `shared/legal.ts` already describe push storage and
opt-in beta diagnostics; no new disclosure is required for this aggregate-only
admin view. Advertising trackers, device IDs, emails, precise location and
undisclosed collection remain excluded.

## What is collected

### 1. Opt-in beta diagnostics

Off until the reader turns on **Share anonymous beta diagnostics** in
**Settings → Beta Program**.

When on, each app install creates a random beta ID in local storage. The app
sends:

- `installId`: random beta ID (UUID-like, generated on the device);
- `platform`: `ios`, `android`, `web` or `other`;
- `appVersion`: the version string built into the app (`__APP_VERSION__`);
- `event`: `app_open` once per foreground session per UTC day, or `screen_view`
  for a broad screen category, once per category per session per UTC day;
- `feature`: one of `today`, `scores`, `standings`, `live`, `scenarios`,
  `schools`, `news`, `highlights`, `blogs`, `podcasts`, `settings`, `legal`,
  `gameday`, `media`, `legacy`, `games`, `other`.

Privacy limits:

- Only broad categories are sent. Full paths, school ids, game ids, search
  queries and share-link values are never sent.
- Intentionally hidden screens and unknown paths are grouped as `other`, so
  monitoring does not reveal them.
- The server hashes the beta ID with SHA-256 and stores only the first 32 hex
  characters. The raw beta ID is never stored.
- Foreground and background transitions are tracked from WebView
  `visibilitychange`, `pause`/`resume`, `focus`/`blur` and
  `pagehide`/`pageshow` events. Going to the background marks the session;
  coming back to the foreground starts a fresh session, sends `app_open` and
  the current screen category, and lets each category count once in the new
  session. A reader who returns several times in one UTC day still counts once
  in daily active users.
- The once-a-minute timer only checks while the document is visible. A hidden
  or backgrounded app never starts a session or sends `app_open`; hidden
  `focus`, `resume` and `pageshow` events are ignored too. Only a genuine
  visible return starts a fresh session, and duplicate foreground events do
  not send a second `app_open` or `screen_view`.
- If the app stays open past midnight UTC, or resumes on a later day, it starts
  a new session for that UTC day. It sends `app_open` and the current screen
  category again so the reader counts as active and returning on the new day.
  The timer performs this day check only while visible.
- The beta ID is not a phone ID, hardware ID, advertising ID or account.
- Turning the switch off stops new reports and deletes the local beta ID. The
  existing hashed rows expire under the retention limits below.

### 2. Opt-in script/WebView error reports

Only sent when beta diagnostics are on. Each report holds:

- `platform`, `appVersion` and `screen` (the same broad category);
- `message` (up to 500 characters);
- `stack` (up to 4,000 characters, when available).

The client listens for `window.error` and `unhandledrejection` and sends a
report. Reports hold no beta ID, device ID, account, email or full URL.
Error messages can sometimes contain text from a failing request, so both the
app and the server redact the message and stack before storage:

- URLs keep only scheme, host and path (query strings and fragments are cut);
- email addresses become `[email]`;
- `Authorization`/`Bearer` values and `password`, `secret`, `token`, `key`,
  `api_key` and similar `name=value` or `name: value` pairs are masked;
- UUIDs, IP addresses, phone numbers and long mixed letter/digit tokens are
  masked;
- the screen path is reduced to a broad category.

Reports expire after 90 days.

Limitation: this captures JavaScript errors in the web app/WebView. It does
not capture native iOS or Android process crashes that happen outside the
WebView. Full native crash reporting needs a native crash SDK or store
diagnostic data and a separate privacy review.

### 3. In-app beta feedback

**Settings → Beta Program → Send beta feedback** posts a message of up to 2,000
characters to `/api/beta/feedback`. The server also stores the platform, app
version and broad screen category. It stores no email address, account or
device ID. Feedback is user-submitted and works whether or not diagnostics are
on. Feedback expires after 90 days.

Because no contact address is collected with the form, replies are not
possible unless the reader also uses the email option in Settings. The form
asks readers not to include personal information.

### 4. Existing email feedback

The **Send feedback** button in **Settings → About** still opens the reader's
own email app with a draft to `Mobilemaction@gmail.com` (or
`VITE_SUPPORT_EMAIL`). Nothing is sent until the reader sends it from their
email app. This path is unchanged.

## Retention and storage

| Data | Table | Retention | Device or install ID |
| --- | --- | --- | --- |
| Daily usage counts | `beta_activity` | 120 days | Only a 32-character SHA-256 hash of the random beta ID |
| Crash reports | `beta_crashes` | 90 days | None |
| Beta feedback | `beta_feedback` | 90 days | None |

Expired rows are removed by a scheduled server task 90 seconds after startup
and every six hours, even when no new beta events arrive. If a cleanup run
fails (for example, because the database is busy), it retries after 15
minutes. Beta writes also check for expired rows at most every six hours.
Database backups keep the last seven copies, so deleted rows can remain in
backups for up to seven days before the copies rotate out.

Usage rows are one row per install, UTC day and feature, with a count. A second
open on the same day increments the count rather than adding a row.

## Metrics definitions

`GET /api/beta/metrics` (admin key required) returns:

- `activeToday`: unique hashed installs with any activity on the current UTC
  day.
- `monthlyActive`: unique hashed installs active in the last 30 UTC days,
  including today.
- `dailyActive`: 30 entries, oldest to newest, each with the unique install
  count for that UTC day.
- `featureUsage`: last 30 days, per feature: total events and unique installs.
- `platforms`: unique installs per platform in the last 30 days.
- `retention`: D1 and D7 summaries plus cohorts for the last 14 UTC days.
  - A cohort is the installs whose first activity in the 120-day window was on
    that day.
  - D1 counts installs active on the next UTC day; D7 counts installs active
    seven UTC days after the cohort day.
  - A rate is only reported for eligible cohorts (the measurement day has
    passed). Empty cohorts give `null`, not zero.
- `crashCount`, `feedbackCount`: rows currently stored in those tables.
- `api`: in-memory API request metrics since the server started:
  - `totalRequests`, `totalServerErrors` (5xx), `totalClientErrors` (4xx);
  - per `method` + normalized `route`: count, 5xx errors, 4xx errors, average
    and maximum duration in milliseconds.
  - Dynamic ids are normalized (`/api/games/:game`,
    `/api/schools/:school/...`), and query strings are excluded.
  - These API timings reset on restart. The durable error log (`/api/status`)
    and feed health remain in SQLite.

## Endpoints and access

| Method and path | Access | Purpose | Success |
| --- | --- | --- | --- |
| `POST /api/beta/events` | Public, rate-limited | Opt-in `app_open` / `screen_view` event | 202 `{ ok: true }` |
| `POST /api/beta/crash` | Public, rate-limited | Opt-in JavaScript error report | 202 `{ ok: true }` |
| `POST /api/beta/feedback` | Public, rate-limited | In-app beta feedback | 201 `{ ok: true, id }` |
| `GET /api/beta/metrics` | Admin key | Usage, retention, crashes/feedback counts, API metrics | 200 |
| `GET /api/beta/summary` | Admin key | One summary: engagement, errors, feedback, feed reliability and API timings | 200 |
| `GET /api/beta/crashes` | Admin key | Recent crash reports, redacted on write (default 50, max 200) | 200 `{ ok, crashes }` |
| `GET /api/beta/feedback` | Admin key | Recent feedback (default 50, max 200) | 200 `{ ok, feedback }` |

Admin access uses `IMPORT_API_KEY` as `x-import-key` or a Bearer token, in the
same timing-safe check as the security-flag list. In production, admin reads
return 404 when no key is configured and 403 for a missing or wrong key. Local
development with no key leaves admin reads open.

Example admin read (never paste a real key into a ticket or build):

```bash
curl -H "x-import-key: $IMPORT_API_KEY" \
  https://mobile-maction-api.onrender.com/api/beta/summary
```

For a readable Markdown report covering engagement, errors, feedback, feed
reliability and API timings, run:

```bash
IMPORT_API_KEY=... BETA_API_URL=https://mobile-maction-api.onrender.com npm run beta:summary
```

The script prints the report and never prints the key. Without a deployed
server, run it against a local server started with an admin key.

Invalid bodies return 400 and save nothing. Beta routes share a limit of 180
requests per minute per IP and sit behind the general API limit of 300 requests
per minute per IP. Crash and feedback bodies are capped at 100 KB by the
global JSON limit. `/api/beta/*` response bodies are excluded from request
logs; only method, path, status and duration are logged.

## Privacy policy and store forms

`shared/legal.ts` is the source for the in-app **Privacy & Support** page and
the public `/privacy` and `/support` pages. It now states:

- diagnostics are off by default;
- the beta ID is a random, hashed value, not a phone or advertising ID;
- screen categories and error details are sent only when opted in;
- feedback stores no email or device ID;
- usage rows last 120 days; crash reports and feedback last 90 days;
- turning diagnostics off deletes the local beta ID.

Apple App Privacy and Google Play Data Safety notes are in
`docs/store-compliance.md`. Those forms must be filled using the actual
release build, not copied blindly from this file.

## Checks

- `scripts/verify-services.ts` checks that:
  - active today, monthly active, daily buckets and feature counts are right;
  - D1 and D7 retention count only returning installs and only when eligible;
  - a resumed app needs a new session on a new UTC day and not on the same day,
    and a return from the background starts a new session;
  - scheduled cleanup removes expired usage, crash and feedback rows while
    keeping rows inside the retention window, and is safe to run again;
  - the raw beta ID is not stored; only a 32-character hash is saved;
  - crash reports and feedback hold no install id;
  - crash text redaction removes emails, tokens, query strings, UUIDs and IP
    addresses on the client and again on the server;
  - the readable summary formatter covers engagement, errors, feedback, feed
    reliability and API timings, including empty data;
  - request metrics group dynamic ids into one route and count 5xx errors,
    average and max duration;
  - hidden screens map to `other`.
- `scripts/smoke-api.mjs` checks invalid public bodies (400), crash write
  redaction, admin rejection (403) and admin response shapes (200) for metrics,
  crashes, feedback and the combined summary.
- `scripts/verify-beta-session.ts` is a regression test that drives the real
  client tracker with fake window/document/localStorage/fetch objects. It
  reproduces the old background timer bug: hidden timer ticks and hidden
  focus/resume/pageshow events must send nothing; a visible return sends one
  `app_open` and one `screen_view`; duplicate foreground events and visible
  timer ticks send no duplicates; a missed resume event is handled once by the
  timer when the document becomes visible again.
- `npm run check`, `npm run test:services` and `npm run build` cover the client
  hook and server route code.

## Operating notes

- Ask beta testers to turn on diagnostics in Settings if they agree. It is not
  required to use the app.
- Run `npm run beta:summary` during the beta for one readable report of
  engagement, errors, feedback, feed reliability and API timings. Use
  `/api/beta/metrics`, `/api/beta/crashes` and `/api/beta/feedback` for detail.
- The server logs `Beta retention cleanup removed N expired rows.` when the
  scheduled task deletes rows. A clean log with no message means nothing was
  expired at that run.
- Do not add a persistent identifier, email field or third-party tracker
  without updating `shared/legal.ts`, both store privacy forms, and this file.
- Native crash capture is still a known gap. Store-provided crash reports
  (TestFlight/App Store Connect and Google Play Console) are the simplest
  privacy-conscious option until a native SDK is chosen.
