# Intellectual property audit

Status: Mobile #MACtion 2.2.0, December 31, 2026. Working draft for independent
attorney review. This is not legal advice. Public availability is not treated as
authorization for reuse.

## 1. Executive summary

Mobile #MACtion combines original software and content with third-party marks,
data, media and open-source software. The highest review items are:

1. The MAC shield is the app icon, splash image and Play listing icon.
2. The name "Mobile #MACtion" contains the MACtion name associated with the
   Mid-American Conference.
3. Local school and opponent logos are bundled in the app, web assets and the
   Live Activity widget.
4. The repository says MIT in `package.json` but has no `LICENSE` file, while
   the Terms of Use grant a narrow personal licence.
5. Radio playback/proxying, fight song lyrics and some historical text have no
   permission record.
6. The default news reader is now preview-only, which reduces one high-risk
   item, but full text can be enabled by an owner setting.

## 2. Third-party IP inventory

| Asset or category | Original source | Known or apparent rights holder | Where and how used | Hosted locally, embedded, reproduced or linked | Applicable terms | Written permission | Authorization status | Attorney review concerns |
|---|---|---|---|---|---|---|---|---|
| MAC shield and MAC marks | `public/mac-logo*.png`, `client/src/assets/mac-logo.png`, app icons, splash images, `store-assets/play-icon-512.png` | Mid-American Conference | App icon, splash, branding, conference identity | Hosted locally and reproduced | No trademark licence found | No | Unverified | App icon and use as primary branding may suggest official affiliation or require a trademark licence |
| "MACtion" name | "Mobile #MACtion" app name, wordmark, store listing | Mid-American Conference (apparent) | App name, headings, marketing | Reproduced in text and branding | No licence found | No | Unverified | Likely the highest naming concern; counsel should review nominative use, likelihood of confusion and whether a licence or rename is needed |
| School logos and marks | Local school logo library, ESPN CDN map, widget assets | MAC member schools; some opponents and affiliates | School pages, scores, news, standings, Live Activity widget | Hosted locally and remote images | No licence records for local files; remote provider terms not reviewed | No | Unverified | Nominative identification may be arguable, but bundled copies and widget use need review; confirm source of each local file |
| Non-conference opponent logos | Local library and remote ESPN/Sidearm URLs | Opponent schools, ESPN, Sidearm CDNs | Game cards, details, widget | Hosted locally or loaded remotely | No licence records | No | Unverified | Same as school logos; remote hotlink terms need review |
| Mobile #MACtion wordmark and artwork | `public/maction-logo.svg`, icon exports | Repository owner or unknown author | App branding and marketing | Hosted locally | No authorship record | Not documented | Ownership unverified | Confirm author, assignment and right to transfer |
| App icons and splash screens | Native asset sets, Play icon | Artwork derived from MAC shield; export author not recorded | Device home screen, splash, listing | Hosted locally | No separate licence record | No | Unverified | Flagged for review; do not remove automatically pending counsel |
| Fight songs and alma maters | `client/src/data/macSchoolSounds.ts` | Composers, publishers or schools (varies) | Lyrics displayed in school pages | Reproduced in source and app | No reprint permission | No | Unverified | Lyrics may be protected; obtain permission, replace with links, or restrict |
| Photography and historical imagery | Local images and remote feed images | Publishers, schools, photographers, CDNs | News cards, school pages, history | Hosted locally or loaded remotely | No image licence records | No | Unverified | Confirm source and permission; remote images may require provider terms review |
| News articles, headlines and RSS feeds | School Sidearm, By The Belt, national RSS, Google News | Publishers and authors | Preview in reader; headlines and links in feeds | Preview stored/cached; full story linked externally by default | Feed terms not reviewed | No for full text | Preview-only default; full text unverified | Keep preview default. Review RSS/Google News terms and image thumbnails |
| Fan blog content | Ball State of the Union, BG Football Talk RSS | Blog authors and platforms | Preview blocks and source links | Preview stored; source linked | Substack/Medium terms not reviewed | No | Unverified | Confirm preview length, attribution and removal process |
| Podcast artwork and audio | Public RSS feeds and `client/src/data/macPodcasts.ts` | Show owners and hosts | Episode lists, artwork and playback | Audio played from provider; artwork linked | Provider terms not reviewed | No | Unverified | Review feed, artwork and player terms; keep attribution |
| Radio broadcasts | School and provider streams; LeanStream proxy | Schools, stations and providers | In-app listening and audio relay | Streamed and in some cases proxied | No rebroadcast or proxy permission | No | Unverified | Proxy/rebroadcast rights are a high-priority review item |
| YouTube highlights | MAC YouTube channel RSS, embedded player | MAC, uploaders, YouTube/Google | Titles, thumbnails, embedded playback | Embedded player; no video files hosted | YouTube and Google terms apply | No written review | Unverified | Review embed requirements, branding rules and advertising disclosure |
| Scores, statistics and other data | ESPN, NCAA mirror/GraphQL, MAC and school Sidearm sites | ESPN, NCAA, MAC, schools, mirror operator | Scores, schedules, standings, stats, history | Server-side retrieval and cached | No data agreements or terms review | No | Unverified | Review terms for caching, attribution, redistribution and commercial use |
| Championship history, Hall of Fame and rivalries | MAC/school releases, record books, Wikipedia, official Hall of Fame bios, generated files | Facts generally public; compilations and descriptions may be protected | History, tracker, champions, Hall of Fame | Hosted in app data; Hall of Fame notes are adapted from official bios and link to the full bio | Partial source notes; disclosure says notes are adapted | No written permission for adapted bio text | Partly sourced | Add citations, verify classifications, review excerpting/derivative use and replace adapted notes if required |
| Open-source dependencies | `package.json`, `package-lock.json` | Many authors; mixed licences | Runs app and server | Bundled or external packages | MIT, ISC, Apache-2.0, MPL-2.0, LGPL-3.0-or-later, BSD and others | Yes under package licences | Verified at metadata level; notice review needed | Add third-party notices; review MPL/LGPL obligations and transferability |

## 3. Branding that may suggest official affiliation

- App name "Mobile #MACtion".
- MAC shield as app icon, splash and Play listing icon.
- Use of school logos in the app and Live Activity widget.
- "MAC" in the marketing description and app metadata.
- Fixed disclaimer text now appears in the Privacy Policy, Terms, About card,
  public footer and store listing drafts.

## 4. Assets that may require written authorization

1. MAC shield and MACtion name if the app continues to use them as branding.
2. Local school, affiliate and opponent logo files and bundled widget logos.
3. Radio stream playback and proxy.
4. Fight song and alma mater lyrics.
5. News full text if `NEWS_READER_MODE=full` is used.
6. Historical text, record-book tables and Wikipedia-derived passages.
7. Local restaurant and venue descriptions.
8. Sports data feeds for commercial redistribution.

## 5. Recommended remediation options

- Obtain trademark guidance before public release and before any acquisition
  diligence.
- Consider an original app icon and name if counsel identifies a material
  affiliation or trademark risk.
- Keep the preview-only news reader as the default.
- Replace unlicensed lyrics with official school links if permission is not
  obtained.
- Add per-item source notes and a third-party notices file.
- Do not change the repository licence or visibility without owner approval.
