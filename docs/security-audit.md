# Security and privacy audit

Date: December 30, 2026. Scope: current working tree of `main` at release
commit `c10b4e2` and the production site
`https://mobile-maction-api.onrender.com`.
The original audit below was read-only. The 2.0.2 follow-up changes are listed
first; the audit body is kept as written so the original findings stay clear.

## 2.1.1 security and API protection update (December 31, 2026)

Scope: 2.1.1 changes after code commit `b6e04b3` through the final 2.1.1
commit. Production health, push configuration and read-only smoke were
checked again; no production write or admin test was run.

### Live Activity and notification endpoint review

| Endpoint | Public? | Controls in 2.1.1 |
| --- | --- | --- |
| `GET /api/push/config` | Yes | Returns only platform readiness booleans and the public VAPID key. |
| `POST /api/push/subscribe` | Yes | Zod schema; JSON body limit 100 kB; push global limiter 60/min; platform must be configured; web endpoints must pass the HTTPS push-host allowlist; tokens 20-4096 chars; subscription cap 10,000 in the store. |
| `POST /api/push/unsubscribe` | Yes | Validated device identity; only removes the matching record. |
| `POST /api/push/test` | Yes, device-possession check | Requires an existing enabled subscription for the submitted token/endpoint, one send per 10 seconds per record, returns no token data. |
| `POST /api/live-activities/start` | Yes | Zod validation for platform, game id, activity id and optional credential; unsupported/finished/too-far games rejected; global Live Activity limiter 120/min; per-game and total caps. |
| `POST /api/live-activities/:activityId/token` | Capability-protected | New rows require the matching `x-live-activity-secret` credential (SHA-256 hash stored, timing-safe compare). Legacy rows created by older beta clients stay activity-id-only for compatibility. Token length/charset validated; token never returned. |
| `GET /api/live-activities/:activityId` | Capability-protected | Same credential check; `Cache-Control: no-store`; returns state/status only and never returns a push token, credential hash or activity credential. |
| `DELETE /api/live-activities/:activityId` and `POST /api/live-activities/:activityId/stop` | Capability-protected | Same credential check. An installation cannot stop or retoken another installation's new activity without its secret. |

The 2.1.1 client creates a 32-byte random `activitySecret`, sends it on start
and sends it in `x-live-activity-secret` on token, status and stop calls. The
server stores only the SHA-256 hash in `live_activities.activity_secret_hash`
(additive column migration). Existing 2.0.x/2.1.0 beta clients omit the
secret; their rows have a null hash and keep the previous activity-id-only
path so the beta rollout does not break them. Once those clients update or
finish, new rows use the stronger check. The activity id remains a random UUID,
so both layers are required for a new activity.

Failed native starts: the client aborts the server record with its credential,
and a scheduled maintenance pass ends any active row that still has no push
token after 30 minutes (reason `orphaned`). Tokenless rows no longer stay
active for the 12-hour idle window.

Regression coverage: `scripts/verify-live-activities.ts` checks new-row
credential protection for status, token and stop, wrong/missing secret
rejection, raw-secret non-storage, legacy-row compatibility, orphan cleanup,
sanitized status output, aggregate counters, APNs key parsing/status and the
route/client source contracts. `scripts/smoke-api.mjs` checks invalid Live
Activity and push requests; the new admin diagnostics route is checked for
403 behavior and absence of secret fields.

### APNs credential handling review

- Supported configuration: `APNS_KEY` or `APNS_KEY_FILE`, `APNS_KEY_ID`,
  `APNS_TEAM_ID`, `APNS_BUNDLE_ID`, `APNS_PRODUCTION=true` (`false` for Xcode
  sandbox builds). No private key is stored in Git, the web bundle or the app.
- `APNS_KEY` accepts real newlines or literal `\n`; file keys are read from
  `APNS_KEY_FILE`. The key is parsed with `crypto.createPrivateKey` when the
  configuration is built. A bad key is reported as a sanitized status error,
  never logged with key text.
- Provider JWTs are cached for at most 45 minutes and keyed to a hash of the
  key, Key ID and Team ID. A key/ID/team change never reuses an old JWT.
- On `ExpiredProviderToken`, `InvalidProviderToken`, `MissingProviderToken` or
  `TooManyProviderTokenUpdates`, the server clears the JWT and config cache and
  retries once with a fresh token. A changed key file is re-read on retry; a
  changed Render environment variable normally restarts the process.
- Startup logs one sanitized summary (`web/ios/android`, APNs environment, key
  validity) and never logs private keys, JWTs or full device tokens.
- The backend supports replacing APNs credentials without a new native build:
  change Render variables, confirm diagnostics, test alerts and Live Activity
  pushes, then revoke the old key in Apple Developer.
