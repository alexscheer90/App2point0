# News & Multimedia audit — January 1, 2027

Live audit run at about 23:45 UTC on January 1, 2027, using the same service
code as the app (server fetches with the app user agent, no proxy or bypass).
No theme, branding, color or navigation changes were made.

## Source results

### School athletics sites (12)

All 12 school feeds answered. Each school feed now returns 80 recent stories,
sorted by publication date, and every item belongs to that school and points
to its own `/news/` page.

| School | Provider after audit | Latest story (UTC) | Notes |
| --- | --- | --- | --- |
| Akron | Sidearm `/api/v2/stories` | 2027-01-01 15:11 | 35 stories carry an API byline |
| Ball State | Sidearm | 2027-01-01 14:48 | API byline empty on current items; article page has none either |
| Bowling Green | Sidearm | 2027-01-01 10:10 | 79 stories carry a byline |
| Buffalo | Sidearm | 2027-01-01 13:26 | 22 stories carry a byline |
| Central Michigan | Sidearm | 2026-12-31 14:18 | 77 stories carry a byline |
| Eastern Michigan | Sidearm | 2027-01-01 12:18 | API byline empty |
| Kent State | Sidearm | 2027-01-01 15:46 | Few API bylines |
| Massachusetts | Sidearm | 2027-01-01 13:45 | API byline empty |
| Miami (OH) | Sidearm | 2026-12-31 18:30 | API byline empty |
| Ohio | Sidearm | 2027-01-01 10:00 | Few API bylines |
| Toledo | Sidearm | 2026-12-31 16:00 | RSS fallback is old (2024); Sidearm stays primary |
| Western Michigan | Sidearm API 404; RSS `all` + sport paths | 2027-01-01 19:34 | `all` adds hockey and soccer; previous paths missed them |

Issues found and fixed for school feeds:

- **Promo redirects broke the reader.** Many Sidearm story records have a
  `redirectAbsoluteUrl` to gameday, tickets, giving pages or other non-news
  pages. The feed kept them and the article reader returned 422. Such records
  are now left out; a same-site `/news/` redirect is kept as the article link.
- **Old general-only RSS missed current sports.** Western Michigan's API is
  gone (404), and its old RSS path list left out hockey and soccer. The feed now
  reads `all`, `general`, football, men's and women's basketball, baseball,
  softball, hockey and soccer. RSS items also keep `<category>` as the sport,
  `<dc:creator>`/`<author>` as the author and media/enclosure images.
- **Byline was ignored.** Sidearm `byline` values are now kept on feed items
  and shown in the story dialog and article page.
- **Sorting and duplicates.** All feeds use one canonical URL/title key
  (`shared/newsIdentity.ts`), remove tracking parameters, remove duplicates and
  sort by publication date, never by retrieval time.

### Mid-American Conference (new feed)

The conference site has no `/api/v2` or RSS feed. Its homepage embeds its top
stories in `var component = {"type":"stories", ...}` blocks. The app now reads
that fixed homepage, takes only same-site `/news/` stories, removes duplicate
promos and sorts by publication date. Live result: 13 current stories, latest
January 1, 2027 at 10:34 UTC, with sport, image, teaser and source
"Mid-American Conference". The News dropdown includes **Mid-American
Conference**, and the feed is part of All News and conference-wide filters.

### By The Belt

Ghost RSS works and is current: 15 stories, latest January 1, 2027 at 02:30 UTC.
`dc:creator` is now stored as the author (for example J.H. Jimenez). Ghost
article pages supply schema.org author and publisher, `og:image` and
`article:published_time`; all are retained by the reader.

### National Media

Live result: 24 stories, latest January 1, 2027 at 21:38 UTC. All ten provider
tasks (CBS football, CBS basketball, Yahoo, Athlon, FootballScoop and four
Google News searches) answered. Sources present: Yahoo 10, ESPN 5, AP News 2,
CBS Sports 2, Athlon Sports 2, FootballScoop 2, 247Sports 1. On3 produced no
recent matching story this run; its provider call was healthy.

Issues found and fixed:

- **UMass Lowell false positive.** A Google News ESPN highlight for UMass Lowell
  matched the broad `\bumass\b` rule. UMass Lowell, Boston, Dartmouth, Worcester
  and the medical school are now excluded; only UMass Amherst matches.
- **Outdated Athlon URL.** `https://athlonsports.com/rss` redirects to the
  current `https://athlonsports.com/.rss/feed/9db4117d-e675-45b8-9cc8-fc643d436321.xml`.
  The direct feed address is now stored.
