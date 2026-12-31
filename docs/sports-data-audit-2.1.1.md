# Sports data accuracy audit (2.1.1)

Date: December 31, 2026. Scope: generated data, provider mappings and score
handling in 2.1.1. No sports-data code changed between 2.1.0 and 2.1.1; this
page records the regression audit and links the detailed coverage tables.

## Automated evidence run

- `npm run verify:data` — generated player/team data and coverage checks.
- `npm run test:services` — game matching, score mapping, standings, scenarios,
  champions, stats presentation, roster/stat ingestion and Live Activity
  contracts.
- `npm run verify:live-activities` — nine supported sports, period/overtime,
  no-fabricated-score and final/cancel rules.
- `npm run build` and API smoke — Game Details, scores, standings, players and
  school schedules served from the production build.

## Audit checklist

| Area | Result | Evidence and notes |
| --- | --- | --- |
| Scores | PASS (automated) | Provider status mapping covers final/live/postponed/cancelled/delayed/suspended; verified finals cannot be overwritten by stale or scheduled copies; later verified corrections replace earlier live states. |
| Schedules | PASS (automated) | MAC calendar plus school-side schedules reconcile to canonical ids; schedule changes/cancellations are classified and tested. |
| Standings | PASS (automated) | MAC standings sheet is the official source; cache/fallback checks pass. Projections are kept separate from official standings. |
| Game Details | PASS (functional/DOM) | Headless walkthrough opened a real game (`/games/mac-136755`), showed sport, teams, time/venue, "Upcoming", update time and Follow Live. API smoke checks `/api/games/:id` and live score shape. |
| Team statistics | PASS (data checks) | Generated team stats pass schema/coverage checks; school profile Team Stats tab renders. |
| Player statistics | PASS (data checks) | 3,753 players; 2,452 (65%) have current-season stats and 2,638 (70%) have stats in any season; no values are invented. Stat-bearing athlete retention protections remain in the ingestion checks. |
| School profiles | PASS (functional/DOM) | `/schools/toledo` rendered profile, tabs, 4,982 characters and Players tab about 10,000 characters without error. |
| This Year's Champions | PASS (automated) | Phase completion only when every applicable championship is decided; incomplete phases stay unfinished. |
| #MSCnarios | PASS (automated) | Official football and basketball tiebreaker rules; unresolved tiebreakers and incomplete schedules stay marked unresolved, never guessed. |
| Affiliate school participation | PASS (automated) | Affiliate teams are covered in school data, logos and schedule matching; national stories stay visible when a user follows schools. |
| School/sport identifiers | PASS (automated) | Provider mappings are checked against the sport list; unknown sports are not mapped silently. |
| Home/away score orientation | PASS (automated) | Opposite home/away ordering from a provider is swapped before merging; tests cover home/away score fields and no mixed-provider scores. |
| Doubleheaders and neutral sites | PASS (automated) | Same-provider doubleheaders stay separate; cross-provider baseball/softball copies must start within one hour. Neutral-site games keep their listed home/away designations and venue text; no test changes home/away for neutral sites. |
| Overtime, postponed and cancelled games | PASS (automated) | Overtime period labels exist for all nine Live Activity sports; postponed/cancelled map to honest labels and end Live Activities automatically. |
| Official standings vs projections | PASS | Official table and #MSCnarios projections are visually and logically separate. |
| Missing stats/scores not fabricated | PASS (automated) | Scheduled games do not show 0-0; missing scores remain absent; generated data contains no placeholder values. Real zeros are retained. |
| Conflicting provider scores | PASS (automated) | Kept score is recorded with `scoreConflicts` when providers disagree; scores from different providers are never mixed into one game. |
| Source attribution and update time | PASS (in UI/API) | Game details and statuses show last update time; news/media pages carry source names; `/api/status` shows feed last success times. Some historical/static lists still lack per-row citations (see `docs/content-ownership.md`). |
| Coverage gaps in non-revenue sports | Documented | Swimming & diving (212 players) and gymnastics (120 players) have no stats in any season; tennis has partial/no current-season coverage; football current-season coverage is 57.9%. Details below. |
| Nine Live Activity sports | PASS (automated) | Football, men's/women's basketball, baseball, softball, women's soccer, volleyball, field hockey and lacrosse have verified score feeds and sport-aware period/clock/overtime labels. Other ten MAC sports do not advertise Follow Live. |