- **Owner action:** the APNs key used during 2.1.0 setup must still be treated
  as exposed and revoked after the new key passes delivery checks. No key was
  requested in chat or written to the repository.

### Operations diagnostics

`GET /api/operations/diagnostics` is admin-only. It uses `IMPORT_API_KEY`
with a constant-time compare, returns 404 in production when the key is unset,
403 for a missing/wrong key, is rate limited to 60/min and sends
`Cache-Control: no-store`. Output contains sanitized counts, timings, feed
health, push platform/APNs validity, Live Activity aggregates and the five
newest error summaries. It does not return push tokens, activity ids,
credentials, credential hashes, private keys, request bodies or database
paths. Request timing metrics now include bounded p50/p95/p99 tail samples per
route (512 samples per route, no bodies/IPs/query values).

### Dependency review (December 31, 2026)

`npm run verify:deps` and `npm audit --omit=dev` were rerun on the 2.1.1 tree:
0 critical, 5 high, 0 moderate, 0 low (full and production trees). The five
high entries are still the single accepted `domutils@3.2.2` chain through
`cheerio@1.2.0`. The registry still lists `cheerio@1.2.0` as latest and
`domutils@4.1.2` as the fixed major; forcing domutils 4 breaks HTML parsing as
documented below. The release gate remains strict: any new critical fails,
any high outside the exact allowlist fails. Inputs remain allowlisted
third-party pages, bounded by timeouts, feed caps and rate limits. No new
dependency was added for 2.1.1.

### CSP, sanitization, SSRF, CORS and retention review

- **CSP feasibility:** A strict CSP is still not set on the app shell. The
  client uses inline style attributes (Radix primitives and progress/chart
  components), blob/data URLs, YouTube frames and external news images. A
  strict `script-src 'self'` is feasible for the built bundle, but `style-src`
  currently needs `'unsafe-inline'` and media/image hosts need explicit
  entries. Recommend adding a report-only policy first after a browser
  walkthrough; this is acceptable for controlled internal beta testing and
  should be addressed before public promotion.
- **External content sanitization:** Article and fan-blog content is parsed on
  the server with cheerio from allowlisted hosts and sent as structured text
  blocks; there is no user-generated HTML rendering path. The only
  `dangerouslySetInnerHTML` use is the local chart style block in
  `client/src/components/ui/chart.tsx` with static CSS. News and media links
  are validated by allowlists and deep-link helpers before navigation.
- **SSRF:** Web Push endpoints are restricted to HTTPS known push-service
  hosts on the default port with no credentials or IP literals, checked on
  subscribe and again before send. Article imports use a URL allowlist with
  redirects rechecked. Radio proxying is limited to allowlisted hosts. No
  generic URL fetch endpoint is exposed.
- **CORS:** Fail-closed by default. `/api` allows only `CORS_ORIGINS` entries
  plus the Capacitor shell origins; arbitrary origins are not reflected.
- **Input and abuse controls:** 100 kB JSON body limit, global and per-route
  rate limits (push 60/min, Live Activities 120/min, operations diagnostics
  60/min), WebSocket connection/message/payload caps, timeouts, single-flight
  provider reads, subscription caps and activity caps. Limits are in-process
  per Render instance; edge/Cloudflare limits are recommended before a large
  public launch.
- **Sensitive data retention:** push subscriptions incl. preferences until
  unsubscribed or expired; alert delivery history 14 days; ended Live
  Activity rows 24 hours (token cleared at end); tokenless orphan rows ended
  after 30 minutes; security flags 180 days; beta usage/crash/feedback rows
  90/120 days as documented; operational errors capped at 1,000 rows; server
  request logs omit request bodies and sensitive-route response bodies.
- **Secrets:** only `.env.example` is tracked; `.gitignore` excludes env files,
  signing material, provisioning profiles and service-account JSON. Production
  values stay in Render/Codemagic/GitHub/Apple/Google. No credential appears in
  source, app bundles or this audit.

### Remaining exceptions and release distinction

| Item | Internal beta | Public launch / transfer |
| --- | --- | --- |
| Five high `domutils`/`cheerio` advisories | Accepted with allowlist, input caps and gate; no user-supplied HTML | Recheck for a patched cheerio; assess parser worker isolation |
| No strict CSP | Review before public promotion | Add report-only then enforced CSP |
| In-process rate limits / single SQLite instance | Acceptable for small beta | Use shared store/edge limits; load test on production hardware |
| Legacy Live Activity rows have no credential | Accepted for 2.0.x–2.1.0 compatibility; random UUID id only | Remove legacy acceptance after old clients retire |
| Render persistence still resets on deploy | **Owner action; treat subscriptions/Live Activity rows as at risk** | Must be fixed before external growth |
| Old APNs key not revoked yet | **Owner action** | Must be revoked after new key verification |
| No `LICENSE` file while `package.json` says MIT | Existing owner/counsel decision | Resolve before transfer |
| Physical-device push/Live Activity/signing tests | Not verified in this environment | Complete signed TestFlight + physical checklist |


