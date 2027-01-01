# Statistical data quality report

## 2027-01-01 sports data integrity correction

The Priority 2 sports data integrity audit supersedes the counts in the
2026-12-30 sections below. It removed 33 roster-only player rows that did not
belong to a MAC-sponsored sport: 24 Eastern Michigan wrestling rows from an
outdated 2017-18 roster page (Eastern Michigan does not sponsor MAC wrestling)
and 9 Akron women's tennis rows (Akron does not sponsor MAC women's tennis). No
stat-bearing player or stat value was removed. The corrected snapshot has
**3,721 players**, 2,453 with current-season statistics (65.9%) and 2,639 with
statistics in any season (70.9%). `docs/stats-coverage.md` was regenerated, and
`docs/sports-data-integrity-2027-01-01.md` contains the full coverage,
discrepancy, correction and verification report.

## 2026-12-30 refresh: 3,750 -> 3,753 players

The daily `Refresh MAC stats` workflow committed `54b23c9` at 13:56 UTC on
December 30, 2026. That refresh lowered the player count from the previous
snapshot to 3,750, added no players, and made four other changes: it improved Miami (OH) men's
basketball coverage and updated team statistics, ESPN logos and this coverage
report. The five removed records were all Toledo football players:

| Player | Player ID | Position / year | Removed statistics |
| --- | --- | --- | --- |
| Ahmad Carwise | `toledo-football-ahmad-carwise` | OL, SO | None (roster row only) |
| Israel Petite | `toledo-football-israel-petite` | CB, SO | 2026: 13 games, 54 tackles, 2 interceptions (17 keys) |
| Lucas Lambert-Pipkin | `toledo-football-lucas-lambert-pipkin` | DT, JR | 2026: 14 games, 23 tackles, 4.5 sacks; 2025: 8 games, 3 tackles (17 keys each season) |
| Luke Rector | `toledo-football-luke-rector` | OL, JR | None (roster row only) |
| Nathaniel Chandler | `toledo-football-nathaniel-chandler` | DL, JR | 2026: 14 games, 37 tackles, 4 sacks, 1 forced fumble, 2 recoveries; 2025: 5 games, 3 tackles (17 keys each season) |

**Why they were removed.** The importer builds each sport's player list from
the current NCAA leaderboards and each school's current roster page. It kept
previous rows only when a roster page failed to load (zero players read). A
successful roster read replaced the list, so an athlete who dropped off the
current roster also dropped out of the generated file. The Toledo football
roster page no longer lists these five names; a live check of
`https://utrockets.com/sports/football/roster` on December 30, 2026 found none
of them. The school cumulative statistics pages were matched only against
athletes still in the current player list, so the archived 2025 lines and the
2026 lines could not be attached to a removed athlete. The existing keep-ratio
guards passed because losing a few players from the previous snapshot is
small, and the validator did not require every stat-bearing athlete from the
previous file to remain.

**Fix.** `scripts/lib/playerHistory.mjs` now carries forward any previously
stored athlete who has recorded statistics in any season after a successful
roster read, in both the NCAA-leaderboard sport loop and the standings-only
sport loop of `scripts/fetch-mac-stats.mjs`. Carried rows keep their verified
season lines and `updatedAt` timestamps. Rosters that fail to load still keep
every previous row for that school and sport, including roster-only rows.
Never-statted players who are no longer on a readable current roster are not
carried, because they hold no statistics and the roster page is the source for
the current team. `scripts/lib/generatedDataValidation.mjs` now fails the
refresh if a previously verified athlete with recorded statistics disappears,
and `scripts/verify-generated-data.mjs` tests both the guard and the
carry-forward helper with a simulated roster change.

