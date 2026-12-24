# #MSCnarios

`#MSCnarios` projects a conference order from the current MAC standings, every
regular-season conference game, and the official MAC tiebreaker rules. It does
not forecast results. Picks are unweighted hypothetical outcomes.

## Official rules and sources

Rules are tied to one season in `shared/scenarioRules.ts`. When the season
window ends, the page stops applying them until the next season's rules are
added.

### Football (2026)

- **Tiebreaker:** [MAC Football Championship Tiebreaker](https://getsomemaction.com/sports/2025/11/12/FB_1112255434.aspx)
  (official conference page linked from the 2026 MAC Football Championship page).
- **Format:** [2026 MAC Football Championship](https://getsomemaction.com/feature/26-FB-Championship?path=football)
  — the top two teams in conference winning percentage play at Ford Field.
- **Clarification:** [MAC Football Championship Game Tiebreakers](https://getsomemaction.com/news/2025/11/24/2025-mac-football-championship-game-tiebreakers.aspx)
  (Nov. 24, 2025 conference worked example). The conference awards each
  Championship Game berth on its own: Miami clinched a berth at tiebreaker
  Step #3 in the 2025 example.
- **Procedure:** two or more tied teams use:
  1. Head-to-head result among tied teams.
  2. If not all common opponents, a team that defeated all other tied teams advances.
  3. If not applicable, eliminate a team that lost to all other tied teams.
  4. Combined win percentage of conference opponents.
  5. SportSource Analytics Team Rating Score.
  6. Commissioner draw / coin toss.
  Championship berths are awarded one at a time. When a team earns a berth, it
  is removed and the tiebreaker restarts at Step I for **all** remaining
  eligible teams. As teams are eliminated, the procedure also cycles back to
  Step I and works through the steps for every remaining team. Only the top
  two places earn berths; teams below them are outside the top 2.

### Men's and women's basketball (2026-27)

- **Tiebreakers:** [MAC Basketball Tiebreakers](https://getsomemaction.com/sports/2023/2/24/BSK_0224232059.aspx)
  — the conference's official page for tournament seeding ties.
- **Format:** [2027 MAC Men's & Women's Basketball Tournament Format](https://getsomemaction.com/news/2026/8/13/mac-announces-revised-format-for-2027-mens-womens-basketball-tournaments.aspx)
  — top eight teams qualify. Seeds 1 and 2 receive semifinal byes; seeds 3 and
  4 receive quarterfinal byes. First round: 5 vs 8 and 6 vs 7. Quarterfinal
  winners play 3 and 4; semifinal winners play 1 and 2.
- **Schedules:** [Men's 2026-27 schedule](https://getsomemaction.com/news/2026/8/12/mac-announces-2026-27-mens-basketball-conference-schedule.aspx)
  (22 conference games) and [women's 2026-27 schedule](https://getsomemaction.com/news/2026/8/12/mac-announces-2026-27-womens-basketball-conference-schedule.aspx)
  (18 conference games).
- **Procedure:**
  - Two teams: A. head-to-head; B. winning percentage against ranked conference
    teams, top to bottom, against common opponents regardless of the number of
    times played; C. coin flip.
  - Three or more teams: E. total won-lost record (winning percentage) of games
    among the tied teams; F. the two-team procedure once the tie is reduced to
    two teams.

## How the calculator applies the rules

- Standings records start from the MAC standings page. Picks add one win and one
  loss. Completed games never change. Unpicked games are not counted.
- Basketball Step B compares common conference opponents in projected finish
  order, top to bottom. Opponents tied in the standings are treated as one
  position and the records against the common opponents in that group are
  combined. Games within the original tied group are not reused in Step B.
- Basketball Step E uses winning percentage among the tied teams when teams
  played a different number of games against each other.
- Football Step IV uses all conference opponents on the schedule and their
  projected conference winning percentage from final and picked games.
- Football awards places one at a time. The top two places are MAC Championship
  Game berths. For each place, Steps I–IV run on the teams still in the tie:
  - Step I applies when every team in the tie played every other team. A step
    that separates one team at the top gives that team the place. Teams level
    at the top stay in the tie for the place; every other team goes back to
    the pool for later places.
  - Step II gives the place to a team that defeated every other tied team.
  - Step III removes a team that lost to every other tied team. That team is
    eliminated from the tie and finishes below every team still in it.
  - Step IV gives the place to the team with the highest combined conference
    win percentage of opponents. Teams level at the top stay in the tie for
    the place.
  - After a berth (or any place) is resolved for one team, the process restarts
    at Step I for **every** remaining eligible team. It does not carry the
    earlier step's bucket order forward, so a later berth or place can go to a
    different team than a full-step ordering would pick.
  - A tie that stays level through Step IV needs the SportSource Analytics
    Team Rating Score (Step V) or the Commissioner's draw or coin toss (Step
    VI). It stays **unresolved**; the page does not pick a winner or an
    arbitrary order. When an unresolved block covers the No. 2 berth, every
    team in the block is marked as tied for No. 2 and none is shown as
    qualified.
- A tie that needs an unavailable step is marked **Unresolved**. The page does
  not invent a winner.
  - Football Step V needs the SportSource Analytics Team Rating Score. That
    rating is not in public data feeds. Step VI is the Commissioner's draw or
    coin toss.
  - Basketball Step C is a coin flip. When three or more teams remain tied after
    Step E, the published page applies the two-team procedure only when two
    teams remain tied, so the conference coin flip decides.

## Data source and checks

`GET /api/scenarios/:sportId` reads each MAC school's season schedule from
ESPN's team schedule endpoint, keeps only regular-season games between MAC
members inside the conference season window, removes duplicates, and sorts the
games by date. The MAC calendar RSS is not used for results because it drops
games after the calendar day changes. The football MAC Championship on
December 5 is a conference game after the regular season, so it is excluded
from the 52-game regular-season count without being reported as a data issue.

The server checks the merged conference schedule against the official MAC
schedule release for the season and against the current MAC standings:

- Team count, total game count, games per team, home and away games per team,
  and the maximum number of meetings between any pair.
- A pair cannot play two conference games on the same calendar day.
- Every game date must fall inside the regular-season window.
- Every game must appear on both schools' ESPN schedules, and both copies must
  agree on home/away teams, date, status and final score. Disagreements are
  reported as conflicts.
- Completed games must have both scores, no tied final score, and a winner that
  agrees with the scores. Unknown statuses are flagged.
- Conference wins and losses from the final games must match the MAC standings.

The response includes `verifiedAgainstStandings` and `verificationMismatches`.
If counts, coverage, conflicts or records disagree, the page shows a warning
before the projection. Current live data for football, men's basketball and
women's basketball passes all checks (December 21, 2026).

Current verified counts (December 21, 2026):

- Football: 52 regular-season conference games, 52 final.
- Men's basketball: 132 regular-season conference games, 23 final, 109
  scheduled.
- Women's basketball: 108 regular-season conference games, all scheduled.

The MAC calendar's placeholder "Akron vs Akron" entry is not in the ESPN
schedules and is not counted.

## Limits

- SportSource Analytics ratings, coin flips, draws and RPI are not public in
  the app's feeds. Those ties stay unresolved.
- Other sports do not have sourced, season-current rules loaded yet. They show
  conference win percentage only and say so.
- Qualification path counts, easiest paths and shareable graphics are not built
  yet.
- "Copy scenario link" uses `siteUrl()` from `client/src/lib/apiBase.ts`, so the
  link points at the public website (`VITE_PUBLIC_WEB_URL`, then
  `VITE_API_BASE_URL`, then the page origin) instead of a phone shell's local
  origin. The link carries the selected `sport` and the `picks` value
  (`gameId:winnerId,...`). Opening it restores the sport and valid picks, and
  saves them for that sport on the device.
- `scripts/verify-scenarios.ts` checks the football berth-by-berth tiebreaker
  with three-, four- and five-team ties, unresolved Step V cases, the
  seed 2–3 tie, the basketball tiebreakers and share-link pick round trips.
- Results are checked against the official MAC schedule counts and the MAC
  standings, not by manually reading every official result sheet.
