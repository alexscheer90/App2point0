# Supplemental provider integrations

This document records how MAC athletics statistics use **TFRRS**, **SwimCloud**, **FloWrestling**, and official MAC / institutional (Sidearm) sources as candidate supplemental providers. It defines access limits, ownership, redistribution, permanent identifiers, fallback sources, caching, backfill, and live-result capabilities.

The objective is sustainable automated coverage that does not depend on a single feed, does not bypass access restrictions, and does not slow user-facing app requests. Supplemental ingestion runs only in the scheduled refresh job (`scripts/refresh-sports.mjs` / `scripts/fetch-mac-stats.mjs`); app API routes read committed generated data, never provider websites.

## Provider matrix

| Provider | Sports | Authorization | Auto-discovery | Historical backfill | Incremental refresh | Live results |
| --- | --- | --- | --- | --- | --- | --- |
| **TFRRS** (`tfrrsProvider.mjs`) | Men's/women's track & field, cross country | `public_pages` — public team, performance-list, meet and event result HTML pages | Yes: permanent team slugs → team page meets/top-qualifiers → meet/event links | Cross country backfills up to 3 recent seasons by default (configurable, max 6); track accumulates current season meets | Central cache (short TTL for current pages, immutable historical result pages); stored cross-country seasons are skipped | **No** authorized live feed; current-season pages refresh on the 12-hour active-sport cadence |
| **SwimCloud** (`swimcloudProvider.mjs`) | Women's swimming & diving | `public_api` — public JSON top-times endpoints | Yes: permanent numeric team IDs, computed season IDs, event/page enumeration | Backfills 2 recent seasons by default (configurable, max 6) | Central cache; immutable historical season pages; stored school/season pairs are skipped; pagination stops at `page_count` | **No** authorized live meet feed; current-season top times refresh on the active-sport cadence with a short cache TTL |
| **FloWrestling** (`flowrestlingProvider.mjs`) | Wrestling | `restricted_not_authorized` — no authorized API, robots.txt restricts crawling | Disabled (no network requests) | Not available without authorized access | Not applicable (network disabled); restricted skip is recorded in monitoring | **No** — official school schedules/PDFs remain the fallback |
| **Sidearm / official athletics sites** | Wrestling, golf, tennis, rowing, rosters, schedules | `public_pages` | Existing schedule/roster links from institution hosts | Schedule seasons as published | Existing HTTP policy and caching | No |
| **MAC / NCAA official sources** | Conference standings, official awards, NCAA stats | `public_pages` / `public_api` | Existing integration | Existing history preservation | Existing integration | No |

### FloWrestling and Trackwrestling status

FloWrestling (FloSports) is treated as a candidate provider in the provider registry, but **no data is fetched, scraped, stored or redistributed** because there is no authorized public API or credential for this project and its robots policy restricts general crawling. The adapter makes **zero network requests**. The scheduled refresh records `restricted_not_authorized` in monitoring and continues to use official school wrestling schedule pages and published PDFs, plus MAC/NCAA sources.

Trackwrestling is also not used: it has no public API for this project and returns HTTP 406 to automated requests. Subscriptions, logins, paywalls, rate limits and bot protection are never bypassed.

## Permanent institution and source identifiers

`scripts/lib/providers/institutionRegistry.mjs` is the single registry for every active MAC full member and affiliate. It is independent of generated output so tests, importers and future providers reuse it. Provider-side keys are permanent identifiers, **not** team names:

- **TFRRS:** verified team-page slug template; `{g}` is replaced with `m` or `f`.
- **SwimCloud:** numeric women's team `team_id`.
- **FloWrestling:** intentionally `null`; no provider-side identifier is collected without authorized access. The official athletics host is the fallback key.
- **Sidearm / institutional:** official athletics host.