**Repair.** The three stat-bearing players (Petite, Lambert-Pipkin and
Chandler) were restored from the previous verified snapshot (`df32ce0`) into
`server/data/macPlayers.ts`. The two roster-only rows (Carwise and Rector) were
not restored because they contain no statistics and are not on the current
roster. `macPlayersUpdatedAt` and `macPlayersRefreshedAt` keep the last
successful refresh timestamps (`2026-12-30T13:37:22.275Z`); the restored lines
keep their original season timestamps. `docs/stats-coverage.md` was regenerated
from the repaired file. Final snapshot: **3,753 players**, 2,452 with
current-season statistics and 2,638 with statistics in any season. Future
refreshes will keep these three players and any other stat-bearing athlete who
leaves a current roster.

**Miami (OH) men's basketball.** The same refresh raised Miami (OH) men's
basketball current-season coverage from 14 to 16 players (any-season coverage
from 15 to 16) with the same 16-player roster. The refreshed sources supplied
2026-27 stat lines for Danny Kelly (first recorded statistics) and Ethan Wright
(first current-season line; three earlier seasons were already stored). Across the sport, men's basketball current-season coverage rose from
167 to 169 players. No other school or sport group changed size.

## 2.0.2 update

The first 2.0.2 stability pass did not change player or team statistics. The
December 30, 2026 refresh changed the player set; the section above records the
investigation and repair. The current snapshot is 3,753 players. Code changes
that affect how missing statistics are shown:

- Missing or unpublished statistics are still omitted, never replaced with
  zeros. Game Details now separates unavailable statistics, unpublished box
  scores, live statistics and genuine zero values, and warns when cached
  statistics are shown.
- School Profile tabs load only when opened, so a failing statistics feed does
  not block schedules, news or other tabs. School-site schedule results are
  reconciled with the MAC calendar without inventing scores.
- `npm run verify:data` still reports the 19 identical-stat warnings; those are
  distinct athletes who share a stat line, not duplicate athlete records.

Current committed snapshot: 3,753 players, 14 sports, 13 schools; 2,452 players
with current-season statistics (65.3%) and 2,638 with statistics in any season.

Reviewed: December 30, 2026  
Data snapshot: `server/data/macPlayers.ts`, last successful update
`2026-12-30T13:37:22.275Z`  
Team data: `client/src/data/macTeamStats.ts`, generated
`2026-12-30T13:37:22.275Z`

This report started as a read-only audit. The 2026-12-30 repair restored three
verified historical player rows and regenerated `docs/stats-coverage.md`; team
statistics were not edited by hand.

## Sources and checks used

- `server/data/macPlayers.ts` (3,753 players, 14 sports, 13 schools).
- `client/src/data/macTeamStats.ts` (124 team blocks).
- `docs/stats-coverage.md`, generated by `scripts/stats-coverage.mjs`.
- `scripts/verify-generated-data.mjs`, `scripts/verify-stats-ingestion.mjs`
  and `scripts/verify-stats-presentation.ts`.
- A temporary read-only count script against the committed files. The script
  was not saved in the repository.

The checks passed on this snapshot:

- `node scripts/verify-generated-data.mjs`: exit 0, 19 identical-stat warnings.
- `npx tsx scripts/verify-stats-presentation.ts`: passed.
- No non-finite, null, string or undefined values appear inside numeric stat
  objects. Every stored stat value is a finite number.

## Summary

| Measure | Count | Share |
| --- | ---: | ---: |
| Players | 3,753 | 100% |
| Players with current-season stats | 2,452 | 65.3% |
| Players with stats in any season | 2,638 | 70.3% |
| Players with historical stats only (no current-season stats) | 186 | 5.0% |
| Players with no reported stats | 1,115 | 29.7% |
| Player-season lines | 5,988 | 100% |
| Player-season lines with stats | 4,687 | 78.3% |
| Player-season lines with an empty stats object | 1,301 | 21.7% |
| Reported stat values (all seasons) | 126,909 | 100% |
| Reported zero values (all seasons) | 43,065 | 33.9% |
| Current-season stat values | 65,395 | — |
| Current-season zero values | 23,794 | 36.4% |

