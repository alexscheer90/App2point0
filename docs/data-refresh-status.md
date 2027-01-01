# Internal sports data refresh status

Generated: 2027-01-01T20:14:10.814Z

Last run: 2027-01-01T20:14:10.814Z (supplemental), reference date 2027-01-01, ok.

## Providers

| Provider | Authorization | Last status | Last success | Failures | Rate limits | Added | Updated | Conflicts |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| Road to Nationals | public_pages | ok | 2027-01-01T20:07:13.504Z | 0 | 0 | 0 | 0 | 0 |
| SwimCloud | public_api | ok | 2027-01-01T20:08:18.122Z | 0 | 0 | 29 | 219 | 0 |
| TFRRS | public_pages | ok | 2027-01-01T20:14:10.327Z | 0 | 0 | 111 | 1182 | 0 |
| School athletics sites (Sidearm) | school_published | ok | 2027-01-01T20:12:06.834Z | 0 | 0 | 0 | 117 | 0 |
| Golfstat | public_pages | ok | 2027-01-01T20:11:17.951Z | 0 | 0 | 0 | 0 | 0 |

## Sports

| Sport | Provider | Last status | Last success | Added | Updated | Failures | Rate limits |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: |
| gym | roadtonationals | ok | 2027-01-01T20:12:23.842Z | 0 | 0 | 0 | 0 |
| wswim | swimcloud | ok | 2027-01-01T20:12:23.842Z | 29 | 219 | 0 | 0 |
| track | tfrrs | ok | 2027-01-01T20:14:10.814Z | 91 | 701 | 0 | 0 |
| xc | tfrrs | ok | 2027-01-01T20:14:10.814Z | 20 | 481 | 0 | 0 |
| mten | sidearm | ok | 2027-01-01T20:12:23.842Z | 0 | 0 | 0 | 0 |
| wten | sidearm | ok | 2027-01-01T20:12:23.842Z | 0 | 8 | 0 | 0 |
| mgolf | sidearm | ok | 2027-01-01T20:12:23.842Z | 0 | 3 | 0 | 0 |
| wgolf | sidearm | ok | 2027-01-01T20:12:23.842Z | 0 | 13 | 0 | 0 |
| rowing | sidearm | ok | 2027-01-01T20:12:23.842Z | 0 | 0 | 0 | 0 |
| wrestling | sidearm | ok | 2027-01-01T20:12:23.842Z | 0 | 93 | 0 | 0 |

## Alerts

- Coverage decreases: 0
- Missing institutions: 35
- Missing stat categories: 0
- Duplicate/conflict reports: 0

### Missing institutions
- fhockey / appstate: no individual statistics
- fhockey / bellarmine: no individual statistics
- fhockey / jmu: no individual statistics
- fhockey / longwood: no individual statistics
- mgolf / bowlinggreen: no individual statistics
- mgolf / centralmichigan: no individual statistics
- mgolf / easternmichigan: no individual statistics
- mgolf / kentstate: no individual statistics
- mgolf / miamioh: no individual statistics
- mgolf / ohio: no individual statistics
- mgolf / toledo: no individual statistics
- wgolf / akron: no individual statistics
- wgolf / bowlinggreen: no individual statistics
- wgolf / centralmichigan: no individual statistics
- wgolf / kentstate: no individual statistics
- wgolf / ohio: no individual statistics
- wgolf / toledo: no individual statistics
- wgolf / westernmichigan: no individual statistics
- wlax / detroitmercy: no individual statistics
- wlax / robertmorris: no individual statistics
- wlax / youngstownstate: no individual statistics
- rowing / delaware: no roster rows
- rowing / temple: no roster rows
- rowing / toledo: no roster rows
- wsoc / ohio: no roster rows
- mten / drake: no individual statistics
- wten / ballstate: no individual statistics
- wten / miamioh: no individual statistics
- wrestling / bloomsburg: no individual statistics
- wrestling / clarion: no individual statistics
- wrestling / edinboro: no individual statistics
- wrestling / georgemason: no roster rows
- wrestling / lockhaven: no individual statistics
- wrestling / rider: no individual statistics
- wrestling / siuedwardsville: no individual statistics

## Source authorization and redistribution

- **Road to Nationals** — public_pages. public JSON endpoints used by the public score pages. Public meet scores; cite Road to Nationals. robots.txt requests crawl-delay 30; keep requests sparse.
- **SwimCloud** — public_api. public JSON API used by SwimCloud top-times pages. Public top times; cite SwimCloud; do not bulk redistribute. Rate limited (HTTP 429); exponential backoff and incremental refresh required.
- **TFRRS** — public_pages. public team, meet and performance-list pages. Public results; cite TFRRS; respect bot policy. Use browser headers and sparse incremental requests; do not bypass bot protection.
- **Golfstat** — public_pages. public tournament leaderboards. Public leaderboards; cite Golfstat. Only events linked from official school schedules are requested.
- **Scoreboard by Clippd** — public_pages. public tournament leaderboards (scoreboard.clippd.com). Public NCAA tournament results; cite Scoreboard by Clippd. Do not scrape authenticated Coach Portal or Partner API without credentials.
- **School athletics sites (Sidearm)** — school_published. official institutional roster, schedule and cumulative stats pages. Published by each member institution. Respect school site availability; keep requests spaced.
- **ncaa.com data API (ncaa-api.henrygd.me)** — public_api. public API. Public NCAA statistics; cite ncaa.com. Keep requests spaced.
- **getsomemaction.com** — conference_published. official conference standings pages. Published by the Mid-American Conference. Keep requests spaced.
- **FloWrestling** — restricted_not_authorized. no authorized API credentials; robots.txt restricts general crawling. Not authorized in this round. Do not scrape or bypass access controls; use official school sources instead.
- **Trackwrestling** — restricted_not_authorized. no public API; direct automated requests return HTTP 406. Not authorized in this round. Do not bypass access controls; Trackwrestling directs users to FloWrestling. Use official school sources instead.

