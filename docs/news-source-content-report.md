# News source content and RSS report

Date: January 2, 2027. App version: `2.2.0`.

This report records the live RSS and structured-content audit used by the native
article reader. The machine-readable policy list is
[`shared/newsSources.ts`](../shared/newsSources.ts); each entry can be changed
individually. The wider rights register is
[`docs/ip-content-rights-register.md`](ip-content-rights-register.md).

## Policy definitions

| Policy | Reader behavior | Publisher page request? |
|---|---|---|
| `authorized-full` | Shows the complete story when it is available from full RSS, the publisher's structured story API, or an authorized source page. Falls back to the feed excerpt with a notice if complete text cannot be read. | Only for the schools/conference configured for API/page reading; By The Belt uses RSS only. |
| `feed-excerpt` | Shows only the feed-provided description/excerpt and a link to the original. | Never automatically. |
| `summary-only` | Shows the headline, source, date, short summary when present, and a link to the original. | Never automatically. |
| `awaiting-permission` | Shows only the feed-provided description/excerpt while full republication waits for recorded permission. | Never automatically. |

Card summaries stay capped at 200 characters. Article blocks, metadata and the
card summary live in separate fields in a separate `news-content:*` store. The
publisher browser opens only when the reader taps the explicit original-source
link.

## Source-by-source findings

### MAC school athletics sites (12)

All 12 school RSS feeds (`/rss?path=general`) returned HTTP 200 with 10 items.
Every one carried a `description` excerpt (roughly 12 to 1,012 characters), an
image through media/enclosure/inline HTML, and no `content:encoded`. The RSS
list API at `/api/v2/stories` returns only a teaser (`content: null`); the
Sidearm story detail endpoint `/api/v2/stories/{contentId}` returns the full
HTML story plus byline, date and image for the 11 schools that answer it.

| Source | RSS content found | Policy | Complete story source | Permission status | Notes |
|---|---|---|---|---|---|
| Akron (`gozips.com`) | Excerpt only; image; author/date | `authorized-full` | Sidearm story detail API | Existing native-reader allowlist; no written permission record | Live reader returned 44 blocks from API. |
| Ball State (`ballstatesports.com`) | Excerpt only; image; author/date | `authorized-full` | Sidearm story detail API | Same | Live reader returned 27 blocks. |
| Bowling Green (`bgsufalcons.com`) | Excerpt only; image; author/date | `authorized-full` | Sidearm story detail API | Same | Detail API verified during audit. |
| Buffalo (`ubbulls.com`) | Excerpt only; image; author/date | `authorized-full` | Sidearm story detail API | Same | Live reader returned 47 blocks. |
| Central Michigan (`cmuchippewas.com`) | Excerpt only; image; author/date | `authorized-full` | Sidearm story detail API | Same | Some short stories have few blocks. |
| Eastern Michigan (`emueagles.com`) | Excerpt only; image; author/date | `authorized-full` | Sidearm story detail API | Same | Live reader returned 19 blocks. |
| Kent State (`kentstatesports.com`) | Excerpt only; image; author/date | `authorized-full` | Sidearm story detail API | Same | Live reader returned 20 blocks. |
| UMass (`umassathletics.com`) | Excerpt only; image; author/date | `authorized-full` | Sidearm story detail API | Same | Live reader returned 28 blocks. |
| Miami (OH) (`miamiredhawks.com`) | Excerpt only; image; author/date | `authorized-full` | Sidearm story detail API | Same | Live reader returned 7 blocks. |
| Ohio (`ohiobobcats.com`) | Excerpt only; image; author/date | `authorized-full` | Sidearm story detail API | Same | Live reader returned 48 blocks. |
| Toledo (`utrockets.com`) | Excerpt only; image; author/date | `authorized-full` | Sidearm story detail API | Same | Sidearm API returns current stories even though RSS is shallow. |
| Western Michigan (`wmubroncos.com`) | Excerpt only; `all` plus sport RSS paths; image | `authorized-full` | Authorized story page extraction | Same | Sidearm story API unavailable; live reader returned 15 blocks from page. |

### Conference and independent MAC coverage

| Source | RSS content found | Policy | Complete story source | Permission status | Reader result |
|---|---|---|---|---|---|
| Mid-American Conference (`getsomemaction.com`) | No RSS endpoint (`/rss?path=general` HTTP 404). Homepage component JSON gives headline, date, teaser and image. | `authorized-full` | Authorized story page extraction | Existing native-reader allowlist; no written permission record | Live reader returned 9 full blocks from page. |
| By The Belt (`bythebelt.com`) | Ghost RSS with 15 items; description ~92 chars and `content:encoded` ~12,582 chars of full HTML. | `authorized-full` | RSS `content:encoded` | Existing native-reader allowlist; no written permission record | Live reader returned 37 full blocks with headings, lists and images; **no publisher page request**. |

