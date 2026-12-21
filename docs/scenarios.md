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
- **Procedure:** two or more tied teams use:
  1. Head-to-head result among tied teams.
  2. If not all common opponents, a team that defeated all other tied teams advances.
  3. If not applicable, eliminate a team that lost to all other tied teams.
  4. Combined win percentage of conference opponents.
  5. SportSource Analytics Team Rating Score.
  6. Commissioner draw / coin toss.
  After an elimination, the procedure restarts at step 1 for the remaining
  teams.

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
- Football steps restart after a team advances or is eliminated.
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
ESPN's team schedule endpoint, keeps only games between MAC members before the
conference tournament cutoff, removes duplicates, and sorts the games by date.
The MAC calendar RSS is not used for results because it drops games after the
calendar day changes.

The server compares conference wins and losses from those final games with the
current MAC standings. The response includes `verifiedAgainstStandings` and
`verificationMismatches`. If the two sources disagree, the page shows a warning
before the projection.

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
- Results are checked against MAC standings, not against an official MAC
  release.
