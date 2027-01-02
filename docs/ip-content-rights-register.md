# Intellectual property and content rights register

Status: Mobile #MACtion 2.2.0, January 2, 2027. This consolidates the rights
review. It is not legal advice.

## 1. Content use changes in 2.2.0

- **Native article reader:** every story tap opens the themed native reader
  instead of automatically loading a publisher webpage. The reader shows the
  headline, date, attribution, permitted image, sanitized article blocks,
  Share and an explicit original-source link. Publisher pages open in the
  shared in-app browser only when the reader taps that original-source link.
- **Per-source permissions:** `shared/newsSources.ts` sets each publisher to
  `authorized-full`, `feed-excerpt`, `summary-only` or `awaiting-permission`.
  Complete text is shown only for `authorized-full` sources: school stories
  from the Sidearm detail API or authorized page, the conference from its
  authorized page, and By The Belt from RSS `content:encoded`. Other sources
  show only their permitted feed excerpt or summary. Yahoo Sports and Athlon
  Sports carry full `content:encoded` in RSS but stay `awaiting-permission`;
  see `docs/news-source-content-report.md`. `NEWS_READER_MODE=summary` is now
  only an emergency cap for full-text sources; there is no global full mode.
- **Offline cache:** reader payloads use a separate versioned cache key and
  the server stores article blocks separately from card summaries under
  `news-content:*` snapshots. Card summaries stay capped at 200 characters.
  Old cached article payloads are ignored.
- **Hall of Fame:** names, classes, schools and sports come from the official
  MAC Hall of Fame page (`getsomemaction.com/hof.aspx`). New inductees get a
  short note adapted from the first sentence of the official bio and a link to
  that bio; existing notes are kept. The app discloses that notes are adapted
  from the official bio and does not claim them as original prose. Review
  excerpting and derivative-use questions before commercial distribution.
- **Fan blogs:** cards open the native `/blogs/:source/:slug` reader with a
  capped feed preview; the original post opens only from the explicit
  original-post link.

## 2. Rights register