## Dependency security update (December 30, 2026)

The owner approved dependency updates after the first 2.0.2 pass. `package.json`
and `package-lock.json` were updated; `npm ci` installs the audited versions.

Audit results after the update:

| Scope | Critical | High | Moderate | Low | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Production (`npm audit --omit=dev`) | 0 | 5 | 0 | 0 | 5 |
| Full tree (`npm audit`, includes dev) | 0 | 5 | 0 | 0 | 5 |

**Resolved advisories.** The previous critical and high findings were removed:

- Critical `fast-xml-parser@5.2.0` to `5.12.2` (XML entity-expansion and
  entity-encoding advisories).
- Critical `proxy-addr` and high `express`/`body-parser`/`qs`/
  `path-to-regexp`: `express` 4.21.2 to 4.22.3 pulls `proxy-addr@2.0.8`,
  `body-parser@1.20.9`, `qs@6.16.3` and `path-to-regexp@0.1.13`.
- Critical `form-data` and high `axios`/`follow-redirects`: `axios` 1.8.4 to
  1.23.0 pulls `form-data@4.0.7` and `follow-redirects@1.16.3`.
- Critical `cross-spawn`: resolved to 7.1.2.
- High `ws` 8.18.0 to 8.23.4.
- High `zod` 3.23.8 to 4.6.7, `drizzle-orm` 0.39.1 to 0.45.4 and `drizzle-zod`
  0.7.0 to 0.8.3.
- High `cheerio` 1.0.0 to 1.2.0 with exact overrides for `css-what@8.1.0` and
  the `parse5` 8.1.x chain (`parse5@8.1.1`,
  `parse5-htmlparser2-tree-adapter@8.0.2`, `parse5-parser-stream@8.1.1`).
  This cleared the `css-what` and `parse5` advisories; the `domutils` chain
  remains (below).
- High `jsdom` 26.0.0 to 31.3.0 and `@types/jsdom` 21.1.7 to 30.0.0. High
  `sharp` 0.34.1 to 0.35.6. Moderate `uuid` 11.1.0 to 14.0.3.
- Dev/build tools: `vite` 5.4.14 to 7.3.8 with `@vitejs/plugin-react` 4.3.2 to
  5.2.0 clears the critical Vite dev-server advisories and `rollup`; `postcss`
  8.4.47 to 8.5.35; `@tailwindcss/typography` 0.5.15 to 0.5.20 with
  `postcss-selector-parser` override 6.1.6; `sucrase` override 3.35.1;
  `@types/node` 20.16.11 to 24.19.5; `tsx` 4.19.1 to 4.23.18.
- `glob`/`minimatch`/`brace-expansion`/`picomatch`/`lodash`/`semver`/
  `source-map-js`/`yaml`/`undici`/`tar` and other transitive findings were
  updated by `npm audit fix` within existing ranges.

**Unused dependencies removed.** The following had no references in the
client, server, shared or script code and were removed: `@hookform/resolvers`,
`@jridgewell/trace-mapping`, `@neondatabase/serverless`, `connect-pg-simple`,
`express-session`, `framer-motion`, `memorystore`, `passport`,
`passport-local`, `react-icons`, `zod-validation-error`, and the matching
`@types/connect-pg-simple`, `@types/express-session`, `@types/passport` and
`@types/passport-local`. The unused Postgres migration CLI `drizzle-kit`,
`drizzle.config.ts` and the `db:push` script were also removed; they were the
only remaining dev advisory chain (`@esbuild-kit`/old `esbuild`) and the app
uses SQLite through `node:sqlite`, not Postgres. `drizzle-orm` and
`drizzle-zod` remain for the shared table and validation types in
`shared/schema.ts`.

### Remaining accepted findings: domutils/cheerio chain (5 high)

The five remaining high entries are one root cause: `domutils@3.2.2`, reached
through `cheerio@1.2.0`:

- `domutils@3.2.2` advisory set: GHSA-42h4-gpjh-8xhf and GHSA-67qx-9g9r-35qr
  (high), plus moderate GHSA-qx47-vpjg-465w, GHSA-f3vc-4w2g-4762,
  GHSA-5pwf-qwq7-cwxj and GHSA-pvqx-4ghw-x6gp. `npm audit` reports them on
  `domutils`, `htmlparser2`, `css-select`, `cheerio-select` and `cheerio`.
