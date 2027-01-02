# Intellectual property and content rights register

Status: Mobile #MACtion 2.2.0, January 2, 2027. Internal working record for the
owner and counsel; not legal advice. This register revises the public legal
language and records the owner's reported institutional permissions. It does
not change any publisher policy in `shared/newsSources.ts`, repository
visibility, ownership structure or code licence.

## 0. Owner-reported institutional authorization (January 2027)

The owner reports that participating schools supplied athletic branding assets,
institutional news feeds and related information directly to Mobile #MACtion
with their knowledge and authorization. That statement is recorded here as
owner-reported. The private permission correspondence, emails, letters or
agreements are not stored in this repository; retain them privately in the
owner's permission file and production handover records.

**Evidence and scope must be kept per school.** For each participating school,
record privately:

- institution, contact or decision maker, date and method of authorization;
- specific branding files, feed URLs, article content, images or data supplied;
- permitted uses: app display, Live Activity or widget display, resized or
  derived assets, local caching, server snapshots, complete article text,
  excerpts, social or marketing use, commercial use and transfer or change of
  control;
- attribution, restrictions, revocation or termination terms, and any expiry;
- reviewer, review date and link to the private evidence file.

Do not commit private permission evidence, contact details or licence letters
to this public repository.

### What the owner reports versus what remains separate

| Category | Owner-reported status | Scope to confirm privately | Current handling |
|---|---|---|---|
| School branding assets supplied by participating schools (logos, marks, wordmarks) | Furnished directly by participating schools with knowledge and authorization, as reported by the owner | Which schools and files; app and Live Activity/widget use; resized or derived copies; commercial use, transfer and termination | Keep assets; record each school's permission scope privately before relying on it for transfer or wider promotion |
| Institutional news feeds and related school information | Furnished directly by participating schools with knowledge and authorization, as reported by the owner | Feed source, full-text versus excerpt or summary, images, caching, server snapshots, retention, commercial use and transfer | Public terms now describe institutional sources furnished with authorization; code policies in `shared/newsSources.ts` are unchanged |
| School athletic information from school sources (schedules, scores, standings, statistics) | Related information supplied with institutional feeds, as reported by the owner; confirm scope for each school | Caching, derived standings and #MSCnarios calculations, redistribution and transfer | Keep existing source handling; confirm scope privately |
| School logos copied into the Live Activity widget | Owner-reported school assets; widget use depends on the scope of each school's permission | Whether widget, Live Activity and derived copies are covered for each school | Confirm per school; keep monogram fallback if a school's scope does not cover widget use |
| Opponent, affiliate or non-conference logos not supplied by a participating school | Not covered by another school's institutional permission without a recorded source or permission | Source and permission for each opponent/affiliate asset and remote image | Keep source review open; use monograms where permission is not established |
| Mid-American Conference branding | Separate from participating-school permissions; no conference authorization is recorded in this repository | Conference trademark licence, permission or nominative-use position | Keep existing review open; do not treat school permissions as conference authorization |
| Independent media providers (conference and national outlets, Google News, By The Belt, fan blogs, podcasts) | **Not authorized by institutional school permissions.** Each provider needs its own permission record | Separate publisher permission and terms for feed use, images, excerpts and complete text | **Do not classify an independent media provider as authorized solely because institutional school permissions exist.** Keep current `shared/newsSources.ts` policies unchanged in this round |

The public Terms and Privacy Policy state that certain institutional materials
were furnished directly by participating institutions with their knowledge and
authorization. That wording does not assert that every school supplied every
asset or every feed, and it does not extend to independent media providers.

## 1. Content use changes in 2.2.0

- **Native article reader:** every story tap opens the themed native reader
  instead of automatically loading a publisher webpage. The reader shows the
  headline, date, attribution, permitted image, sanitized article blocks,
  Share and an explicit original-source link. Publisher pages open in the
  shared in-app browser only when the reader taps that original-source link.
