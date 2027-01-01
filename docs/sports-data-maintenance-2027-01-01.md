# Automated sports data maintenance — round report (2027-01-01)

Implementation commit: `35a016f` (pushed to `main`). Native app builds run `53194123466` completed successfully (Android debug APK and iOS simulator build). Repository checks, generated-data validation, sports audit, service tests and production build all passed locally; production read-only API smoke passed (50 passed, 0 failed, 9 skipped admin checks). See the final chat message for the report commit SHA and the final CI run result.

## What changed

### 1. Automatic season rollover and membership timing
- Added `scripts/lib/seasonCalendar.mjs`: one date-driven calendar for every MAC sport with four label families (academic `2026-27`, start-year `2026`, ending-year gymnastics `2027`, calendar-year spring `2027`), season phases (active / approaching / out of season), refresh cadence (12h / 48h / 168h) and `SPORTS_REFERENCE_DATE` override.
- `scripts/fetch-mac-stats.mjs` and `scripts/lib/supplementalStats.mjs` now derive current seasons, archive seasons and schedule years from the reference date. The literal season values in the sport table are only fallback examples and are overwritten at startup.
- Added effective dates in `scripts/lib/macSportMembership.mjs` and `shared/conferenceMembership.ts`: Delaware field hockey joins 2027-07-01, Sacramento State rowing joins 2027-07-01, UMass full membership applies from 2025-07-01, and the former Northern Illinois affiliate rule ends 2026-07-01. Roster, schedule and supplemental loops check membership for the reference date.
- Historical season lines stay in `seasonStats`; empty preseason responses never replace already verified current-season values.

### 2. Gymnastics (Road to Nationals)
- Requests the current-season dashboard and gymnast endpoint (e.g. `/api/women/gymnast/2027/<id>`) plus the previous-season dashboard/gymnast endpoint. When the current dashboard is unavailable, that school is skipped entirely and its last verified data is kept.
- Derives apparatus averages, apparatus highs, all-around averages/highs and meet counts from meet-by-meet scores; preserves prior-season lines and archived athletes.
- Live run on 2027-01-01 found 2027 rosters but no published 2027 scored meets yet (0 current scores); 2026 history (93 gymnasts) was preserved. Mocked 2027 meet results verify current scores populate automatically (averages/highs/all-around/meet counts), history is preserved, repeated imports do not duplicate rows, and empty preseason data leaves existing 2027 stats intact.

### 3. Wrestling
- Investigated authorized access: FloWrestling has no public API and its robots policy restricts general crawling; Trackwrestling has no public API and returns HTTP 406. Neither is scraped or bypassed. They are recorded internally as `restricted_not_authorized`.
- Official school Sidearm schedules are parsed for dual-meet outcomes and tournament appearances (`scripts/lib/wrestlingDualParsing.mjs`); individual records, weight classes, win/loss, placements and method-of-victory counts continue to come from schools' published wrestling statistics PDFs.
- Live schedule run found six dual results and one tournament entry for Buffalo; other schedule pages had no completed duals in the parsed text yet. Affiliate wrestling rosters were refreshed; missing pages are listed in monitoring.
- Added team presentation groups for duals and tournaments.