- **Why they cannot be fixed yet:** the fixed release is `domutils@4.1.2`,
  which removed `isTag` and changed its API. `cheerio@1.2.0` and
  `cheerio-select@2.1.0` (the latest npm releases on December 30, 2026) still
  use the `domutils` 3 API (`DomUtils.isTag`, `css-select` `_compileToken`).
  Forcing `domutils@4.1.2`, `htmlparser2@12` and `css-select@7` with overrides
  was tried and failed the standings and blog checks with
  `TypeError: adapter.isTag is not a function` and
  `does not provide an export named '_compileToken'`. Those overrides were
  reverted; forcing them would break HTML parsing (news articles, fan blogs,
  schedules, standings).
- **Production exposure:** the server parses external HTML with cheerio in
  `articleService`, `fanBlogService`, `schoolScheduleService`,
  `googleSheetsService` and `dataImporter`. Inputs come from allowlisted hosts
  (article/import allowlists, fixed MAC/school/fan-blog sources), not arbitrary
  HTML supplied by users. A compromised or allowlisted upstream page with
  deeply nested or very wide markup could cause CPU or stack exhaustion in the
  API process (denial of service), not data disclosure or code execution.
- **Mitigations in place:** host allowlists on article and import fetches
  (redirects rechecked), request timeouts, a 2 MB feed cap in the fan blog
  feed reader, per-route and global rate limits, one Render instance, and no
  user-supplied HTML parsing. The client does not use cheerio.
- **Review:** remove this exception when a cheerio/cheerio-select release
  supports `domutils` 4 and the audit is clean. Review date: December 30, 2026.

**Release gate added.** `npm run verify:deps`
(`scripts/verify-dependencies.mjs`) runs both audits, fails on any critical
finding and on any high finding outside the exact advisory allowlist above,
and prints moderate/low findings for review. It runs in GitHub Actions CI and
in `codemagic.yaml` before the web build. Any new advisory on this chain fails
the gate until it is reviewed and documented. The gate passed on release
commit `c10b4e2`.

## 2.0.2 remediation update

Code fixes applied after the read-only audit:

- **Push endpoint SSRF:** added `server/lib/pushEndpoint.ts`, an HTTPS
  allowlist for FCM/Google, Mozilla, Apple and Windows WNS push hosts on the
  default port with no credentials or IP literals. It is enforced on
  subscription input in `server/routes/push.ts` and again before sending in
  `server/services/pushService.ts`. Stored subscription cap lowered from 50,000
  to 10,000 in `server/services/pushStore.ts`.
- **Security headers:** `server/index.ts` disables `x-powered-by` and adds
  `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`,
  and HSTS on HTTPS requests.
- **CORS:** arbitrary-origin reflection is removed. `/api` allows only origins
  listed in `CORS_ORIGINS` plus the Capacitor shell origins. Same-origin website
  requests need no CORS header. `render.yaml` and `.env.example` comments now
  describe the fail-closed default. The allowlist permits `Content-Type`,
  `Accept`, `Authorization` and `X-Live-Activity-Secret` request headers; the
  latter is required for Live Activity token, status and stop calls from the
  phone shells. The CORS guard lives in `server/lib/cors.ts` and is covered by
  preflight and authenticated-request tests for both Capacitor origins.
- **Secrets and repository hygiene:** `.gitignore` excludes `.env`, `.env.*`
  (except `.env.example`), signing keystores, certificates, provisioning
  profiles and push service-account files.
- **Logging and error responses:** global error handling logs a sanitized error
  summary and returns a generic production message; security and beta routes
  omit body capture from request logs.
- **Privacy disclosure:** `shared/legal.ts` now discloses stored push
  subscription metadata and the 14-day alert delivery retention period.

Still open and **not** resolved by 2.0.2:

- **Dependency advisories (updated December 30, 2026).** The 41 findings from
  the first 2.0.2 pass (4 critical, 27 high, 8 moderate, 2 low) were resolved
  by the dependency update described above. No critical advisory remains. Five
  high entries in the `domutils`/`cheerio` chain remain accepted and documented
  above because no compatible patched cheerio release exists yet.
- No strict Content-Security-Policy is set on the app shell yet.
- Rate limits are in-process and therefore per Render instance; edge/Cloudflare
  rate limiting is still recommended before a large public launch.
- No `LICENSE` file exists while `package.json` declares MIT; ownership and
  content permissions still need owner/counsel review (see
  `docs/content-ownership.md`).
- Push delivery, APNs/FCM credentials and physical-device security checks are
  owner actions. Production health, app-version, public pages and read-only API
  routes passed production smoke at `c10b4e2` (39 passed, 7 admin/write checks
  skipped by design).

## Release blocker status