Coverage is 65.3% of roster records with at least one current-season number. The
earlier 65.2% figure was measured on the previous snapshot before this refresh.
A missing number is not stored as zero.

## Coverage by school

| School | Players | Current season | Current % | Any season | Any % | No stats |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Akron | 310 | 218 | 70.3% | 228 | 73.5% | 82 |
| Ball State | 336 | 200 | 59.5% | 208 | 61.9% | 128 |
| Bowling Green | 294 | 155 | 52.7% | 182 | 61.9% | 112 |
| Buffalo | 286 | 172 | 60.1% | 183 | 64.0% | 103 |
| Central Michigan | 319 | 202 | 63.3% | 235 | 73.7% | 84 |
| Eastern Michigan | 316 | 179 | 56.6% | 188 | 59.5% | 128 |
| Kent State | 351 | 268 | 76.4% | 279 | 79.5% | 72 |
| Massachusetts | 308 | 224 | 72.7% | 240 | 77.9% | 68 |
| Miami (OH) | 282 | 210 | 74.5% | 217 | 77.0% | 65 |
| Ohio | 294 | 182 | 61.9% | 200 | 68.0% | 94 |
| Sacramento State | 116 | 72 | 62.1% | 73 | 62.9% | 43 |
| Toledo | 277 | 191 | 69.0% | 213 | 76.9% | 64 |
| Western Michigan | 264 | 179 | 67.8% | 192 | 72.7% | 72 |

Coverage is highest at Kent State (76.4%), Miami (OH) (74.5%) and Massachusetts
(72.7%). It is lowest at Bowling Green (52.7%), Eastern Michigan (56.6%) and
Ball State (59.5%).

## Coverage by sport

| Sport | Players | Current season | Current % | Any season | Any % | Seasons with stats |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Football | 1,385 | 802 | 57.9% | 850 | 61.4% | 2026, 2025, 2024, 2023, 2022, 2021 |
| Baseball | 400 | 346 | 86.5% | 365 | 91.3% | 2026, 2025, 2024, 2023, 2022 |
| Women's Soccer | 310 | 243 | 78.4% | 262 | 84.5% | 2026, 2025, 2024, 2023, 2022, 2021 |
| Softball | 241 | 221 | 91.7% | 235 | 97.5% | 2026, 2025, 2024, 2023 |
| Women's Swimming & Diving | 212 | 0 | 0.0% | 0 | 0.0% | none |
| Women's Volleyball | 186 | 176 | 94.6% | 178 | 95.7% | 2026, 2025, 2024, 2023, 2022 |
| Men's Basketball | 177 | 169 | 95.5% | 169 | 95.5% | 2026-27, 2025-26, 2024-25, 2023-24, 2022-23 |
| Women's Basketball | 165 | 153 | 92.7% | 159 | 96.4% | 2026-27, 2025-26, 2024-25, 2023-24, 2022-23, 2021-22 |
| Wrestling | 153 | 92 | 60.1% | 108 | 70.6% | 2026-27, 2025-26 |
| Field Hockey | 150 | 143 | 95.3% | 146 | 97.3% | 2026, 2025, 2024, 2023, 2022, 2021 |
| Women's Lacrosse | 141 | 99 | 70.2% | 118 | 83.7% | 2026, 2025, 2024, 2023, 2022 |
| Gymnastics | 120 | 0 | 0.0% | 0 | 0.0% | none |
| Women's Tennis | 79 | 8 | 10.1% | 34 | 43.0% | 2026-27, 2025-26, 2024-25, 2023-24 |
| Men's Tennis | 34 | 0 | 0.0% | 14 | 41.2% | 2025-26, 2024-25, 2023-24 |

### Groups with no current-season stats

These 28 school/sport groups have at least one roster player and zero players
with current-season numbers:

- **Women's Swimming & Diving (all 8 groups):** Akron, Ball State, Bowling
  Green, Buffalo, Eastern Michigan, Massachusetts, Ohio and Toledo. Total: 212
  players. None has stats in any season.