- **Per-source permissions:** `shared/newsSources.ts` sets each publisher to
  `authorized-full`, `feed-excerpt`, `summary-only` or `awaiting-permission`.
  Complete text is shown only for `authorized-full` sources: school stories
  from the Sidearm detail API or authorized page (12 school sources), the
  conference from its authorized page, and By The Belt from RSS
  `content:encoded`. Other sources show only their permitted feed excerpt or
  summary. Yahoo Sports and Athlon Sports carry full `content:encoded` in RSS
  but stay `awaiting-permission`; see `docs/news-source-content-report.md`.
  `NEWS_READER_MODE=summary` is only an emergency cap for full-text sources;
  there is no global full mode. These code policies are not changed by the
  January 2027 legal revision.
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

Status legend: **Owner-reported** means the owner reports the school supplied
assets or feeds with authorization; evidence stays private and scope must be
confirmed per school. **Not covered** means institutional school permissions
do not extend to the provider. **Unresolved** means no permission record is in
this repository.

| Item | Source | Rights holder | Current use | Terms documented | Authorization status | Outstanding review | Fallback |
|---|---|---|---|---|---|---|---|
| Original code | `client/`, `server/`, `shared/`, `scripts/`, `ios/`, `android/` | Repository author; no assignment record | Runs app and API | `package.json` says MIT; no `LICENSE` file | No written assignment found | Confirm ownership, contributor assignments, license scope | Keep repo private or add approved license |
| App branding and artwork | `public/maction-logo.svg`, icons, splash | Author not recorded | Branding | No license record | No | Confirm authorship | Replace with original artwork |
| MAC branding | Local MAC shield files | Mid-American Conference | Conference identity | Disclaimer only | No conference authorization recorded; not covered by school permissions | Trademark review | Remove shield assets |
| School and affiliate logos supplied by schools | `public/school-logos/`, `attached_assets/`, widget assets | Participating schools | Team identification | Public legal text says school-supplied assets were furnished with authorization; no private records in repo | Owner-reported for supplied school assets; evidence and scope private per school | Confirm asset list and scope per school; check opponent and affiliate assets separately | Monograms |
| Opponent and affiliate logos | Local library and remote image URLs | Opponent schools, affiliates, ESPN, Sidearm CDNs | Team identification | No local license records | No | Record provenance and permission | Monograms |
| Sports data | ESPN, NCAA, MAC, school Sidearm | ESPN, NCAA, MAC, schools | Scores, schedules, stats | Public access only; owner reports school-supplied related information with authorization | Unresolved for ESPN, NCAA and MAC; owner-reported only for school-supplied information, scope to confirm | Review terms and scope of each source | Official sources or licensed data |
| School news feeds | School Sidearm/RSS | Participating schools | Card summaries, native reader excerpts/full for configured school sources, links | Per-source policy in `shared/newsSources.ts` and `docs/news-source-content-report.md`; public legal text reflects school-supplied feeds with authorization | Owner-reported for participating school feeds; private evidence and scope per school (feed, full text, images, caching, commercial use, transfer) | Confirm scope per school before relying on it for full text or transfer | Native reader feed excerpt/summary plus explicit original-source link |
| Full-text school articles | School Sidearm detail API or authorized pages | Participating schools | Native reader complete text for the 12 school sources; all others follow their source policy | Per-source policy documented; no global full switch; publisher page opens only on explicit original-source tap | Owner-reported school authorization for supplied feeds/information; confirm each school's scope covers complete text, images and caching | Archive private evidence per school; change only that school's policy if scope does not cover it | Native reader permitted excerpt/summary with notice and explicit original-source link |
| Conference news and site content | `getsomemaction.com` | Mid-American Conference | Native reader full text under current conference policy | Per-source policy in `shared/newsSources.ts` and `docs/news-source-content-report.md` | Not covered by institutional school permissions; no conference authorization recorded | Obtain separate conference permission or adjust policy | Native reader excerpt/summary and explicit original-source link |
| By The Belt | `bythebelt.com` RSS `content:encoded` | By The Belt (independent publisher) | Native reader complete text under current source policy | Per-source policy in `shared/newsSources.ts`; direct RSS audited in `docs/news-source-content-report.md` | Not covered by institutional school permissions; no written permission record in repo | Obtain independent publisher permission or adjust policy | Native reader excerpt/summary and explicit original-source link |
| National media | Google News RSS and direct RSS | Outlets, Google News | CBS excerpt; Yahoo/Athlon awaiting permission (excerpt only despite full RSS); FootballScoop/ESPN/AP/247Sports/On3/Google News summaries and links | Per-source policy in `shared/newsSources.ts`; direct RSS and Google News audited | Not covered by institutional school permissions; no written full-text permission for Yahoo/Athlon | Record written permission before promoting any outlet to `authorized-full` | Native reader summary/excerpt and explicit original-source link |
| Fan blogs | Substack, Medium RSS | Authors, platforms | Capped native preview (max 1,200 words), attribution and link; original opens explicitly | Operational notes only | Not covered by institutional school permissions; no permission record | Confirm preview length and platform terms | Native fan-blog reader preview and explicit original-post link |
| Podcasts | Public RSS feeds | Show owners | Listings and playback | No permission record | Not covered by institutional permissions | Review feed, artwork, player terms | Directory links |
| Radio | School and provider streams; LeanStream proxy | Schools, stations, providers | Playback and proxy | No rebroadcast permission | Unresolved; confirm separately from school asset/feed authorization | Confirm playback and proxy rights | External link |
| YouTube highlights | MAC YouTube channel RSS, embed player | MAC/uploaders, YouTube | Titles, thumbnails, embedded playback | YouTube/Google terms apply | Not covered by institutional permissions; no written review | Review embed and feed terms | Link to YouTube |
| Fight songs and lyrics | `macSchoolSounds.ts` | Composers, publishers, schools | Lyrics displayed | No reprint permission | Unresolved; confirm separately | Confirm permission or replace | Official school links |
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
  approval. Do not change it as part of the legal language revision.

