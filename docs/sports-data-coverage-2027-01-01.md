# MAC sports data coverage — Priority 2 round (2027-01-01)

Implementation commit: `3a2487c` (pushed to `main`). CI run `53179050343` and Native app builds run `53179050490` (Android + iOS) both completed successfully for this commit.

## Summary

| Measure | Before | After |
| --- | ---: | ---: |
| Players in generated data | 3,721 | 5,642 |
| Players with current-season statistics | 2,453 (65.9%) | 3,141 (55.7%) |
| Players with statistics in any season | 2,639 (70.9%) | 3,701 (65.6%) |
| Team stat blocks | 124 | 175 |
| Sports with individual statistics | 14 | 18 |
| Sports with rosters/players | 14 | 19 |
| Historical season lines kept | — | 1,984 players |
| Reported real zeros / missing lines kept separate | — | 43,298 / 2,501 |

The percentage dip is expected: this round added full rosters for six sports and for affiliate members that previously had no player rows. Absolute statistical coverage rose by 688 current-season players and 1,062 players with statistics in any season. Every sport the MAC sponsors now has player/roster coverage; rowing is the only sport with no individual statistics because no reliable published race-result feed exists.

## Coverage by sport and institution

### Coverage by sport

| Sport | Before players (current / any) | Before current % | Before any % | After players (current / any) | After current % | After any % |
| --- | --- | ---: | ---: | --- | ---: | ---: |
| Baseball | 400 (346 / 365) | 86.5% | 91.3% | 400 (346 / 365) | 86.5% | 91.3% |
| Field Hockey | 150 (143 / 146) | 95.3% | 97.3% | 237 (143 / 146) | 60.3% | 61.6% |
| Football | 1385 (802 / 850) | 57.9% | 61.4% | 1385 (802 / 850) | 57.9% | 61.4% |
| Gymnastics | 120 (0 / 0) | 0.0% | 0.0% | 148 (0 / 93) | 0.0% | 62.8% |
| Men's Basketball | 177 (170 / 170) | 96.0% | 96.0% | 177 (170 / 170) | 96.0% | 96.0% |
| Men's Golf | 0 (0 / 0) | — | — | 70 (3 / 3) | 4.3% | 4.3% |
| Men's Tennis | 35 (0 / 14) | 0.0% | 40.0% | 128 (0 / 88) | 0.0% | 68.8% |
| Women's Rowing | 0 (0 / 0) | — | — | 123 (0 / 0) | 0.0% | 0.0% |
| Softball | 241 (221 / 235) | 91.7% | 97.5% | 241 (221 / 235) | 91.7% | 97.5% |
| Track & Field | 0 (0 / 0) | — | — | 622 (296 / 296) | 47.6% | 47.6% |
| Women's Basketball | 165 (153 / 159) | 92.7% | 96.4% | 165 (153 / 159) | 92.7% | 96.4% |
| Women's Golf | 0 (0 / 0) | — | — | 67 (13 / 13) | 19.4% | 19.4% |
| Women's Lacrosse | 141 (99 / 118) | 70.2% | 83.7% | 227 (99 / 118) | 43.6% | 52.0% |
| Wrestling | 129 (92 / 108) | 71.3% | 83.7% | 349 (92 / 108) | 26.4% | 30.9% |
| Women's Soccer | 310 (243 / 262) | 78.4% | 84.5% | 310 (243 / 262) | 78.4% | 84.5% |
| Women's Swimming & Diving | 212 (0 / 0) | 0.0% | 0.0% | 291 (183 / 247) | 62.9% | 84.9% |
| Women's Tennis | 70 (8 / 34) | 11.4% | 48.6% | 118 (8 / 83) | 6.8% | 70.3% |
| Women's Volleyball | 186 (176 / 178) | 94.6% | 95.7% | 186 (176 / 178) | 94.6% | 95.7% |
| Cross Country | 0 (0 / 0) | — | — | 398 (193 / 287) | 48.5% | 72.1% |

### Coverage by institution

