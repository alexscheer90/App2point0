# Sports data integrity report — 2027-01-01

Scope: Priority 2, MAC sports data accuracy, completeness and consistency across
schedules/results, standings, team and player statistics, #MSCnarios, and
internal automated checks. The product theme, navigation and loading states were
not changed. No sports data was fabricated to fill a gap.

Verified against official MAC sources on January 1, 2027: the MAC sports
sponsorship page, the 14 official standings/championship tables, the official
football and basketball tiebreaker pages, the 2027 basketball tournament format
announcement, the MAC composite calendar RSS feed, and school schedule pages.

## Executive summary

| Area | Before | After |
| --- | --- | --- |
| Sponsored sports in app | 19 (included men's swimming, no rowing) | 19: men's swimming removed, rowing added |
| Membership rules | All 12 full members treated as members of every sport | Sport-specific sponsorship map, 23 affiliate rules with dates, Northern Illinois former-member dates |
| Official standings | Fake 0-0 for missing records/columns; fake East/West divisions; every table labelled current season | Strict parser; official season per table; no fake divisions; 14/14 sports parsed, 143 rows validated |
| Standings rows | 139 (Northern Illinois silently filtered out of 2026 history) | 143 (4 historical Northern Illinois rows retained) |
| Roster-only invalid rows | 3,754 players | 3,721 players; 33 invalid rows removed, 0 stat-bearing rows removed |
| Player current-season coverage | 2,453 / 3,754 (65.3%) | 2,453 / 3,721 (65.9%) |
| Player any-season coverage | 2,639 / 3,754 (70.3%) | 2,639 / 3,721 (70.9%) |
| Stat-bearing season lines / values / zeros | 4,688 / 126,949 / 43,059 | 4,688 / 126,949 / 43,059 (all preserved) |
| Live MAC calendar import | 695 events including 13 self-match placeholders | 682 valid events, 0 detected data issues |
| #MSCnarios live schedule check | — | 52 football, 132 men's basketball, 108 women's basketball games; 0 mismatches, 0 conflicts |
| Automated integrity check | Not present | `npm run audit:sports` added to `test:services` and CI |

The percentages above rise only because 33 invalid roster-only rows left the
denominator. No player statistics were added or removed.

## Corrections completed

1. **Sports inventory.** Removed men's swimming & diving (`mswim`), which the
   MAC no longer sponsors (last championship in 2024). Added rowing (`rowing`)
   with the official championship page `https://getsomemaction.com/index.aspx?path=wrow`,
   standings support and championship-only handling. Corrected the cross
   country official URL path.
2. **Membership model.** `shared/conferenceMembership.ts` now maps each of the
   19 current MAC sports to its full-member sponsors, affiliate members and
   historical members. It includes 23 affiliate rules, including future
   memberships for Delaware field hockey and Sacramento State rowing on
   2027-07-01. Northern Illinois is kept in 2026 spring standings as a former
   member and excluded from current membership. A JavaScript mirror in
   `scripts/lib/macSportMembership.mjs` keeps data scripts in sync, with a test
   that both maps are equal.
3. **Standings parser and display.** `server/services/googleSheetsService.ts`
   throws when a table, required column, or conference/overall record is
   missing or a placeholder dash is found. It reads the official season from
   the page title, filters rows with season-aware membership, keeps historical
   Northern Illinois rows, sorts stably, and never fills missing values with
   zero. `StandingsTable` no longer shows fake East/West divisions, and
   `StandingsPage` labels each table with its official season.
4. **Roster associations.** Removed 33 generated rows with no statistics:
   24 Eastern Michigan wrestling rows from a 2017-18 roster page (Eastern
   Michigan is not a MAC wrestling member) and 9 Akron women's tennis rows
   (Akron is not a MAC women's tennis member). Both `fetch-mac-stats.mjs` and
   `generatedDataValidation.mjs` now enforce sport-specific membership, so a
   future refresh cannot recreate these rows.
5. **Schedules and results.** The MAC calendar importer now drops malformed
   self-match placeholders (13 team-event rows such as "Akron vs Akron") and
   normalizes sport ids to the app ids (`gym`, `wten`, `xc`, `fhockey`, `wlax`,
   `wsoc`, `wvball`). Rowing aliases, school slugs and affiliate schedule sites
   were added. Conflicts from school sites or providers remain flagged rather
   than silently choosing a result.
6. **Data quality checks.** Added `shared/sportsDataQuality.ts` with
   `findGameDataIssues` and `compareStandingsWithResults`, plus
   `scripts/verify-sports-data.ts` and `npm run audit:sports`. The check covers
   missing/duplicate games, same-team and invalid scores, ties in no-tie sports,
   provider result conflicts, wrong school/sport associations, missing stats,
   zero-versus-missing values, standings-versus-results mismatches, season-aware
   membership, and parser strictness. It runs inside the existing test chain
   and writes nothing public.

## Verified standings snapshot

All 14 sports with MAC standings returned a parseable table. Every row passed
season-aware membership validation. The four 2026 spring-sport rows for former
member Northern Illinois are intentional history. Gymnastics 2027 is 0-0
because the season has not started.

| Sport | Official season | Rows | Status / limit |
| --- | --- | ---: | --- |
| Baseball | 2026 | 12 | Last completed season; 2027 season not yet posted |
| Men's Basketball | 2026-27 | 12 | Current, early conference slate |
| Women's Basketball | 2026-27 | 12 | Current, early conference slate |
| Field Hockey | 2026 | 10 | Completed season |
| Football | 2026 | 13 | Completed season, includes Sacramento State |
| Gymnastics | 2027 | 6 | Current, all 0-0 before competition |
| Women's Lacrosse | 2026 | 8 | Completed season |
| Women's Soccer | 2026 | 12 | Completed season |
| Softball | 2026 | 12 | Last completed season; 2027 season not yet posted |
| Women's Swimming & Diving | 2026-27 | 9 | Current |
| Men's Tennis | 2026 | 6 | Official page still last season; missing new affiliates Drake and Omaha |
| Women's Tennis | 2026 | 9 | Last completed season; 2027 season not yet posted |
| Women's Volleyball | 2026 | 11 | Completed season |
| Wrestling | 2026-27 | 11 | Current, includes affiliates |

Championship-only sports without a standings table: cross country, men's golf,
women's golf, track & field, and rowing.

## Coverage by school

`Stat groups` counts school/sport groups in `server/data/macPlayers.ts`.
`Team blocks` counts entries in `client/src/data/macTeamStats.ts`. Standings
and schedule coverage are described in the category table below.

| School | Type | Stat groups | Players | Current stats | Any stats | Team blocks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Akron | Full member | 9 | 301 | 219 (72.8%) | 229 (76.1%) | 9 |
| Ball State | Full member | 12 | 336 | 200 (59.5%) | 208 (61.9%) | 12 |
| Bowling Green | Full member | 10 | 294 | 155 (52.7%) | 182 (61.9%) | 10 |
| Buffalo | Full member | 10 | 286 | 172 (60.1%) | 183 (64.0%) | 10 |
| Central Michigan | Full member | 11 | 319 | 202 (63.3%) | 235 (73.7%) | 11 |
| Eastern Michigan | Full member | 10 | 292 | 179 (61.3%) | 188 (64.4%) | 10 |
| Kent State | Full member | 11 | 351 | 268 (76.4%) | 279 (79.5%) | 11 |
| Massachusetts | Full member | 10 | 308 | 224 (72.7%) | 240 (77.9%) | 10 |
| Miami (OH) | Full member | 9 | 282 | 210 (74.5%) | 217 (77.0%) | 10 |
| Ohio | Full member | 9 | 294 | 182 (61.9%) | 200 (68.0%) | 10 |
| Sacramento State | Affiliate (football) | 1 | 116 | 72 (62.1%) | 73 (62.9%) | 1 |
| Toledo | Full member | 10 | 278 | 191 (68.7%) | 213 (76.6%) | 10 |
| Western Michigan | Full member | 10 | 264 | 179 (67.8%) | 192 (72.7%) | 10 |

The other 20 affiliate schools have no generated player or team statistics.
They appear in standings and/or scheduled opponents where their sport applies.

## Coverage by sport

The 14 sports below have generated player and team data. The 5
championship-only sports (cross country, men's golf, women's golf, track &
field, rowing) have 0 generated player/team stat groups.

| Sport | Players | Current | Any | Current % | Any % | Team blocks | Full / affiliate rules |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Baseball | 400 | 346 | 365 | 86.5% | 91.2% | 11 | 11 / 0 |
| Field Hockey | 150 | 143 | 146 | 95.3% | 97.3% | 6 | 6 / 5 (1 future) |
| Football | 1,385 | 802 | 850 | 57.9% | 61.4% | 13 | 12 / 1 |
| Gymnastics | 120 | 0 | 0 | 0.0% | 0.0% | 6 | 6 / 0 |
| Men's Basketball | 177 | 170 | 170 | 96.0% | 96.0% | 12 | 12 / 0 |
| Men's Tennis | 35 | 0 | 14 | 0.0% | 40.0% | 4 | 4 / 3 |
| Softball | 241 | 221 | 235 | 91.7% | 97.5% | 11 | 11 / 0 |
| Women's Basketball | 165 | 153 | 159 | 92.7% | 96.4% | 12 | 12 / 0 |
| Women's Lacrosse | 141 | 99 | 118 | 70.2% | 83.7% | 5 | 5 / 3 |
| Wrestling | 129 | 92 | 108 | 71.3% | 83.7% | 4 | 4 / 7 |
| Women's Soccer | 310 | 243 | 262 | 78.4% | 84.5% | 12 | 12 / 0 |
| Women's Swimming & Diving | 212 | 0 | 0 | 0.0% | 0.0% | 9 | 9 / 0 |
| Women's Tennis | 70 | 8 | 34 | 11.4% | 48.6% | 8 | 8 / 0 |
| Women's Volleyball | 186 | 176 | 178 | 94.6% | 95.7% | 11 | 11 / 0 |

Championship-only sports: cross country (12 full members), men's golf (8),
women's golf (9), track & field (12), rowing (3 full members, 3 current
affiliates and Sacramento State from 2027-07-01). They have official sport
pages and championship information; they have no generated standings, team or
player statistics.

## Coverage by category

| Category | Verified coverage | Remaining limit |
| --- | --- | --- |
| Sports inventory and membership | 19/19 sports; 12 full members; 23 affiliate rules; 1 former-member rule | Future memberships start on scheduled dates |
| Official standings | 14/14 sports parsed and membership-validated; 143 rows | Spring pages still show 2026; men's tennis page is stale and lacks Drake/Omaha |
| Schedules and results | Live MAC calendar: 682 valid events, 8 sports, 0 quality issues; 292 football/basketball games cross-checked with standings, 0 mismatches | MAC calendar feed has no baseball, softball, men's tennis, track or rowing in the current window; many non-MAC opponent names have no school id; rowing school pages vary (5 of 6 returned events, Temple 0) |
| Team statistics | 124 blocks: 14 sports, 13 schools; 123/123 full-member blocks plus Sacramento State football | 17 affiliate team slots missing (field hockey 4, women's lacrosse 3, men's tennis 3, wrestling 7); 5 championship-only sports have no team blocks |
| Player statistics | 3,721 players; 2,453 current (65.9%); 2,639 any (70.9%); 14 sports; 122 school-sport groups; 4,688/5,956 season lines with stats; 126,949 values; 43,059 real zeros kept | 1,082 players with no stats (29.1%); 1,268 player-season lines missing stats; gymnastics, women's swimming and men's tennis have no current-season stats; women's tennis has 8; 5 championship-only sports and 20 affiliates have no generated player stats |
| #MSCnarios | Football, men's basketball, women's basketball; official rules verified; live schedules verified: 52 + 132 + 108 games, 0 mismatches/conflicts | Other sports have no #MSCnarios rules; unresolved tiebreakers stay unresolved and never assign a berth |

## Discrepancies found and outcomes

| Finding | Outcome |
| --- | --- |
| Men's swimming was still listed although the MAC no longer sponsors it; rowing was missing | Replaced `mswim` with `rowing`; 19 current sports match the app's combined cross country/track model |
| Full members were treated as sponsoring every sport, producing impossible rows/expectations (for example Eastern Michigan wrestling and Akron women's tennis) | Added sport-specific sponsorship map and dates; 33 invalid roster-only rows removed; scripts now reject invalid associations |
| Standings parser turned blank records, missing columns and dashes into 0-0 | Parser now throws instead of substituting zeroes; strict checks cover these cases |
| StandingsTable invented East/West divisions and StandingsPage called every table the current season | Fake divisions removed; each table uses its official season label |
| Northern Illinois disappeared from 2026 spring standings, even though it competed in those seasons | Former-member handling keeps four 2026 rows and labels the season |
| MAC calendar imported 13 self-match placeholders and used non-app sport ids | Self-matches skipped; sport ids normalized; 682 events pass all checks |
| Men's tennis official page is still the 2026 table and lacks new affiliates Drake and Omaha | Left as an explicit provider limitation with the 2026 season label; no rows invented |
| Rowing had no schedule or championship support | Added rowing sport, school slugs and affiliate sites; official championship page used |

## Automated checks and results

- `npm run check` (`tsc`): passed.
- `npm run audit:sports`: passed (19 sponsored sports, 23 affiliate rules, strict
  parser, 3,721 players and 124 team blocks with valid associations, 2,453 with
  current-season stats, 4,688 stat-bearing season lines, 43,059 real zeros and
  1,268 missing lines kept distinct).
- `npx tsx scripts/verify-scenarios.ts`: passed, including two-team and
  three/four/five-team tiebreakers, Step III elimination with restart, unresolved
  Step V tiebreakers, split seeds, and the 2027 basketball format.
- Live checks on January 1, 2027:
  - 14/14 official standings parsed strictly; 143 membership-valid rows.
  - MAC calendar RSS: 695 raw events -> 682 valid events, 0 issues after
    dropping 13 self-matches.
  - #MSCnarios schedules vs official standings: football 52 games, men's
    basketball 132, women's basketball 108; verified true, 0 mismatches,
    0 data issues.
  - Fresh rowing school-page test: Eastern Michigan 2 events, Toledo 4,
    Massachusetts 1, Delaware 8, High Point 9, Temple 0.
- `npm run verify:data`, `npm run test:services`, `npm run build`,
  `npm run verify:deps`, and `npm run check:version`: run before delivery;
  the final delivery record lists their results, the commit SHA and CI results.

## Provider limits and items not verified

- MAC composite calendar RSS currently lists 8 sports and no baseball,
  softball, men's tennis, track or rowing. It also leaves many non-conference
  opponents as names without school ids.
- Spring-sport official standings pages (baseball, softball, men's tennis,
  women's tennis) still show the 2026 season; men's tennis also omits new
  affiliates. Gymnastics 2027 is all 0-0 before competition. Early basketball
  conference records are 0-0.
- Women's gymnastics and women's swimming & diving have no cumulative school
  stat feeds. Men's tennis has only historical stats. Women's tennis has 8
  current-season players with stats. Championship-only sports have no generated
  player or team stats.
- Rowing is absent from the MAC calendar feed; school schedule pages vary
  widely and Temple returned 0 events.
- Production Render admin diagnostics and a production backup could not be
  checked because the production API credentials and dashboard are not
  available in this environment. The database recovery fix from the previous
  round remains in place and was not changed by this audit.
- Physical iOS/Android device checks were not repeated; only build and service
  checks are available here.