## Live Activity sport coverage

| Sport | Feed | Period/clock handling |
| --- | --- | --- |
| Football | ESPN | Quarters, OT/2OT…, game clock |
| Men's Basketball | ESPN | Halves, OT, game clock |
| Women's Basketball | ESPN | Quarters, OT, game clock |
| Baseball | ESPN/NCAA | Innings with Top/Bottom, extra innings; no clock |
| Softball | NCAA | Innings, extra innings; no clock |
| Women's Soccer | ESPN/NCAA | Halves, OT; clock when provided |
| Volleyball | ESPN/NCAA | Sets; no clock |
| Field Hockey | ESPN/NCAA | Halves, OT; clock when provided |
| Women's Lacrosse | ESPN/NCAA | Quarters, OT; game clock |

Other MAC sports (cross country, golf, gymnastics, swimming & diving, tennis,
track and field, wrestling) show schedule/standings or verified stats only and
do not offer Follow Live until a reliable scoring feed is verified. Do not
advertise them as Live Activity-supported.

## Player statistics coverage by sport

| Sport | Players | Current season | Current % | Any season | Any % |
| --- | ---: | ---: | ---: | ---: | ---: |
| Football | 1,385 | 802 | 57.9% | 850 | 61.4% |
| Baseball | 400 | 346 | 86.5% | 365 | 91.3% |
| Women's Soccer | 310 | 243 | 78.4% | 262 | 84.5% |
| Softball | 241 | 221 | 91.7% | 235 | 97.5% |
| Women's Swimming & Diving | 212 | 0 | 0.0% | 0 | 0.0% |
| Women's Volleyball | 186 | 176 | 94.6% | 178 | 95.7% |
| Men's Basketball | 177 | 169 | 95.5% | 169 | 95.5% |
| Women's Basketball | 165 | 153 | 92.7% | 159 | 96.4% |
| Wrestling | 153 | 92 | 60.1% | 108 | 70.6% |
| Field Hockey | 150 | 143 | 95.3% | 146 | 97.3% |
| Women's Lacrosse | 141 | 99 | 70.2% | 118 | 83.7% |
| Gymnastics | 120 | 0 | 0.0% | 0 | 0.0% |
| Women's Tennis | 79 | 8 | 10.1% | 34 | 43.0% |
| Men's Tennis | 34 | 0 | 0.0% | 14 | 41.2% |

The full school-by-sport table (every MAC school and affiliate with roster
counts, current-season, any-season and seasons with stats) is regenerated in
[`docs/stats-coverage.md`](stats-coverage.md), with narrative and low-coverage
groups in [`docs/data-quality.md`](data-quality.md). Highest coverage schools:
Kent State (76.4%), Miami (OH) (74.5%), Massachusetts (72.7%). Lowest: Bowling
Green (52.7%), Eastern Michigan (56.6%), Ball State (59.5%).

## Known data limitations

- Swimming & diving and gymnastics have no numeric source rows; the empty
  current-season line means the source did not provide numbers, not that no
  athlete competed.
- Wrestling (Ohio, Eastern Michigan) and tennis groups have partial or no
  current-season stats.
- Central Michigan women's soccer (1/27) and women's lacrosse (3/33) are low
  coverage.
- Provider delays can make scores stale; the API sets `stale`/`lastUpdated` and
  the client shows a delayed-data notice rather than inventing a clock.
- Standings and #MSCnarios use season-specific official rules; unresolved
  tiebreakers are shown as unresolved.
- This audit is data-logic verification, not a content-rights clearance. See
  `docs/content-ownership.md`.