> Follow-up December 30, 2026: the critical dependency advisories below were
> fixed by the dependency update at the top of this file. This section keeps
> the original audit evidence. Five high `domutils`/`cheerio` entries remain
> accepted and documented above.

**At audit time, the dependency audit found critical advisories in the
production dependency tree.** The project directive says a critical security
vulnerability is a release blocker. Treat these findings as release blockers
until the packages are updated and the audit is run again:

1. `fast-xml-parser@5.2.0` — direct production dependency. Nine advisories
   include critical XML entity-expansion denial of service and entity-encoding
   bypass issues. Used on untrusted third-party XML in
   `server/services/fanBlogService.ts`, `server/services/dataImporter.ts`, and
   the client `client/src/services/podcastFeedParser.ts`.
2. `proxy-addr@2.0.7` — transitive dependency of `express@4.21.2`. Critical
   advisory GHSA-jqcg-44mw-7w3h covers IPv4-mapped IPv6 trust-subnet IP
   spoofing. The server sets `app.set("trust proxy", 1)` (`server/index.ts:13`)
   and uses client IP addresses for rate limits (`server/lib/rateLimit.ts`).
3. `form-data@4.0.2` — transitive dependency of `axios@1.8.4`. Critical
   advisories cover weak multipart boundaries and CRLF injection. The server
   uses axios for upstream requests.
4. `cross-spawn@7.0.6` — transitive build-tool dependency through
   `@capacitor/cli` and `tailwindcss`. Critical Windows command-injection
   advisories. It is not loaded by the server runtime, but it is in the install
   tree reported by `npm audit --omit=dev`.
5. `vite@5.4.14` — direct dev dependency. Critical dev-server advisories,
   including network-exposed development server remote code execution. It is
   not in the production server bundle (reported by full `npm audit`, not by
   `npm audit --omit=dev`).

`npm audit` reports available fixes for all five critical packages. Do not
release the build until dependencies are updated and the audit is clean or
each remaining critical finding is documented as non-exploitable in production.

## Dependency audit results

Commands run: `npm audit --omit=dev --json` and `npm audit --json` (npm 11.19.1,
Node 24). No fix was applied.

| Scope | Critical | High | Moderate | Low | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Production (`--omit=dev`) | 4 | 27 | 8 | 2 | 41 |
| Full tree (includes dev) | 5 | 29 | 15 | 4 | 53 |

Direct production dependencies with high or critical findings at audit time:

| Package | Installed | Severity | Main risk | Fix offered |
| --- | --- | --- | --- | --- |
| `fast-xml-parser` | 5.2.0 | Critical | XML entity-expansion DoS, bypass, builder injection | Yes |
| `axios` | 1.8.4 | High | Many SSRF, prototype-pollution, redirect and DoS advisories | Yes |
| `ws` | 8.18.0 | High | Memory-exhaustion DoS through fragments and pong buffering | Yes |
| `express` | 4.21.2 | High | Transitive `body-parser`, `qs`, `path-to-regexp`, `proxy-addr` findings | Yes |
| `cheerio` | 1.0.0 | High | Transitive `domutils`/`parse5` CPU and stack DoS on large HTML | Major upgrade offered |
| `sharp` | 0.34.1 | High | libvips/libheif/librsvg advisories | Major upgrade offered |
| `zod` | 3.23.8 | High | Memory exhaustion with oversized constrained collections | Major upgrade offered |
| `drizzle-orm` | 0.39.1 | High | Advisories in the ORM dependency | Major upgrade offered |
| `drizzle-zod` | 0.7.0 | High | Follows `zod` | Major upgrade offered |
| `jsdom` | 26.0.0 | High | `parse5` advisories | Major upgrade offered |
| `@types/jsdom` | 21.1.7 | High | `parse5` advisories (types only) | Major upgrade offered |
| `uuid` | 11.1.0 | Moderate | Dependency advisory | Yes |

Notable transitive findings in the production audit include `body-parser`,
`brace-expansion`, `cross-spawn`, `form-data`, `glob`, `lodash`, `minimatch`,
`path-to-regexp`, `picomatch`, `proxy-addr`, `qs`, `semver`, `source-map-js`,
`undici`, and `yaml`. The full audit adds dev findings in `vite`, `rollup`,
`esbuild`/`drizzle-kit`, `postcss`, and `@tailwindcss/typography`.

Unused or partly used packages increase the dependency surface:
`express-session`, `passport`, `passport-local`, `connect-pg-simple`,
`memorystore`, and their type packages have no references in server, client,
shared, or script code. `drizzle-orm` and `drizzle-zod` are only imported in
`shared/schema.ts` for table/schema types. `sharp` is used only by image
optimization scripts. `jsdom` is listed as a production dependency although
the server runtime does not import it.

