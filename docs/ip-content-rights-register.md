# Intellectual property and content rights register

Status: Mobile #MACtion 2.2.0, December 31, 2026. This consolidates the rights
review. It is not legal advice.

## 1. Content use changes in 2.2.0

- **News reader:** the default is now preview-only. `articleService.ts` caps
  preview data at two blocks and 480 characters; the client does not stop at a
  preview screen. Full text in the themed reader is used only when the owner
  sets `NEWS_READER_MODE=full` after written rights are established. All other
  stories automatically open the complete original publisher page in the
  shared in-app browser, preserving ads, attribution, subscriptions and
  paywalls. This resolves the mismatch between the Terms (which described
  summaries) and the reader (which showed full articles).
- **Offline cache:** the cache prefix moved from `mac-cache:v2:` to
  `mac-cache:v3:`, so old cached full articles are no longer served. The app
  ignores old entries.
- **Hall of Fame:** names, classes, schools and sports come from the official
  MAC Hall of Fame page (`getsomemaction.com/hof.aspx`). New inductees get a
  short note adapted from the first sentence of the official bio and a link to
  that bio; existing notes are kept. The app discloses that notes are adapted
  from the official bio and does not claim them as original prose. Review
  excerpting and derivative-use questions before commercial distribution.
- **Fan blogs:** preview blocks remain capped; tapping a post opens the
  original blog post in the shared in-app browser.

## 2. Rights register

| Item | Source | Rights holder | Current use | Terms documented | Authorization | Outstanding review | Fallback |
|---|---|---|---|---|---|---|---|
| Original code | `client/`, `server/`, `shared/`, `scripts/`, `ios/`, `android/` | Repository author; no assignment record | Runs app and API | `package.json` says MIT; no `LICENSE` file | No written assignment found | Confirm ownership, contributor assignments, license scope | Keep repo private or add approved license |
| App branding and artwork | `public/maction-logo.svg`, icons, splash | Author not recorded | Branding | No license record | No | Confirm authorship | Replace with original artwork |
| MAC branding | Local MAC shield files | Mid-American Conference | Conference identity | Disclaimer only | No | Trademark review | Remove shield assets |
| School and affiliate logos | `public/school-logos/`, `attached_assets/`, widget assets | Schools, affiliates, opponents | Team identification | No local license records | No | Record provenance and nominative-use position | Monograms |
| Sports data | ESPN, NCAA, MAC, school Sidearm | ESPN, NCAA, MAC, schools | Scores, schedules, stats | Public access only | No | Review terms and commercial use | Official sources or licensed data |
| School and fan news feeds | Sidearm/RSS, By The Belt | Publishers | Titles, previews, links | No written permission | No | Review feed and image terms | Links only |
| Full-text articles | Publisher pages | Publishers | Preview-only by default; full only with `NEWS_READER_MODE=full` | Unauthorized, non-native and preview stories automatically open the complete original page in the shared in-app browser, preserving ads and paywalls | No for full-text republication | Keep preview default unless written rights; do not globally enable full extraction | Automatic in-app browser plus optional external browser fallback |
| National media | Google News RSS and direct RSS | Outlets, Google News | Headlines, summaries, links | Not legally reviewed | No | Review redistribution terms | Headlines and links only |
| Fan blogs | Substack, Medium RSS | Authors, platforms | Short previews, links | Operational notes only | No | Confirm preview length and platform terms | Short excerpt and link |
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

1. Full article text if `NEWS_READER_MODE=full` is used.
2. Local MAC and school logo files and bundled Live Activity logos.
3. Radio stream playback and the LeanStream proxy.
4. Fight song and alma mater lyrics.
5. Podcast artwork and show metadata.
6. Record-book and Wikipedia-derived historical text.
7. Restaurant and venue descriptions in `macLocalEats.ts`.
8. All sports data feed terms (ESPN, NCAA, Sidearm).
9. The MIT declaration and repository license.