| Internal id | Institution | MAC role | Official host | TFRRS slug template | SwimCloud team id | Membership sports | Identifier / fallback notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `akron` | Akron | Full member | gozips.com | `OH_college_{g}_Akron` | 209 | See membership registry | Official site / Sidearm |
| `ballstate` | Ball State | Full member | ballstatesports.com | `IN_college_{g}_Ball_State` | 221 | See membership registry | Official site / Sidearm |
| `bowlinggreen` | Bowling Green | Full member | bgsufalcons.com | `OH_college_{g}_Bowling_Green` | 230 | See membership registry | Official site / Sidearm |
| `buffalo` | Buffalo | Full member | ubbulls.com | `NY_college_{g}_Buffalo` | 185 | See membership registry | Official site / Sidearm |
| `centralmichigan` | Central Michigan | Full member | cmuchippewas.com | `MI_college_{g}_Central_Michigan` | — | See membership registry | Official site / Sidearm |
| `easternmichigan` | Eastern Michigan | Full member | emueagles.com | `MI_college_{g}_Eastern_Michigan` | 235 | See membership registry | Official site / Sidearm |
| `kentstate` | Kent State | Full member | kentstatesports.com | `OH_college_{g}_Kent_State` | — | See membership registry | Official site / Sidearm |
| `massachusetts` | UMass Amherst | Full member | umassathletics.com | `MA_college_{g}_UMass_Amherst` | 421 | See membership registry | Official site / Sidearm |
| `miamioh` | Miami (OH) | Full member | miamiredhawks.com | `OH_college_{g}_Miami_OH` | 426 | See membership registry | Official site / Sidearm |
| `ohio` | Ohio | Full member | ohiobobcats.com | `OH_college_{g}_Ohio_U` | 408 | See membership registry | Official site / Sidearm |
| `sacramentostate` | Sacramento State | Full member | hornetsports.com | — | — | football, rowing | Official site / Sidearm |
| `toledo` | Toledo | Full member | utrockets.com | `OH_college_{g}_Toledo` | 319 | See membership registry | Official site / Sidearm |
| `westernmichigan` | Western Michigan | Full member | wmubroncos.com | `MI_college_{g}_Western_Michigan` | — | See membership registry | Official site / Sidearm |
| `appstate` | App State | Affiliate | appstatesports.com | — | — | fhockey | Official site / Sidearm |
| `bellarmine` | Bellarmine | Affiliate | athletics.bellarmine.edu | — | — | fhockey | Official site / Sidearm |
| `jmu` | James Madison | Affiliate | jmusports.com | — | — | fhockey | Official site / Sidearm |
| `longwood` | Longwood | Affiliate | longwoodlancers.com | — | — | fhockey | Official site / Sidearm |
| `delaware` | Delaware | Affiliate | bluehens.com | — | — | rowing, fhockey | Official site / Sidearm |
| `highpoint` | High Point | Affiliate | highpointpanthers.com | — | — | rowing | Official site / Sidearm |
| `temple` | Temple | Affiliate | owlsports.com | — | — | rowing | Official site / Sidearm |
| `bloomsburg` | Bloomsburg | Affiliate | bloomsburgathletics.com | — | — | wrestling | Sidearm schedule/PDF (FloWrestling restricted) |
| `clarion` | Clarion | Affiliate | clariongoldeneagles.com | — | — | wrestling | Sidearm schedule/PDF (FloWrestling restricted) |
| `edinboro` | Edinboro | Affiliate | gofightingscots.com | — | — | wrestling | Sidearm schedule/PDF (FloWrestling restricted) |
| `georgemason` | George Mason | Affiliate | gomason.com | — | — | wrestling | Sidearm schedule/PDF (FloWrestling restricted) |
| `lockhaven` | Lock Haven | Affiliate | lockhavenathletics.com | — | — | wrestling | Sidearm schedule/PDF (FloWrestling restricted) |
| `rider` | Rider | Affiliate | gobroncs.com | — | — | wrestling | Sidearm schedule/PDF (FloWrestling restricted) |
| `siuedwardsville` | SIUE | Affiliate | siuecougars.com | — | — | wrestling | Sidearm schedule/PDF (FloWrestling restricted) |
| `detroitmercy` | Detroit Mercy | Affiliate | detroittitans.com | — | — | wlax | Official site / Sidearm |
| `robertmorris` | Robert Morris | Affiliate | rmucolonials.com | — | — | wlax | Official site / Sidearm |
| `youngstownstate` | Youngstown State | Affiliate | ysusports.com | — | — | wlax | Official site / Sidearm |
| `drake` | Drake | Affiliate | godrakebulldogs.com | — | — | mten | Official site / Sidearm |
| `omaha` | Omaha | Affiliate | omahamavs.com | — | — | mten | Official site / Sidearm |
| `uic` | UIC | Affiliate | uicflames.com | — | — | mten | Official site / Sidearm |