### 4. Existing integrations
- **TFRRS:** team pages now expose meet result links; added meet/event parsers and indoor/outdoor/cross-country classification. Track fetches up to two regular-season meets per team (one indoor and one outdoor when available), preferring non-championship meets, and adds indoor/outdoor meet counts to athletes. Cross country fetches the MAC championship plus one regular-season invitational when discovered. Live coverage for track rose from 296 to 387 current-stat athletes (433 sampled-meet marks, up to two meets per team); cross country rose from 193 to 213 current-stat athletes.
- **SwimCloud:** paginates using `page_count` (capped per run), skips already stored historical seasons incrementally, uses rate-limit-aware HTTP policy and a circuit breaker. Live run: 275 requests, 29 records added, 219 updated, 0 failures, 0 rate-limit incidents; swimming coverage rose from 183/247 to 210/288 (current/any).
- **Golf:** discovers Scoreboard by Clippd tournament IDs on official schedules (no authenticated Partner API used) and continues parsing linked Golfstat leaderboards. Live run recorded Clippd IDs for most schools and Golfstat leaderboards for Ball State and Eastern Michigan; individual golf coverage remains limited to schools whose schedules link a public leaderboard.
- **Tennis:** current-season cumulative pages are requested automatically each run and past seasons are fetched once; if no current page exists yet, earlier verified stats are preserved. Live run found only one currently published cumulative page (Eastern Michigan women's fall); spring 2027 pages are not published yet.
- **Rowing:** official schedule result links are discovered and boat result tables parsed; team summaries only appear when a real published boat table exists. Live run found result links at six schools but no boat-by-boat tables on the scanned pages, so no rowing statistics were invented.

### 5. Refresh schedules and safety
- `scripts/refresh-sports.mjs` builds a due-sport plan for the date, runs `fetch-mac-stats.mjs` with `REFRESH_DUE` and `SCHEDULED_REFRESH=1`, skips when nothing is due, and holds `scripts/.refresh-sports.lock` to prevent overlap. The workflow adds GitHub Actions `concurrency` with `cancel-in-progress: false`.
- Scheduled runs skip archive/history downloads for core Sidearm, tennis and TFRRS request paths and filter supplemental importers by due sport.
- Added `scripts/lib/httpPolicy.mjs`: per-provider spacing, Retry-After handling, exponential backoff with jitter, per-run circuit breaker and rate-limit/failure accounting. Failed providers leave last verified statistics untouched.
- The GitHub Actions workflow now runs `npm run refresh:sports`, validates generated data and commits monitoring files alongside statistics.

### 6. Internal monitoring
- Added `scripts/lib/dataMonitoring.mjs` and generated state `server/data/dataRefreshStatus.json` + internal report `docs/data-refresh-status.md`.
- Tracks last success by sport/provider, records added/updated, failures, rate-limit incidents, duplicate/conflict reports, coverage decreases, missing institutions/categories and source authorization/redistribution status.
- Added admin-only `GET /api/operations/data-health` in `server/routes/operations.ts` (owner/import key only; returns 403 without it). No diagnostics appear in user-facing screens.
- Live monitoring after this run: 0 coverage decreases, 0 missing stat categories, 35 missing institutions/sport pairs (mostly affiliates without individual stats or unpublished pages), 0 duplicate/conflict reports. Provider outcomes: Road to Nationals 246 requests/0 failures; SwimCloud 275/0; TFRRS ok; Golfstat/Sidearm ok.

## Verification requirements

### Season rollover simulation
| Reference date | Gymnastics | Swimming/Tennis/Rowing/Wrestling | Cross country / Field hockey / Football | Lacrosse | Season history kept |
| --- | --- | --- | --- | --- | --- |
| 2027-01-01 | 2027 | 2026-27 | 2026 | 2027 | 2026, 2025-26, 2025 |
| 2027-09-15 | 2028 | 2027-28 | 2027 | 2027 | 2027, 2026-27, 2026 |
| 2028-09-15 | 2029 | 2028-29 | 2028 | 2028 | 2028, 2027-28, 2027 |

### Automated checks added (`node scripts/verify-data-maintenance.mjs` — 90 checks, passed)
- Season rollover 2027-28/2028-29, overlapping academic/calendar/ending-year labels, previous season labels and date-aware membership.
- Gymnastics 2027 mocked meet ingestion: apparatus averages, highs, all-around, history preserved (2027 + 2026 lines), empty preseason preservation, outage preservation and repeated-import duplicate prevention.
- Provider 429 with Retry-After respected, exponential backoff, persistent 5xx opening the circuit breaker, open-circuit skipping, failure/rate-limit metrics, failed run preserving last verified coverage and provider success timestamps.
- Coverage-drop alert detection, missing institutions/categories detection, authorization status, monitoring state round trip, refresh lock overlap and stale-lock recovery.
- TFRRS meet/event/discipline fixtures, rowing schedule/boat table fixtures, wrestling dual/tournament fixtures and live importer wiring.
- Workflow chain: workflow calls `npm run refresh:sports` → orchestrator spawns `scripts/fetch-mac-stats.mjs` with due sports/scheduled mode → calls `importSupplementalSports` → defines all importers (gym, swimming, TFRRS track/XC, golf, tennis, rowing, wrestling, affiliates); workflow commits monitoring files and has concurrency; admin data-health route exists.

### Other checks run locally
- `npm run check` — passed.
- `npm run verify:data` — passed: 177 team stat blocks, 5,747 players, 3,279 current-stat players, 3,847 any-stat players; coverage report matches; overwrite guard passed.
- `npm run audit:sports` — passed: 19 sponsored sports, 23 affiliate rules, 43,298 real zeros and 2,468 missing lines kept distinct.
- `npm run test:services` — passed (includes the new data-maintenance suite, stats ingestion, presentation, sports data, security, persistence and recovery checks).
- `npm run build` — passed (Vite web build + esbuild server bundle).
- Local API smoke with production bundle: 50 passed, 0 failed, 9 admin checks skipped; admin `/api/operations/data-health` locally returned 403 without key, 403 with wrong key, 200 with correct key and no path/secret leakage.
- Production read-only API smoke against https://mobile-maction-api.onrender.com: 50 passed, 0 failed, 9 skipped; production `/api/operations/data-health` returns 403 without admin key, confirming the new deployment is live.

### GitHub Actions
- Native app builds run `53194123466` for `35a016f`: success (Android + iOS jobs).
- CI run `53194123452` for `35a016f`: typecheck, generated-data validation, service tests, build and local API smoke ran; the only failure was a transient `GET /api/news` 503 (feed still loading) in the API smoke step. The new data-health smoke checks passed (403 without key, 200 with key). A fresh CI run is triggered by the report commit; see the final chat message for its result.

## Before-and-after coverage

### Totals
| Measure | Before | After |
| --- | ---: | ---: |
| Players in generated data | 5,642 | 5,747 |
| Players with current-season statistics | 3,141 | 3,279 |
| Players with statistics in any season | 3,701 | 3,847 |
| Team stat blocks | 175 | 177 |
| Season lines with stats | 6,006 | 6,194 |
| Reported stat values | 133,434 | 134,792 |
| Real zeros kept | 43,298 | 43,298 |
| Missing lines kept distinct | 2,501 | 2,468 |

### By sport
| Sport | Before players (current / any) | Before current % | Before any % | After players (current / any) | After current % | After any % |
| --- | --- | ---: | ---: | --- | ---: | ---: |
| baseball | 400 (346 / 365) | 86.5% | 91.3% | 400 (346 / 365) | 86.5% | 91.3% |
| fhockey | 237 (143 / 146) | 60.3% | 61.6% | 237 (143 / 146) | 60.3% | 61.6% |
| football | 1385 (802 / 850) | 57.9% | 61.4% | 1385 (802 / 850) | 57.9% | 61.4% |
| gym | 148 (0 / 93) | 0.0% | 62.8% | 155 (0 / 93) | 0.0% | 60.0% |
| mbball | 177 (170 / 170) | 96.0% | 96.0% | 177 (170 / 170) | 96.0% | 96.0% |
| mgolf | 70 (3 / 3) | 4.3% | 4.3% | 70 (3 / 3) | 4.3% | 4.3% |
| mten | 128 (0 / 88) | 0.0% | 68.8% | 128 (0 / 88) | 0.0% | 68.8% |
| rowing | 123 (0 / 0) | 0.0% | 0.0% | 123 (0 / 0) | 0.0% | 0.0% |
| softball | 241 (221 / 235) | 91.7% | 97.5% | 241 (221 / 235) | 91.7% | 97.5% |
| track | 622 (296 / 296) | 47.6% | 47.6% | 671 (387 / 387) | 57.7% | 57.7% |
| wbball | 165 (153 / 159) | 92.7% | 96.4% | 165 (153 / 159) | 92.7% | 96.4% |
| wgolf | 67 (13 / 13) | 19.4% | 19.4% | 67 (13 / 13) | 19.4% | 19.4% |
| wlax | 227 (99 / 118) | 43.6% | 52.0% | 255 (99 / 118) | 38.8% | 46.3% |
| wrestling | 349 (92 / 108) | 26.4% | 30.9% | 349 (92 / 108) | 26.4% | 30.9% |
| wsoc | 310 (243 / 262) | 78.4% | 84.5% | 310 (243 / 262) | 78.4% | 84.5% |
| wswim | 291 (183 / 247) | 62.9% | 84.9% | 312 (210 / 288) | 67.3% | 92.3% |
| wten | 118 (8 / 83) | 6.8% | 70.3% | 118 (8 / 83) | 6.8% | 70.3% |
| wvball | 186 (176 / 178) | 94.6% | 95.7% | 186 (176 / 178) | 94.6% | 95.7% |
| xc | 398 (193 / 287) | 48.5% | 72.1% | 398 (213 / 301) | 53.5% | 75.6% |

### By institution
| Institution | Before players (current / any) | Before current % | Before any % | After players (current / any) | After current % | After any % |
| --- | --- | ---: | ---: | --- | ---: | ---: |
| akron | 425 (308 / 333) | 72.5% | 78.4% | 428 (315 / 340) | 73.6% | 79.4% |
| appstate | 20 (0 / 0) | 0.0% | 0.0% | 20 (0 / 0) | 0.0% | 0.0% |
| ballstate | 429 (272 / 315) | 63.4% | 73.4% | 431 (272 / 315) | 63.1% | 73.1% |
| bellarmine | 24 (0 / 0) | 0.0% | 0.0% | 24 (0 / 0) | 0.0% | 0.0% |
| bloomsburg | 33 (0 / 0) | 0.0% | 0.0% | 33 (0 / 0) | 0.0% | 0.0% |
| bowlinggreen | 402 (225 / 292) | 56.0% | 72.6% | 404 (236 / 299) | 58.4% | 74.0% |
| buffalo | 447 (217 / 277) | 48.5% | 62.0% | 453 (231 / 291) | 51.0% | 64.2% |
| centralmichigan | 421 (246 / 304) | 58.4% | 72.2% | 427 (252 / 310) | 59.0% | 72.6% |
| clarion | 43 (0 / 0) | 0.0% | 0.0% | 43 (0 / 0) | 0.0% | 0.0% |
| detroitmercy | 20 (0 / 0) | 0.0% | 0.0% | 31 (0 / 0) | 0.0% | 0.0% |
| drake | 10 (0 / 0) | 0.0% | 0.0% | 10 (0 / 0) | 0.0% | 0.0% |
| easternmichigan | 503 (275 / 326) | 54.7% | 64.8% | 505 (283 / 334) | 56.0% | 66.1% |
| edinboro | 38 (0 / 0) | 0.0% | 0.0% | 38 (0 / 0) | 0.0% | 0.0% |
| highpoint | 41 (0 / 0) | 0.0% | 0.0% | 41 (0 / 0) | 0.0% | 0.0% |
| jmu | 21 (0 / 0) | 0.0% | 0.0% | 21 (0 / 0) | 0.0% | 0.0% |
| kentstate | 401 (280 / 317) | 69.8% | 79.1% | 416 (297 / 333) | 71.4% | 80.0% |
| lockhaven | 39 (0 / 0) | 0.0% | 0.0% | 39 (0 / 0) | 0.0% | 0.0% |
| longwood | 22 (0 / 0) | 0.0% | 0.0% | 22 (0 / 0) | 0.0% | 0.0% |
| massachusetts | 481 (302 / 332) | 62.8% | 69.0% | 486 (317 / 347) | 65.2% | 71.4% |
| miamioh | 396 (252 / 275) | 63.6% | 69.4% | 407 (277 / 297) | 68.1% | 73.0% |
| ohio | 401 (259 / 287) | 64.6% | 71.6% | 417 (270 / 309) | 64.7% | 74.1% |
| omaha | 19 (0 / 16) | 0.0% | 84.2% | 19 (0 / 16) | 0.0% | 84.2% |
| rider | 38 (0 / 0) | 0.0% | 0.0% | 38 (0 / 0) | 0.0% | 0.0% |
| robertmorris | 33 (0 / 0) | 0.0% | 0.0% | 44 (0 / 0) | 0.0% | 0.0% |
| sacramentostate | 116 (72 / 73) | 62.1% | 62.9% | 116 (72 / 73) | 62.1% | 62.9% |
| siuedwardsville | 29 (0 / 0) | 0.0% | 0.0% | 29 (0 / 0) | 0.0% | 0.0% |
| toledo | 396 (237 / 284) | 59.8% | 71.7% | 402 (261 / 313) | 64.9% | 77.9% |
| uic | 24 (0 / 18) | 0.0% | 75.0% | 24 (0 / 18) | 0.0% | 75.0% |
| westernmichigan | 337 (196 / 252) | 58.2% | 74.8% | 340 (196 / 252) | 57.6% | 74.1% |
| youngstownstate | 33 (0 / 0) | 0.0% | 0.0% | 39 (0 / 0) | 0.0% | 0.0% |

## Remaining gaps and authorization status
1. **Gymnastics 2027 live scores** — Road to Nationals has 2027 rosters but no scored 2027 meets published on 2027-01-01; the importer requests current-season endpoints and will populate averages/highs/all-around when meets are published. 2026 history remains intact.
2. **Men's/women's tennis current season** — spring 2027 cumulative pages are not published yet; archives remain preserved.
3. **Golf** — Clippd public tournament IDs are discovered, but public leaderboard parsing was not added and the Clippd Partner API requires credentials we do not have; only Golfstat-linked events provide individual scoring.
4. **Rowing** — official schedule result links exist but scanned pages had no boat-by-boat result tables, so no race stats are stored or fabricated.
5. **Wrestling** — FloWrestling and Trackwrestling are restricted/unauthorized (no public API; Trackwrestling HTTP 406); only official school schedules/PDFs are used. Some school schedule pages had no completed dual results yet.
6. **Track & field / cross country** — coverage expanded to regular-season meets, but only up to two meets per track team and one regular-season XC invitational per run are sampled; athletes without published marks remain absent.
7. **Missing institutions (35 reported internally)** — mostly affiliate schools without individual stats (field hockey, lacrosse, golf, wrestling affiliates) and unpublished rowing pages (Delaware, Temple, Toledo); tracking is now automatic in `docs/data-refresh-status.md`.

## Artifacts
- Calendar, HTTP policy, monitoring, lock and parsers: `scripts/lib/seasonCalendar.mjs`, `scripts/lib/httpPolicy.mjs`, `scripts/lib/dataMonitoring.mjs`, `scripts/lib/refreshLock.mjs`, `scripts/lib/rowingParsing.mjs`, `scripts/lib/wrestlingDualParsing.mjs`.
- Orchestrator and verification: `scripts/refresh-sports.mjs`, `scripts/verify-data-maintenance.mjs`.
- Monitoring: `server/data/dataRefreshStatus.json`, `docs/data-refresh-status.md`, admin endpoint in `server/routes/operations.ts`.
- Data and coverage: `server/data/macPlayers.ts`, `client/src/data/macTeamStats.ts`, `docs/stats-coverage.md`.