## 4. Rights-holder inquiry procedure

The public procedure is in Terms of Use section 9 and in the Copyright &
Content Rights support category. It applies to participating institutions,
content providers and other rights holders.

- **Contact:** the support address in `shared/legal.ts`
  (`Mobilemaction@gmail.com` by default), with subject
  "Mobile MACtion content rights request".
- **Information requested:** identification of the material; its location in
  the app or website, including a relevant link or screenshot where available;
  identification of the applicable rights holder; the basis for the inquiry or
  requested correction; the action requested; and contact information for
  correspondence.
- **Review:** the operator evaluates the matter under applicable law, relevant
  permissions and the circumstances, and may modify, restrict, temporarily
  suspend or remove disputed material while the inquiry is evaluated.
- **No admission:** submission of an inquiry does not constitute an admission
  of infringement, liability or wrongdoing by any party.
- **Record and escalation:** keep the date, decision and action in the private
  support record. Unresolved disputes go to the owner and counsel. The public
  text does not claim statutory notice-and-takedown compliance beyond the
  process the operator can administer.

## 5. Items requiring private evidence or legal review before commercial distribution

1. School-by-school authorization evidence and scope covering branding assets,
   institutional feeds, complete article text, images, caching, Live Activity
   use, commercial use and transfer. Keep the evidence private.
2. Independent media permissions, separately from school authorizations:
   conference content, By The Belt, national outlets, Google News and fan
   blogs. Do not infer authorization from institutional school permissions.
3. Opponent, affiliate and conference marks, including the MAC shield as app
   icon and "MACtion" in the app name.
4. School logo copies in the Live Activity widget to the extent a school's
   permission scope does not cover widget or derived uses.
5. Radio stream playback and the LeanStream proxy.
6. Fight song and alma mater lyrics.
7. Podcast artwork and show metadata.
8. Hall of Fame adapted notes, record-book and Wikipedia-derived historical
   text.
9. Restaurant and venue descriptions in `macLocalEats.ts`.
10. All sports data feed terms not covered by school-supplied information
    (ESPN, NCAA, MAC and third-party feeds), plus caching and commercial use.
11. The MIT declaration, missing `LICENSE` file and repository ownership.
12. Final attorney review and owner approval of the January 2027 legal wording
    before store publication.