The registry is checked against `EXPECTED_SCHOOLS` and the dated affiliate membership rules in `scripts/lib/macSportMembership.mjs`. A missing institution or membership rule fails the provider verification tests.

## Access, ownership, redistribution and fallback

| Provider | Data access | Ownership | Redistribution / reuse | Restrictions and fallback |
| --- | --- | --- | --- | --- |
| **TFRRS** | Public server-rendered HTML pages at `tfrrs.org`. No login, subscription or API key. | Meet hosts publish results; TFRRS compiles and publishes the result pages. | Public results may be cited with attribution to TFRRS. Do not bulk redistribute, resell or mirror pages. | Respect robots.txt and site terms. Browser headers, sparse requests, rate spacing (180 ms minimum gap), backoff and central cache are required. No access-control or bot-protection bypass. Fallback: official school sites and MAC/NCAA sources. |
| **SwimCloud** | Public JSON endpoints used by SwimCloud top-times pages. No authenticated pages used. | SwimCloud compiles published meet times; schools/meet hosts publish underlying results. | Public top times may be cited with attribution to SwimCloud. Do not bulk redistribute or resell. | Respect HTTP 429 and `Retry-After`; exponential backoff and circuit breaker apply (450 ms minimum gap). Do not bypass Cloudflare, logins or access controls. Fallback: official school sites and MAC/NCAA sources. |
| **FloWrestling** | No authorized credentials or API. Robots restrict crawling. | FloSports/FloWrestling owns the service and compiled results. | **Not authorized.** Do not scrape, copy or redistribute. | Do not bypass subscriptions, logins, robots rules or access controls. Fallback: official school wrestling schedules/PDFs (Sidearm) and MAC/NCAA sources. |
| **Sidearm / official sites** | Public schedule, roster and stats pages on each institution host. | Institutions and Sidearm. | Public attribution; follow each site's terms. | Existing HTTP policy and incremental refresh. Fallback remains available if a supplemental provider fails. |
| **MAC / NCAA** | Public conference pages and NCAA.com data API. | MAC / NCAA. | Attribution; follow source terms. | Existing policy. Used for official standings, awards and stats. |

Each provider module also exports the same metadata as `descriptor`; monitoring stores the authorization registry and reports restricted providers as `skipped` rather than failures.

## Architecture

```
scripts/lib/providers/
  institutionRegistry.mjs   permanent schools, hosts, TFRRS slugs, SwimCloud ids, Flo fallbacks
  providerCache.mjs         persistent shared raw-response cache (TTL, ETag/304, stale fallback)
  runtime.mjs               shared HTTP policy, cache access, season/membership helpers
  tfrrsProvider.mjs         team/meet/event discovery, current track, historical XC, incremental sync
  swimcloudProvider.mjs     team/season/event discovery, pagination, historical backfill, sync
  flowrestlingProvider.mjs  restricted adapter (zero network, restricted monitoring, fallback map)
  index.mjs                 provider registry, capability matrix, factory
```

`scripts/lib/supplementalStats.mjs` keeps the public importer entry points (`importSwimming`, `importTrack`, `importCrossCountry`, `importWrestling`) and delegates provider work to these modules. Provider modules receive the shared upsert/team-block functions so deduplication and history preservation stay in one place.

### Automatic competition discovery

No manual meet URL list is required for normal operation. TFRRS schedule links are read from permanent team pages; the cross-country importer selects the MAC championship and (for the current season) one regular-season invitational discovered on those pages. Track selects up to two regular-season meets per team (indoor/outdoor preferred) and their events. SwimCloud discovers seasons from the date-driven season calendar and enumerates events/pages from the public top-times response. Optional `xcMeetUrls`/environment overrides still exist for special cases but are not needed.

### Backfill and incremental updates