| Institution | Before players (current / any) | Before current % | Before any % | After players (current / any) | After current % | After any % |
| --- | --- | ---: | ---: | --- | ---: | ---: |
| Akron | 301 (219 / 229) | 72.8% | 76.1% | 425 (308 / 333) | 72.5% | 78.4% |
| App State | 0 (0 / 0) | — | — | 20 (0 / 0) | 0.0% | 0.0% |
| Ball State | 336 (200 / 208) | 59.5% | 61.9% | 429 (272 / 315) | 63.4% | 73.4% |
| Bellarmine | 0 (0 / 0) | — | — | 24 (0 / 0) | 0.0% | 0.0% |
| Bloomsburg | 0 (0 / 0) | — | — | 33 (0 / 0) | 0.0% | 0.0% |
| Bowling Green | 294 (155 / 182) | 52.7% | 61.9% | 402 (225 / 292) | 56.0% | 72.6% |
| Buffalo | 286 (172 / 183) | 60.1% | 64.0% | 447 (217 / 277) | 48.5% | 62.0% |
| Central Michigan | 319 (202 / 235) | 63.3% | 73.7% | 421 (246 / 304) | 58.4% | 72.2% |
| Clarion | 0 (0 / 0) | — | — | 43 (0 / 0) | 0.0% | 0.0% |
| Detroit Mercy | 0 (0 / 0) | — | — | 20 (0 / 0) | 0.0% | 0.0% |
| Drake | 0 (0 / 0) | — | — | 10 (0 / 0) | 0.0% | 0.0% |
| Eastern Michigan | 292 (179 / 188) | 61.3% | 64.4% | 503 (275 / 326) | 54.7% | 64.8% |
| Edinboro | 0 (0 / 0) | — | — | 38 (0 / 0) | 0.0% | 0.0% |
| High Point | 0 (0 / 0) | — | — | 41 (0 / 0) | 0.0% | 0.0% |
| James Madison | 0 (0 / 0) | — | — | 21 (0 / 0) | 0.0% | 0.0% |
| Kent State | 351 (268 / 279) | 76.4% | 79.5% | 401 (280 / 317) | 69.8% | 79.1% |
| Lock Haven | 0 (0 / 0) | — | — | 39 (0 / 0) | 0.0% | 0.0% |
| Longwood | 0 (0 / 0) | — | — | 22 (0 / 0) | 0.0% | 0.0% |
| Massachusetts | 308 (224 / 240) | 72.7% | 77.9% | 481 (302 / 332) | 62.8% | 69.0% |
| Miami (OH) | 282 (210 / 217) | 74.5% | 77.0% | 396 (252 / 275) | 63.6% | 69.4% |
| Ohio | 294 (182 / 200) | 61.9% | 68.0% | 401 (259 / 287) | 64.6% | 71.6% |
| Omaha | 0 (0 / 0) | — | — | 19 (0 / 16) | 0.0% | 84.2% |
| Rider | 0 (0 / 0) | — | — | 38 (0 / 0) | 0.0% | 0.0% |
| Robert Morris | 0 (0 / 0) | — | — | 33 (0 / 0) | 0.0% | 0.0% |
| Sacramento State | 116 (72 / 73) | 62.1% | 62.9% | 116 (72 / 73) | 62.1% | 62.9% |
| SIUE | 0 (0 / 0) | — | — | 29 (0 / 0) | 0.0% | 0.0% |
| Toledo | 278 (191 / 213) | 68.7% | 76.6% | 396 (237 / 284) | 59.8% | 71.7% |
| UIC | 0 (0 / 0) | — | — | 24 (0 / 18) | 0.0% | 75.0% |
| Western Michigan | 264 (179 / 192) | 67.8% | 72.7% | 337 (196 / 252) | 58.2% | 74.8% |
| Youngstown State | 0 (0 / 0) | — | — | 33 (0 / 0) | 0.0% | 0.0% |

## Sport-specific ingestion and presentation