### National Media outlets

| Source | RSS content found | Policy | Permission status | Reader result |
|---|---|---|---|---|
| CBS Sports | Direct CFB and CBB RSS feeds, 36 items each. Description ~100–185 chars; enclosure images and `dc:creator`; **no `content:encoded`**. | `feed-excerpt` | No written permission for full text; feed excerpt only | Feed excerpt blocks and attribution, with original-source link. |
| Yahoo Sports | Direct CFB RSS, 50 items. Description ~477 chars and **`content:encoded` ~4,936 chars of full HTML**. | `awaiting-permission` | Full RSS text is **not enabled** without recorded permission | Description excerpt only; permission notice and original-source link. |
| Athlon Sports | Direct RSS, 50 items. Description ~158 chars and **`content:encoded` ~14,065 chars of full HTML**; media images. | `awaiting-permission` | Full RSS text is **not enabled** without recorded permission | Description excerpt only; permission notice and original-source link. |
| FootballScoop | Direct RSS, 10 items with title, link, guid, category, `dc:creator`, `pubDate`; **no description or content**. | `summary-only` | No body in feed | Headline, source, author/date and original-source link. |
| ESPN | Direct feed blocked; Google News supplies the story link. | `summary-only` | Aggregator link only | Headline, source, date, summary line and original-source link. |
| AP News | Direct feed blocked; Google News supplies the story link. | `summary-only` | Aggregator link only | Headline, source, date, summary line and original-source link. |
| 247Sports | Google News link. | `summary-only` | Aggregator link only | Headline, source, date, summary line and original-source link. |
| On3 | Google News link. | `summary-only` | Aggregator link only | Headline, source, date, summary line and original-source link. |
| Google News | Queries return 100 items each. Description holds Google links/source only; no article body or image. | `summary-only` | Aggregator link only | Headline, attributed outlet, date, summary line and original-source link. |

### Fan blogs

| Source | RSS content found | Policy | Reader result |
|---|---|---|---|
| Ball State of the Union (Substack) | 6 items; `content:encoded` ~11,941 chars and description ~64 chars. | `feed-excerpt` | `fanBlogService` builds a capped native preview (maximum 1,200 words) with author/date/image and an explicit original-post link. |
| BG Football Talk (Medium) | 10 items; `content:encoded` ~3,803 chars, no description, 2 images. | `feed-excerpt` | Same capped native fan-blog reader and explicit original-post link. |

Fan blog feeds carry full HTML, but the app deliberately treats them as
feed-excerpt previews because no written full-republication permission is
recorded. Tapping a fan blog card opens the native `/blogs/:source/:slug` page;
the original platform page opens only from the explicit original-post button.

## Direct answers

- **Full-text RSS available:** By The Belt, Yahoo Sports and Athlon Sports
  (plus Substack/Medium fan-blog feeds, which are capped as previews).
- **Require permission before full-text display:** Yahoo Sports and Athlon
  Sports (`awaiting-permission`); fan blogs remain capped previews. No written
  publisher permission records exist in the repository, so no other publisher
  is newly treated as authorized for full-text RSS reproduction.
- **Only summaries or short excerpts in RSS:** all 12 school feeds (excerpts,
  with full text separately available from Sidearm detail APIs or authorized
  pages), the Mid-American Conference (no RSS; teaser plus authorized page),
  CBS Sports (short excerpt), FootballScoop (headline/author only), and
  ESPN/AP/247Sports/On3/Google News (headline and aggregator summary only).
- **Complete story sources used for `authorized-full`:** Sidearm story detail
  API for 11 schools, authorized page extraction for Western Michigan and the
  conference, and By The Belt RSS `content:encoded` without a page request.

## Permission changes

Edit the relevant entry in `shared/newsSources.ts` when a publisher grants or
revokes permission, or when a feed changes format. For example, moving Yahoo
Sports or Athlon Sports to `authorized-full` with `articleSource: "rss"` enables
their existing `content:encoded` bodies immediately; no global switch is
needed. `NEWS_READER_MODE=summary` remains only an emergency process-wide cap
that downgrades `authorized-full` to feed excerpts; it never unlocks full text.

## Live verification performed

On January 2, 2027 the local API was exercised against all 12 school feeds,
the conference feed, By The Belt, and National Media:

- Every school, the conference and By The Belt returned native reader payloads
  with `fullText: true`, the expected source policy, and no automatic publisher
  browser.
- National Media returned only the configured excerpt/summary/awaiting-permission
  responses. No non-authorized publisher page was requested.
- Card summary lengths stayed at or below 200 characters for every tested feed.
- Physical iOS/Android execution and signed TestFlight/Play builds were not
  available in this workspace and remain **NOT VERIFIED**; automated web/API
  checks and native build workflows cover the rest.