## Findings and evidence

### 1. Critical dependency advisories (release blocker)

Evidence: `package.json`, `package-lock.json`, `npm audit` output;
`server/services/fanBlogService.ts:3`, `server/services/dataImporter.ts:2`,
`client/src/services/podcastFeedParser.ts:1`, `server/index.ts:13`,
`server/lib/rateLimit.ts`.

`fast-xml-parser` processes XML from outside feeds. A malicious or compromised
feed can trigger the entity-expansion advisories. `proxy-addr` affects trust in
forwarded client addresses, which the app uses for rate limits and WebSocket
connection caps. `axios` has multiple SSRF/prototype-pollution advisories even
though most calls use allowlisted or fixed hosts.

Action: upgrade `fast-xml-parser`, `express` (for `proxy-addr` and related
packages), `axios` (for `form-data`), `ws`, `zod`, and the other direct
packages with available fixes. Run `npm audit --omit=dev` and `npm audit` again.
Re-test XML feeds and WebSocket limits after the upgrades.

### 2. Web push subscription endpoint can cause server-side requests to arbitrary URLs (high)

Evidence: `server/routes/push.ts:30-34` accepts `endpoint: z.string().url()`
without an HTTPS requirement or host allowlist. `POST /api/push/subscribe` is
public and stores the record. `server/routes/push.ts:147-196` (`/api/push/test`)
and `server/services/gameStartAlerts.ts` send through
`server/services/pushService.ts:89-106` (`sendNotification` with the stored
endpoint). `server/routes/push.ts:52` allows a 10-second test cooldown and
`server/services/pushStore.ts:60` allows up to 50,000 subscriptions.

An unauthenticated caller can register a subscription with an arbitrary HTTPS
or HTTP endpoint and then trigger a test alert or wait for a game-start alert.
The server then sends a Web Push POST to that endpoint. This is a limited SSRF
and abuse path.

Action: accept only HTTPS endpoints on known push services (for example
`fcm.googleapis.com`, Apple Web Push, Mozilla, and Windows push hosts). Reject
loopback, link-local, private IP, and non-default ports. Lower the
subscription cap and rate-limits per IP. Log delivery failures without the
full endpoint. Consider requiring an existing subscription key or proof before
a test send.

### 3. Missing HTTP security headers and exposed framework header (medium)

Evidence: no `Content-Security-Policy`, `Strict-Transport-Security`,
`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, or
`Permissions-Policy` code was found in `server/`, `client/`, or `shared/`
(`helmet` is not installed). Live checks on production `/api/health` and
`/privacy` returned `x-powered-by: Express` and no security headers.

Action: disable `x-powered-by`. Add response headers at the app or proxy:
`X-Content-Type-Options: nosniff`, `Referrer-Policy`,
`Permissions-Policy`, `X-Frame-Options` or frame-ancestors in CSP, HSTS on the
HTTPS host, and a tested CSP. Set a conservative CSP for the plain `/privacy`
and `/support` pages first. Test inline styles and the API before applying a
strict CSP to the app shell.

### 4. CORS defaults to any origin with credentials (medium)

Evidence: `server/index.ts:34-68` builds `allowedOrigins` from
`CORS_ORIGINS`, always adds `capacitor://localhost` and `https://localhost`,
and treats an empty list as "allow any origin". It then reflects the caller's
origin and sets `Access-Control-Allow-Credentials: true`.
`render.yaml:41-43` leaves `CORS_ORIGINS` as `""`. The client sends
`credentials: "include"`.

Production check at audit time: a request to `/api/health` with
`Origin: https://example.invalid` returned HTTP 200 and `Vary: Origin`, but no
`Access-Control-Allow-Origin` header. Production therefore appears to have a
restricted `CORS_ORIGINS` value. The repository default is still unsafe for a
new deployment.

Impact is lower because the API has no login, session cookie, or user account.
Admin access uses a request header key, not a cookie. Still, the default sends
a credential-sharing signal to every origin.

Action: set an explicit production origin list in Render (the production web
origin plus the two Capacitor origins). Make the server fail closed for
credentialed CORS when the list is empty, or remove
`Access-Control-Allow-Credentials` because the app does not use cookies.
Limit allowed methods and headers to those actually used. Add
`x-import-key` only if browser admin access is intended.

### 5. `.env` files are not ignored by Git (medium)

Evidence: `.gitignore` ignores `/data/`, signing files, logs, and build output,
but does not list `.env` or `.env.local`. `git ls-files` shows only
`.env.example`. The `.env.example` values checked by length/pattern are
placeholders or the public support address; no VAPID keys are filled in.
`git log --all --name-only` history scan found only `.env.example` as a
sensitive-looking path. Pattern scans for private keys, AWS keys, Google API
keys, GitHub tokens, Slack tokens, and live Stripe keys found zero matches in
the current tree and across all history scanned.