- **Women's swimming & diving (SwimCloud JSON API):** individual events, 1-meter/3-meter diving and all five relays; current 2026-27 plus 2025-26 history. Stats show as event groups (Freestyle, Backstroke, Breaststroke, Butterfly & IM, Diving) with swim times formatted `m:ss.ss`. Relays appear on team stat blocks. 291 players (183 current / 247 any).
- **Gymnastics (Road to Nationals API):** 2027 rosters for all six programs; 2026 meet-by-meet scores summarized to apparatus and all-around averages/highs, plus 2026 team average/high/rank blocks. 148 players (93 with 2026 scores preserved as history). No 2027 scores exist yet; the first 2027 meets are Jan 8–15, 2027, so current scoring stats are intentionally absent until the source publishes them.
- **Track & field (TFRRS):** current 2026-27 rosters and top-qualifier marks for the 12 full-member schools that publish team pages; 622 athletes, 296 with marks. Events are grouped into Track Events, Field Events and Combined Events; times format `m:ss.ss`, field marks add `m`, combined events add `pts`.
- **Cross country (TFRRS):** 2026 and 2025 MAC championship team and individual results plus team rosters. 398 athletes, 193 with 2026 marks and 287 with any season marks; team blocks store men's 8K and women's 6K place, score, total time and average time by season.
- **Men's and women's golf (school schedules + Golfstat):** 70 men's and 67 women's players; team tournament counts, best finish, wins and top-five finishes parsed from school schedule results. Individual scoring averages/low rounds/round counts imported from Golfstat leaderboards where the school schedule links them.
- **Men's and women's tennis (school cumulative pages):** 31 cumulative-stat pages and 262 player-season matches across current and archive seasons. Singles/Doubles groups remain sport-specific. 128 men's and 118 women's players.
- **Women's rowing:** 123 roster athletes across the schools with readable roster pages; no race/boat time statistics are fabricated.
- **Affiliates:** 463 roster rows added across field hockey (App State, Bellarmine, JMU, Longwood), wrestling (Bloomsburg, Clarion, Edinboro, Lock Haven, Rider, SIUE), lacrosse (Detroit Mercy, Robert Morris, Youngstown State), men's tennis (Drake, Omaha, UIC) and rowing (High Point). Sacramento State football remains covered from the previous round. Membership dates and sport sponsorship are enforced by the existing shared rules and validation.
- **Standings:** no leader or rank is shown before the first conference contest; tied conference percentages share `T1`-style ranks while preserving the MAC's published tie-breaker order; all-sports view shows tied leaders and suppresses pre-play leaders; champion banners stay separate from regular-season tables; nonconference MAC-vs-MAC games never alter conference records.
- **User experience:** game-day theme unchanged; empty stat areas say “Statistics not yet available.”; team cards and player cards show last-updated timestamps; no internal diagnostics are shown to users.

## Repaired and added sources

- TFRRS team URL mapping includes Buffalo and UMass-Amherst (outside the Great Lakes league page), MAC championship result URLs for 2026 and 2025, and eligibility-year normalization (`FR-1` → `FR`, `RS/UNA` dropped).
- Ohio short Sidearm slugs (`mgolf`, `wgolf`, `rowing`) added to path overrides; golf schedule fetching now uses them.
- Affiliate athletics hosts verified/fixed: Bellarmine (`athletics.bellarmine.edu`), Detroit Mercy (`detroittitans.com`), Omaha (`omahamavs.com`), Bloomsburg/Lock Haven redirect hosts, plus all field hockey, wrestling, lacrosse and tennis affiliate hosts.
- SwimCloud API client has retries and a circuit breaker so a rate-limited response keeps previously verified swimming data instead of overwriting it.
- Tennis archive importer now reads 2026-27 through 2023-24 pages and matches rows by Sidearm bio id before name.
- Golfstat leaderboards parsed for Ball State men's and women's events; school schedule parser handles both Nuxt and legacy templates.
- New data-quality coverage floor and sport-name mappings for all 19 sports and 20 affiliate institutions.

## Remaining gaps and causes

1. **Gymnastics 2027 scores** — no meet has been held yet (season starts Jan 8–15, 2027). Current team averages/ranks and 2027 player scores are not available; 2026 history is complete for 93 gymnasts and six team blocks.
2. **Men's tennis current season** — spring 2027 dual matches have not started; schools publish no 2026-27 cumulative stats yet. Archive seasons (2025-26 down to 2023-24) cover 88 players (68.8%). Women's tennis has EMU fall 2026-27 stats only; Ball State, Miami (OH) and Ohio have no cumulative page for any season.
3. **Golf individual scoring** — only events linked to Golfstat expose player leaderboards. Ball State is the only MAC school currently linked (men's: 3 golfers; women's: 13 golfers). Other schools publish team-only schedule results, so their team event summaries are imported while individual scoring averages remain absent.
4. **Track & field coverage (296 of 622 athletes)** — TFRRS top-qualifier pages only list athletes with qualifying marks; several team pages currently have no posted 2027 indoor roster or marks in the first weeks of the season. No marks are invented for those athletes.
5. **Cross country coverage** — individual results come from the MAC championship meets plus rosters; regular-season multi-team meet results are not parsed, so athletes who did not run the championship have no times.
6. **Rowing race results** — school rowing schedule pages are JavaScript/Nuxt pages without published boat-by-boat finishing times, and no accessible conference race-result feed exists. Rosters are imported for the schools with readable pages; Temple and Delaware roster pages render empty. No times or boat classifications are invented. 123 players have zero stats.
7. **Swimming partial data** — SwimCloud returned HTTP 429 rate limits during the long refresh; partial coverage remains for Miami (OH), Ohio, Toledo and some relay events (291 players total; 183 current). The importer keeps existing verified stats and retries on the next refresh.
8. **Affiliate statistics** — 463 affiliate roster rows are present, but cumulative stats for affiliate field hockey, wrestling, lacrosse and tennis programs were not imported in this supplemental run. The updated main fetch script (`npm run fetch:stats`) imports their Sidearm rosters/stats on the next full run; the full run was not completed in the sandbox because of runtime limits.
9. **Production API** — read-only smoke results are reported below. Render admin diagnostics/backups were not verified because no admin credentials are available, and no Render plan changes were made.