- **Gymnastics (all 6 groups):** Ball State, Bowling Green, Central Michigan,
  Eastern Michigan, Kent State and Western Michigan. Total: 120 players. None
  has stats in any season.
- **Wrestling:** Ohio (30 players, 16 with historical stats) and Eastern
  Michigan (24 players, none with stats).
- **Women's Tennis:** Akron, Ball State, Bowling Green, Buffalo, Massachusetts,
  Miami (OH), Toledo and Western Michigan. The largest groups are
  Massachusetts (10), Western Michigan (10), Akron (9), Ball State (9),
  Miami (OH) (9) and Buffalo (8).
- **Men's Tennis:** Ball State, Buffalo, Toledo and Western Michigan. The
  largest groups are Western Michigan (10), Buffalo (8) and Toledo (7).

Other low-coverage groups with at least 10 players:

| School / sport | Current / players | Current % | Any season |
| --- | ---: | ---: | ---: |
| Central Michigan / Women's Soccer | 1 / 27 | 3.7% | 12 |
| Central Michigan / Women's Lacrosse | 3 / 33 | 9.1% | 19 |

The women's swimming and diving and gymnastics groups have a current season
line with an empty stats object. This means the source page did not give a
numeric row. It does not prove that no athlete competed.

## What the data can and cannot say about missing numbers

- The importer keeps a real `0` from the source page. It drops blank values,
  `-`, `-1` and `null` as unavailable. On this snapshot, 43,065 of 126,909
  stored values are real zero values (33.9%).
- No athlete has a current `gamesPlayed`, `matchesPlayed`, `appearances` or
  `setsPlayed` value of `0`. Six athletes have an all-zero current stats object:
  five wrestlers (one Buffalo, four Kent State) and one Miami (OH) football
  player. Those zeros are kept as reported numbers.
- The data does not have a reliable participation or "did not play" flag for
  every sport. A player with no stat object can be a freshman, a reserve, an
  athlete whose school publishes no cumulative page for that sport, or a row
  that failed to match. The data alone cannot separate these cases.
- The current update preserves previous verified rows when a source fails and
  rejects an empty import. A failed refresh should not turn into zero stats or
  erase saved rows. The stored snapshot has no marker that says which specific
  empty row was caused by a feed failure.

## Duplicate and repeat checks

- The validator rejects duplicate player ids, duplicate athlete identities
  (same normalized name in one school and sport), duplicate Sidearm roster bio
  ids and duplicate season labels. It passed with 0 errors.
- The validator reports 19 warnings for two athletes in the same school and
  sport with the exact same multi-number stat line. Breakdown:
  - Football: 5 warnings (Akron 2, Ball State 1, Toledo 1, Western Michigan 1).
  - Women's Tennis: 3 warnings (Bowling Green 2, Buffalo 1).
  - Wrestling: 11 warnings (Central Michigan 1, Kent State 10).
- These warnings are not proof of an error. The December 30, 2026 stabilization
  pass checked all 19 pairs against live school sources (football cumulative
  pages, tennis pages and wrestling PDFs). Each pair was two different athletes
  with equal real numbers. No misattribution was found and no data was changed.
  That live check is recorded in `docs/beta-readiness.md`.
- This report did not re-fetch live sources for all 3,753 players. The repeat
  warning is still a useful review flag when new data arrives.

## Team statistics

`client/src/data/macTeamStats.ts` contains 124 team blocks for 13 schools and
14 sports. Sacramento State has one block (football). Counts by sport:

| Sport | Blocks |
| --- | ---: |
| Football | 13 |
| Men's Basketball | 12 |
| Women's Basketball | 12 |
| Women's Soccer | 12 |
| Baseball | 11 |
| Softball | 11 |
| Women's Volleyball | 11 |
| Women's Swimming & Diving | 9 |
| Women's Tennis | 8 |
| Field Hockey | 6 |
| Gymnastics | 6 |
| Women's Lacrosse | 5 |
| Men's Tennis | 4 |
| Wrestling | 4 |