Action: add `.env`, `.env.*` (except `.env.example`), and local key/secret
files to `.gitignore`. Keep using Render and Codemagic secret stores. Repeat a
secret scan before changing repository visibility.

### 6. Server error logging can include request body data (medium)

Evidence: `server/index.ts:111-127` logs `console.error("[express] unhandled
route error:", err)` and stores the error through `recordError`.
`recordError` (`server/services/errorMonitor.ts:60-105`) stores message and
stack (up to 1,500 characters) in SQLite without redaction. Express JSON parse
errors can carry a `body` property, so malformed JSON sent to a public route
can put body text in server logs. Beta and security route response bodies are
excluded from the normal request log (`server/index.ts:79-99`), which is good,
but the global error path is not redacted.

Action: log only status, route path, and a short error message. Do not log the
whole error object. Strip `err.body` and query strings. Apply
`redactBetaText`-style redaction to stored error details. Keep stack traces
out of database rows that may contain request data.

### 7. Public write routes and in-memory rate limits (medium)

Evidence: global `/api` limit is 300 requests/minute per IP
(`server/index.ts:19-27`). Route limits are 120 scores, 240 game, 60 stats/20
podcast, 3 news refresh, 60 import, 60 audio, 60 push, 30 security flags, 180
beta, and 60 scenarios per minute (`server/routes.ts:129-142`). The limiter is
an in-memory fixed window per IP (`server/lib/rateLimit.ts`). Limits reset on
restart and do not coordinate across instances (the deployment uses one
instance). Write routes store rows for 120 days (beta usage), 90 days (crash
and feedback), 180 days (security flags), or until removed (push
subscriptions, up to 50,000).

Unauthenticated public endpoints can be used to add rows. The body limit is
100 kb (`server/index.ts:14`). The beta, feedback, crash, security flag, and
push routes validate input with zod schemas and size limits, which is good.
The limits still depend on client IP, and the `proxy-addr` finding above
matters for that trust.

Action: add edge rate limiting at Cloudflare or Render. Keep per-route limits.
Use a shared store if the service is ever scaled past one instance. Consider a
small CAPTCHA or proof-of-work on feedback and crash reports if abuse is seen.
Lower the push subscription cap and clean stale subscriptions.

### 8. Privacy policy mostly matches behavior; two disclosure gaps (low)

Evidence checked: `shared/legal.ts`, `server/routes/publicPages.ts`,
`server/services/betaMonitorStore.ts`, `server/services/securityFlagStore.ts`,
`shared/beta.ts`, `shared/security.ts`, `server/lib/dbWorker.mjs`,
`server/lib/sqliteDb.ts`, `docs/store-compliance.md`.

The policy accurately describes: local storage keys, opt-in beta diagnostics
with a hashed beta ID, 120-day usage retention, 90-day crash/feedback
retention, crash-text redaction before storage (client and server use
`redactBetaText` in `shared/beta.ts:70-93`), 180-day security-flag retention,
7-day database backup rotation, removal of expired flags before backup
(`server/lib/dbWorker.mjs:144-165`), push alerts off by default, no account, no
advertising ID, no analytics or crash SDK, and YouTube's embedded player
privacy. No cookie-setting code was found in the server. The security log line
contains no device ID (`server/routes/security.ts:87-94`). Beta request logs
exclude crash, message, and feedback bodies.

Gap A: the policy says game alerts store only the push address and the school
list. The code also stores the subscription platform, Web Push keys or device
token, timestamps, a hashed subscription ID, and per-game delivery rows
(`alert_sent`, `alert_deliveries`) in SQLite (`server/services/pushStore.ts`).
The policy does not state a retention period for delivery rows.

Gap B: `docs/store-compliance.md` still has `<production-host>` placeholders
for the privacy and support URLs. That is a documentation step, not a code
privacy leak.

Action: update the privacy policy to name the alert delivery records and their
retention. Replace store-compliance placeholders with the production URL.
No policy wording covers native crash reporting because the app does not
collect native crashes; keep that statement accurate.

### 9. Positive security controls confirmed

- Admin routes use `IMPORT_API_KEY` with constant-time comparison and close in
  production when no key is set (`server/routes/importer.ts`,
  `server/routes/security.ts`, `server/routes/beta.ts`). Live checks on
  production returned 403 for `/api/security/flags`, `/api/beta/metrics`,
  `/api/beta/crashes`, and `/api/import/standings/football` without a key.