## Automated validation and regression results

- `npm run check` — passed.
- `npm run verify:data` — passed: 175 team blocks, 5,642 players, 3,141 current-season stats, 3,701 any-season stats; overwrite guard passed; coverage report matches.
- `npm run audit:sports` — passed: 19 sponsored sports, 23 affiliate rules, strict standings parser, valid school/sport associations, 43,298 real zeros vs 2,501 missing lines kept distinct, standings tie/no-play checks passed.
- `npm run test:services` — passed (all service, standings, sports-data, live-score, roster, ingestion, presentation, security, persistence and recovery checks).
- `npm run build` — passed (Vite web build + esbuild server bundle).
- Replaced the old test that required gymnastics, men's tennis and women's swimming to have zero coverage. New guards require non-revenue rosters/stats, current or archive coverage by sport, preserved 2026 gymnastics / 2025-26 swimming / 2025 cross country history, no fabricated rowing stats, tied-rank/no-leader standings behavior, SwimCloud/gymnastics/golf parser fixtures, missing-vs-zero behavior, duplicate/conflict rejection and overwrite prevention.
- Additional validation: generated-data floor raised to 160 team blocks, 4,800 players, 2,900 current-stat players, 3,400 any-stat players and 17 stat sports; roster check now treats uniform numbers as required only for jersey sports.

## Production API smoke test

`SMOKE_READ_ONLY=1 SMOKE_BASE_URL=https://mobile-maction-api.onrender.com node scripts/smoke-api.mjs`:

Result: **Passed: 50, Failed: 0, Skipped: 8** (the 8 skipped checks are admin import/diagnostics/beta write routes disabled by `SMOKE_READ_ONLY=1`). Public routes checked include health, schools, sports, standings, players/team stats, games, news, scenarios, live scores, security flags validation and static assets.

The first smoke attempt hit a Render cold start (health 502, app-version timeout, news 503). A later health check returned HTTP 200 and the rerun passed all 50 read-only checks with 0 failures. No production writes were made.

## Android and iOS compilation

- GitHub Actions **CI** run `53179050343` — **success** (includes verify:data, typecheck, service checks, production build and local API smoke).
- GitHub Actions **Native app builds** run `53179050490` — **success**; jobs: `android` success (debug APK), `ios` success (simulator build).
- Codemagic: `codemagic.yaml` is unchanged and ready for the next signed beta build. It requires the existing App Store Connect integration named “Mobile MACtion”, the Apple Distribution certificate and App Store profiles for `CSC-POD.MAC-APP-Like-ESPN` and its Live Activity widget, and the `production` environment group with `VITE_API_BASE_URL=https://mobile-maction-api.onrender.com`. No secrets are stored in the repository; no Codemagic build was run from this environment.

## Artifacts

- Generated data: `server/data/macPlayers.ts`, `client/src/data/macTeamStats.ts`.
- Coverage report: `docs/stats-coverage.md`.
- Importers: `scripts/lib/swimcloudParsing.mjs`, `scripts/lib/gymnasticsParsing.mjs`, `scripts/lib/tfrrsParsing.mjs`, `scripts/lib/golfParsing.mjs`, `scripts/lib/supplementalStats.mjs`.
- Refreshed main fetch script: `scripts/fetch-mac-stats.mjs` (calls the supplemental importers); supplemental-only refresh helper: `scripts/fetch-mac-supplemental.mjs`.
- Standings helper: `shared/standingsDisplay.ts`.