Season labels are 2026 (81 blocks), 2026-27 (37 blocks) and 2027 (6 blocks).
All 124 blocks pass the generated-data checks. Team stat keys map to explicit
labels in `shared/statPresentation.ts` (174 sport/stat key pairs, 0 fallback
labels).

## Stat categories and terminology

- Player and team display groups are defined in `shared/statPresentation.ts`.
  Missing values are left out of display rows. Known zeros are shown.
- Player stats have 488 sport/stat key pairs across 12 sports. 139 pairs (104
  distinct keys) do not have an explicit friendly label in `COMMON_LABELS`.
  They fall back to automatic word splitting (for example
  `defensiveTotalTackles` becomes "Defensive Total Tackles").
- Some fallback keys need review for wording or source spelling, such as
  `freePositiongGoals`, `stolenBasesAttemps`, `fieldGoalsAttemptedPerGame` and
  `threePointFieldGoalsPerGameAttempted`. The value is still numeric and
  visible; the label is the issue.
- Sport grouping covers football, basketball, baseball/softball, soccer,
  volleyball, field hockey and lacrosse, with record-only groups for
  wrestling, tennis, gymnastics and swimming. The last four sports have no
  player stat groups beyond their stored keys.

## Remaining limitations

1. **Coverage gaps by sport.** Women's swimming and diving (212 players) and
   gymnastics (120 players) have no stats in any season. Tennis has partial or
   no current-season coverage. These account for 332 players with no stats and
   much of the coverage gap.
2. **Large football and wrestling rosters.** Football has 1,385 players but
   only 57.9% with current stats. Many are likely reserves or freshmen, but the
   data has no participation field to confirm this.
3. **Unpublished vs no participation.** An empty stats object means the school
   source had no numeric value at import time. It does not prove the athlete
   did not play, and it does not prove a feed failed.
4. **Partial historical coverage.** Only 70.3% of current roster players have
   any-season stats. Historical archives are strongest for baseball, softball,
   football, soccer, volleyball, field hockey and lacrosse, and weaker for
   tennis and wrestling.
5. **Label gaps and source-key spelling.** 104 distinct player stat keys use
   generated labels, and a few keys have likely source typos.
6. **Repeat warnings are heuristic.** The 19 warnings are checked in the prior
   live pass, but future imports can add more and need the same review.

## Recommended next steps

1. **Audit women's swimming and diving and gymnastics sources first.** Check
   whether each school publishes cumulative results in a different format or
   only publishes meet results. Add a parser only when real numbers can be
   verified.
2. **Check tennis season timing and source pages.** Confirm whether the 2026-27
   tennis season has started for each school and whether schools publish
   current-season individual records.
3. **Review Ohio and Eastern Michigan wrestling, and Central Michigan soccer
   and lacrosse.** Compare roster pages, cumulative pages and PDFs to find
   whether numbers are missing from the source or skipped by the parser.
4. **Do not fill missing values with zeros.** Show "No published stats" for
   athletes with empty rows. Keep real zero values as reported numbers.
5. **Add explicit labels and aliases for the 104 fallback keys.** Fix spelling
   only in the display label map unless the source parser confirms a wrong key.
6. **Add a participation/source-status note.** When a school publishes no
   cumulative page for a sport, report that as a feed/source gap, not as an
   athlete with zero production.
7. **Keep live spot checks.** Re-check repeat warnings and a sample of player
   rows against official school pages after each data refresh. Save the source
   URL and verification date with any correction.
8. **Re-run this report after the next `npm run fetch:stats`.** Update the
   counts and compare coverage by school, sport and season. Roster departures
   now keep stat-bearing athletes, so check that the count of carried players
   stays small and that any intentionally dropped player is removed with a
   documented reason.

The 2026-12-30 repair restored three verified historical player rows in
`server/data/macPlayers.ts` and regenerated `docs/stats-coverage.md`. No team
statistics were edited by hand.