- **Bylines.** Direct outlet feeds supply `dc:creator` (CBS, Athlon,
  FootballScoop); those names are kept. Google News items and Yahoo's empty
  creator tag do not supply an author, so the card shows the outlet only.
- **Expired cache blocked requests.** An expired national cache used to wait
  for the network. It now returns saved stories at once and refreshes in the
  background. The `national-news` background task forces a refresh every 15
  minutes. A failed refresh stays marked stale until a later success, without
  showing an error while saved stories remain.
- **Duplicate provider ids.** CBS has two feeds and both used `cbs:rss` as the
  status id; they are now `cbs:rss:1` and `cbs:rss:2`.

### Fan blogs

Both public RSS feeds answered HTTP 200 on January 1, 2027, with 11 listed
posts in total. Both blogs are currently dormant, not broken:

- Ball State of the Union (Substack): latest post September 29, 2026.
- BG Football Talk (Medium): latest post November 19, 2026.

Changes:

- Posts are sorted by publication date and limited to the newest six per blog.
- Author falls back to standard `<author>` and iTunes author tags as well as
  `dc:creator`.
- Expired memory caches return saved posts at once and refresh in the
  background. On a cold start the archive is shown first and the feed refreshes
  in the background. A failed feed keeps the last good posts and waits 60
  seconds before the next try.
- The `fan-blogs` background task forces a refresh every 15 minutes.
- The page names an unavailable blog without technical detail; if some posts
  remain, no error is shown. Each blog card shows its latest post date, with
  **No new posts since `<date>`** when the newest post is older than 60 days.
- Fan blog post pages have a share button for the in-app post link.

## Article reading and sharing checks

The latest story from each school feed, By The Belt and the conference was
opened through the article service in default preview mode:

- 14 of 14 opened (12 schools, By The Belt and the conference) and returned a
two-block publisher preview (371–481 characters) plus title, source and lead
image. Short table fragments at the top of game notes are skipped when fuller
paragraphs are available, so previews show real story text.
- Authors are retained where the page provides one: Bowling Green, Central
  Michigan, Buffalo, By The Belt and other stories that carry a byline. Pages
  without a byline show source and date only instead of inventing an author.
- Source name comes from `og:site_name`, schema.org publisher, or the known
  host fallback (for example the conference page now reads "Mid-American
  Conference").
- Publication date comes from publisher meta, schema.org `datePublished`,
  story-scoped date elements, then the `/news/YYYY/M/D/` URL date. The generic
  first `<time>` on a page is no longer used. The Ball State story that showed
  January 2 (a scoreboard date) now shows its real January 1 date.
- The article page shows the lead image, byline, source, date and a share
  button for the public `/news/article?url=...` link. News cards already share
  that route; national cards share the outlet link; fan blog pages share
  `/blogs/<source>/<slug>`.
- A sample of 30 lead images across school, conference, By The Belt and
  national feeds answered HTTP 200/206 with an image content type.

## Reliability behaviour verified

- One failed school, outlet or blog does not stop the others: providers run
  independently and partial results merge with the last good list.
- Last good stories are saved in the durable SQLite snapshot store and used on
  startup while a background refresh runs.
- Background refresh tasks: schools/conference/By The Belt every 10 minutes,
  national news every 15 minutes, fan blogs every 15 minutes, each with
  exponential backoff and forced provider checks.
- The News page shows a plain "Some news sources did not refresh. Showing
  saved stories from `<date>`" note only when a refresh has failed and saved
  stories are still on screen. Other saved-copy states stay quiet.

## Offline checks

- `npx tsx scripts/verify-news-experience.ts` (new): Sidearm bylines and
  redirect filtering, WMU RSS category/author/image, conference homepage JSON,
  By The Belt authors, article metadata parsing, feed dedupe/sort/conference
  visibility, share links, national cache-first and fan blog author fallback.
- `npx tsx scripts/verify-national-news.ts`: UMass Lowell exclusions and
  direct-feed bylines added.
- `npx tsx scripts/verify-publisher-preview.ts`: byline, publisher, image and
  scoreboard-date regression check added.
- `npx tsx scripts/verify-fan-blogs.ts`: updated for archive-first cold start
  and forced refresh; cache/status/archive/API checks pass.
- Existing service, notification, release-readiness, stabilization and
  reliability checks pass.