| Item | Source | Rights holder | Current use | Terms documented | Authorization | Outstanding review | Fallback |
|---|---|---|---|---|---|---|---|
| Original code | `client/`, `server/`, `shared/`, `scripts/`, `ios/`, `android/` | Repository author; no assignment record | Runs app and API | `package.json` says MIT; no `LICENSE` file | No written assignment found | Confirm ownership, contributor assignments, license scope | Keep repo private or add approved license |
| App branding and artwork | `public/maction-logo.svg`, icons, splash | Author not recorded | Branding | No license record | No | Confirm authorship | Replace with original artwork |
| MAC branding | Local MAC shield files | Mid-American Conference | Conference identity | Disclaimer only | No | Trademark review | Remove shield assets |
| School and affiliate logos | `public/school-logos/`, `attached_assets/`, widget assets | Schools, affiliates, opponents | Team identification | No local license records | No | Record provenance and nominative-use position | Monograms |
| Sports data | ESPN, NCAA, MAC, school Sidearm | ESPN, NCAA, MAC, schools | Scores, schedules, stats | Public access only | No | Review terms and commercial use | Official sources or licensed data |
| School and fan news feeds | Sidearm/RSS, By The Belt | Publishers | Card summaries, native reader excerpts/full for configured sources, links; RSS availability audited | Source-specific policy in `shared/newsSources.ts` and `docs/news-source-content-report.md`; no written permission records | No written records; defaults follow existing allowlist and public feed/API access | Review feed, API and image terms; confirm permission before enabling more sources | Native reader feed excerpt/summary plus explicit original-source link |
| Full-text articles | Publisher pages, Sidearm detail API, RSS `content:encoded` | Publishers | Native reader complete text only for `authorized-full` sources (12 schools, conference, By The Belt); all others excerpt/summary/awaiting permission | Per-source policy documented; no global full switch; publisher page opens only on explicit original-source tap | No written full-text republication records; review `authorized-full` list before commercial distribution | Keep permission records current per source; change only that source's policy | Native reader permitted excerpt/summary with notice and explicit original-source link |
| National media | Google News RSS and direct RSS | Outlets, Google News | CBS excerpt; Yahoo/Athlon awaiting permission (excerpt only despite full RSS); FootballScoop/ESPN/AP/247Sports/On3/Google News summaries and links | Per-source policy in `shared/newsSources.ts`; direct RSS and Google News audited | No written full-text permission for Yahoo/Athlon or fan blogs | Record written permission before promoting any outlet to `authorized-full` | Native reader summary/excerpt and explicit original-source link |
| Fan blogs | Substack, Medium RSS | Authors, platforms | Capped native preview (max 1,200 words), attribution and link; original opens explicitly | Operational notes only | No | Confirm preview length and platform terms | Native fan-blog reader preview and explicit original-post link |
| Podcasts | Public RSS feeds | Show owners | Listings and playback | No permission record | No | Review feed, artwork, player terms | Directory links |
| Radio | School and provider streams; LeanStream proxy | Schools, stations, providers | Playback and proxy | No rebroadcast permission | No | Confirm playback and proxy rights | External link |
| YouTube highlights | MAC YouTube channel RSS, embed player | MAC/uploaders, YouTube | Titles, thumbnails, embedded playback | YouTube/Google terms apply | No written review | Review embed and feed terms | Link to YouTube |
| Fight songs and lyrics | `macSchoolSounds.ts` | Composers, publishers, schools | Lyrics displayed | No reprint permission | No | Confirm permission or replace | Official school links |
| Historical and championship data | `championshipHistory/`, tracker, champions, rivalries | Facts public; compilations may be protected | History pages | Partial source notes | No | Add citations; review record-book and Wikipedia text | Verified facts with source links |
| Hall of Fame entries | MAC official Hall of Fame bios and school sites | Facts public; short notes adapted from official bio text | Short notes adapted from official bio + link | Source noted | No written permission for adapted bio text | Review excerpting/derivative use; replace with original summaries if required | Official bio link |
| Dependencies | `package.json`, `package-lock.json` | Many authors; mixed licenses | Bundled software | Lock metadata complete | Yes under package licenses | Add `THIRD_PARTY_NOTICES`; review MPL/LGPL | Replace incompatible packages |

## 3. Code licensing audit

- `package.json` declares `"license": "MIT"`. There is no `LICENSE`,
  `COPYING` or `NOTICE` file in the repository.
- The repository is public on GitHub and GitHub reports `license: null`.
- The Terms of Use grant a narrow personal licence and prohibit copying and
  distribution. This conflicts with an MIT declaration.
- Open-source components remain under their own licences. The Terms do not
  override them.
- MPL-2.0 packages (`web-push`, `@capgo/capacitor-youtube-player`) and
  LGPL-3.0-or-later packages (`sharp` optional binaries) need notice and
  source-availability review.
- No contributor licence agreement or copyright assignment was found.
- **Recommendation:** decide between proprietary/all-rights-reserved and an
  explicit open-source license. Add a matching `LICENSE` file only after owner
  approval. Do not change the repository license or visibility without owner
  approval.

## 4. Content requiring written authorization or legal review before commercial distribution

1. Complete article text for `authorized-full` sources without recorded written publisher permission; review each entry in `docs/news-source-content-report.md`.
2. Local MAC and school logo files and bundled Live Activity logos.
3. Radio stream playback and the LeanStream proxy.
4. Fight song and alma mater lyrics.
5. Podcast artwork and show metadata.
6. Record-book and Wikipedia-derived historical text.
7. Restaurant and venue descriptions in `macLocalEats.ts`.
8. All sports data feed terms (ESPN, NCAA, Sidearm).
9. The MIT declaration and repository license.