- The built frontend bundle contains none of `IMPORT_API_KEY`,
  `VAPID_PRIVATE_KEY`, `FCM_SERVICE_ACCOUNT`, `APNS_KEY_*`, or
  `SMOKE_IMPORT_KEY` (0 matching files in `dist/public`). Client code uses only
  public `VITE_API_BASE_URL`, `VITE_PUBLIC_WEB_URL`, and
  `VITE_SUPPORT_EMAIL`. Vite defines only `__APP_VERSION__`
  (`vite.config.ts`).
- URL fetches use exact-host allowlists for news articles, standings imports,
  admin imports, and audio proxy redirects (`server/lib/urlAllowlist.ts`,
  `server/routes/audio.ts`, `server/services/gameMediaService.ts`). Redirects
  are allowlisted and capped at 4, and audio upstream calls time out at 15
  seconds.
- `/api/news/article`, `/api/import`, `/api/push`, `/api/security`, and
  `/api/beta` use zod validation or strict URL checks. File paths are not
  taken from request data for storage.
- WebSocket server sets a payload cap, per-IP connection cap, connection-attempt
  window, message-rate cap, invalid-message cap, heartbeat, and idle timeout
  (`server/routes.ts:714-840`, `server/routes.ts:943-975`). Prior stress test
  measurements are recorded in `docs/stress-test-report.md`.
- Crash reports are redacted on both client and server. Security flags are
  deduplicated for 24 hours and are deleted after 180 days.
- `server/routes/publicPages.ts` escapes policy and support text before HTML
  output.
- No hardcoded private-key, cloud-key, GitHub-token, Slack-token, or live
  payment-key pattern was found in the current tree. The same pattern scan over
  all Git history returned zero matches. Only `.env.example` exists in the
  tree and history. This is a pattern-based scan, not proof that no secret can
  exist in an unusual format.
- Operational checks exist: `/api/health`, `/api/status`, persistent
  `operational_errors` (max 1,000 rows), beta metrics/summary with feed health
  and API timings, and the scheduled `.github/workflows/uptime-check.yml`
  workflow that opens or updates a GitHub issue when health, durable storage,
  or feeds fail.

### 10. Repository and ownership observations (not code vulnerabilities)

- The GitHub API reports HTTP 200 for `alexscheer90/App2point0` without
  authentication. The repository appears publicly visible. No credentials were
  found, but all code and history are readable.
- There is no `LICENSE` file in the repository root. `package.json` declares
  `"license": "MIT"`. This mismatch needs an owner decision; do not change the
  licence without approval. See `docs/content-ownership.md` for the full rights
  inventory.
- The production host is behind Cloudflare (`server: cloudflare`), and Render
  adds `x-render-origin-server: Render`. Both may keep their own standard
  access logs. The privacy policy mentions hosting-provider logs in general
  terms.

## Audit scope limits

- Production Render environment variables, secret values and dashboard access
  controls were outside this read-only audit (only public responses were
  observed).
- Cloudflare WAF, bot, TLS, and logging configuration.
- Apple Push Notification Service, Firebase Cloud Messaging, and Web Push
  delivery with real credentials and devices.
- Physical iOS and Android device security checks, keychain/localStorage
  protection, and jailbreak/root behavior.
- Dynamic penetration testing, fuzzing, or a full runtime exploit test.
- GitHub organization secrets, branch protection, and third-party app
  permissions.
- Vendor security reports or licences for ESPN, NCAA, Sidearm, YouTube,
  podcast hosts, and other upstream data providers.
- A complete binary secret scan of every historic blob; only text-pattern
  scans were run.

## Required follow-up before release

Resolved in 2.0.2 (see the top of this file): the dependency tree was updated
and re-audited; the push endpoint SSRF exposure was fixed with an HTTPS host
allowlist; security headers, an explicit CORS allowlist, `.env` ignore rules,
error-log redaction and the privacy policy update for alert delivery rows were
added.

Remaining accepted item: the five high `domutils`/`cheerio` entries documented
above. `npm run verify:deps` gates new findings in CI and Codemagic.

Recommended before a large public release: add a strict Content-Security-Policy,
put rate limiting at the edge, and complete owner/counsel review of licensing
and content permissions.

## Commands used for evidence

- `npm audit --omit=dev --json`, `npm audit --json`
- `npm ls ... --all` for dependency chains
- `git ls-files`, `git log --all --name-only` history path scan, and
  pattern-only scans for key-like strings (no secret values printed)
- Bundle name scan for private environment variable names in `dist/public`
- Read-only `curl` checks of production `/api/health`, `/privacy`, and admin
  endpoints without a key, plus an arbitrary-origin `Origin` header test
- Source review of server routes, middleware, stores, allowlists, push
  service, WebSocket setup, and privacy text