- **TFRRS cross country:** imports up to `tfrrsBackfillSeasons` / `PROVIDER_HISTORY_SEASONS` recent seasons including the current season (default 3, maximum 6). Any past season with stored player/team stats is skipped unless `forceHistory` is set. Historical meet pages are cached immutably.
- **TFRRS track:** current-season team pages, top-qualifier lists and discovered meet events refresh on the short result TTL; completed past seasons remain in player `seasonStats` through the existing history-preservation rules.
- **SwimCloud:** imports up to `swimBackfillSeasons` / `PROVIDER_HISTORY_SEASONS` recent seasons including the current season (default 2, maximum 6). Stored past school/season pairs are skipped. Pagination stops at the reported `page_count` (capped by `swimMaxPages`, default 4).
- **FloWrestling:** no incremental transfer exists until authorized access is granted.

### Central cache and server workload

`providerCache.mjs` stores parsed responses in `scripts/.provider-cache/` (override with `PROVIDER_CACHE_DIR`). Keys are `provider + parse mode + SHA-256 URL`. Entries store `fetchedAt`, `etag`, `lastModified`, status and data.

- Current pages use short TTLs (TFRRS result pages 15 minutes; SwimCloud current pages 15 minutes; team pages 6 hours) and conditional requests (`If-None-Match`, `If-Modified-Since`); HTTP 304 refreshes the timestamp without downloading the body.
- Historical result pages set `immutable: true` and are reused from disk without a network request.
- Concurrent requests for the same key share one in-flight promise.
- If the provider fails or rate-limits and a cached copy exists, the stale cached response is used instead of hammering the provider; cache hits, misses, 304s, stale fallbacks, writes and network requests are counted in run metrics and monitoring `lastRun.cache`.
- The cache directory is gitignored and preserved between workflow runs with `actions/cache@v4`. Raw cache data is never committed. User API routes never call providers, so app latency is unaffected.

### Cross-referencing, deduplication and history

- **Institutions:** provider rows resolve to `schoolId` only through exact normalized alias matches in the institution registry. Unmatched rows are ignored rather than guessed.
- **Seasons/events:** seasons come from `seasonCalendar.mjs`; event keys/stat keys are normalized by the existing TFRRS and SwimCloud parsers. Team blocks are keyed by `schoolId-sportId-season`.
- **Athletes:** `shared/schema.ts` player records carry optional `providerIds` (`tfrrs`, `swimcloud`). `upsertPlayer` matches an existing athlete by provider id (same school/sport), then Sidearm bio id, then normalized name; existing provider ids are never overwritten with a different value. Both XC and track rows attach the TFRRS athlete id from `/athletes/<id>/` links, and SwimCloud rows attach the swimmer id.
- **Duplicates:** validation rejects duplicate provider ids within the same school/sport and forbids storing FloWrestling identifiers. Player identity and roster-bio duplicate checks remain.
- **History:** `preserveSeasonStats` continues to preserve prior seasons; historical providers write labeled season lines (`season: label`) so old performances are kept alongside current stats. Stats keys are merged rather than replaced.

### Live results

None of the three candidate providers exposes an authorized live meet feed for this project. TFRRS and SwimCloud current-season pages are refreshed on the date-driven sport cadence (daily workflow, active sports marked due on a 12-hour cadence) and use short cache TTLs, so results appear promptly after meets but are **not** presented as live. FloWrestling live access is restricted and not used. No polling for live results is added outside the scheduled workflow.

## Adding or changing a provider

1. Add the provider descriptor and module under `scripts/lib/providers/`, using `runtime.mjs` for cache and HTTP policy and `institutionRegistry.mjs` for permanent identifiers.
2. Record authorization, ownership, redistribution, restrictions and fallbacks in the descriptor and `PROVIDER_AUTHORIZATION` in `scripts/lib/dataMonitoring.mjs`.
3. Add tests to `scripts/verify-provider-integrations.mjs` (registry coverage, zero-network restricted behavior, cache/TTL/304/stale fallback, discovery, backfill skip, identity linking and dedupe).
4. Never add a paid subscription, credential bypass or provider fetch in a user request path.

## Verification

`npm run test:services` runs `scripts/verify-provider-integrations.mjs` with the existing data-maintenance suite. It checks institution/affiliate identifier coverage, cache behavior, provider discovery/normalization with mocked HTTP, incremental skips, provider-id deduplication, FloWrestling zero-network behavior, workflow cache configuration and documentation consistency.
