# Content and intellectual property inventory

Status: December 30, 2026. Scope: Mobile #MACtion 2.0.2 in this repository.
The 2.0.2 reliability/security code changes do not change ownership or grant
any new content permissions; every unresolved item below still needs review.

This page lists the main code, content, data, media and third-party items in
the project. It records what the repository shows and what still needs review.
It is not legal advice. "Unresolved" means no permission record or license
notice was found in the repository. The owner or counsel must review those
items before a commercial transfer or a public store release.

## 1. Summary

| Category | Main source | Ownership or permission | Status |
| --- | --- | --- | --- |
| Application code | Original React, Express and Capacitor code in `client/`, `server/`, `shared/` and `scripts/` | Repository author; no assignment or copyright record found | Ownership needs confirmation |
| Branding and app artwork | Local MACtion wordmark, MAC shield files, icons and splash images | MAC and school marks belong to their owners; artwork author not recorded | Unresolved for conference marks |
| School and affiliate logos | Local files in `attached_assets/`, `client/src/assets/`, `public/school-logos/`; ESPN logo map | School marks belong to the schools; local file sources are not recorded; ESPN terms need review | Unresolved |
| Fonts and graphics | System font stack; `lucide-react` and `react-icons` | No bundled font files or web fonts; icon packages have ISC and MIT licenses | Verified for fonts; icons listed below |
| News | School Sidearm pages and RSS, By The Belt, two fan blogs, eight national outlets | Copyright stays with each publisher; full article text is shown in the in-app reader; no permission record found | Unresolved |
| Scores, schedules, standings and statistics | ESPN, NCAA mirror and NCAA GraphQL, MAC and school Sidearm sites | Public feeds are read without a written license or API agreement in the repo | Unresolved for terms |
| Podcasts and radio | Public podcast RSS feeds; school and third-party radio streams | Show owners hold copyright; app plays RSS audio and proxies some streams; permission record not found | Unresolved |
| Highlight video | MAC YouTube channel RSS feed and YouTube player | Uploaders hold copyright; YouTube and Google terms apply; no video files are hosted | Unresolved for terms |
| History, championships, rivalries and songs | MAC record books, MAC and school releases, school Sidearm archives, hardcoded lists | Facts are public records; source notes are not complete for every list and row; song lyrics have no reprint permission record | Partly sourced; unresolved |
| GameDay, dining and tickets | Official school ticket and athletics pages; hardcoded restaurant list | Links point to official pages; restaurant text has no source or verification date fields | Unresolved for freshness |
| Hosting, push and build services | Render, GitHub, Codemagic, Apple, Google, web push | Provider terms apply; no credentials are stored in the repository | Needs terms review |
| Software dependencies | `package.json` and `package-lock.json` | Mixed licenses: MIT, Apache-2.0, MPL-2.0, ISC, Unlicense and others | Needs notice file and review |

## 2. Original application code

- The web client is in `client/src/`. The API and data services are in
  `server/`. Shared schemas, rules and legal text are in `shared/`. Data
  scripts are in `scripts/`.
- UI primitives in `client/src/components/ui/` follow the shadcn/ui and Radix
  pattern. They are local source files, but the files carry no copyright or
  license header. The related packages are listed in `package-lock.json`.
- No file in the repository records an author assignment, copyright notice or
  contributor license agreement. Ownership by the repository owner is assumed
  but not documented.
- `package.json` declares `"license": "MIT"`. There is no `LICENSE`, `COPYING`
  or `NOTICE` file in the repository or in the checked Git history.
- A live GitHub API check on December 30, 2026 reported the repository as
  public with `license: null`. The `MIT` value in `package.json` is therefore
  not matched by a license file that GitHub detects.
- The app Terms of Use in `shared/legal.ts` give readers a personal,
  non-exclusive, non-transferable and revocable license. They also prohibit
  copying, modifying and distributing the app. That is different from a
  general MIT license for the code. The owner must decide what the MIT
  declaration covers and must not treat it as settled until a license file
  and scope are approved.
- The repository is public. That exposes code, hardcoded historical lists,
  song lyrics, logo files and data snapshots to copying. Public visibility
  does not grant rights to school, conference, publisher or artist content.

## 3. Branding, marks and app artwork

- App wordmark and brand graphics: `public/maction-logo.svg`,
  `public/mac-logo.png`, `public/mac-logo-new.png`,
  `public/mac-logo-official.png`, `public/attached_assets/mac-logo.png` and
  `client/src/assets/mac-logo.png`.
- Store and device artwork: `store-assets/play-icon-512.png`, iOS app icon and
  splash image sets under `ios/App/App/Assets.xcassets/`, and Android icons and
  splash resources under `android/app/src/main/res/`.
- The MAC shield, "MACtion" name and school marks belong to the Mid-American
  Conference or its schools. The repository has no permission letter,
  trademark license or clearance record for these marks.
- `docs/store-compliance.md` lists trademark and logo clearance as an
  owner/counsel action. It also says the app is independent and not endorsed by
  the MAC or its schools. Keep that disclaimer.
- Source and authorship of the MACtion wordmark file and icon exports are not
  recorded. Flag this for owner confirmation.

## 4. School, affiliate and conference logos and images

- Local school and affiliate logo files are in `attached_assets/` (28 files),
  `client/src/assets/` and `client/src/assets/logos/`, `public/school-logos/`
  (211 files), `public/optimized/school-logos/` (107 files), `public/img/`,
  `public/assets/` and `public/attached_assets/`.
- `client/src/data/macSchools.ts` and `client/src/pages/SchoolProfile.tsx`
  import or point to these files. `public/school-logos/` also holds non-MAC
  opponent and affiliate images.
- `client/src/data/espnTeamLogos.ts` is generated by
  `scripts/build-espn-team-logos.mjs` from ESPN team data and the
  `saiemgilani` college logo CSV gist. It maps names to `a.espncdn.com` image
  URLs. The script header records the source names but does not grant a
  license.
- Runtime game images can come from ESPN (`a.espncdn.com`) or Sidearm CDN
  hosts such as `dxbhsrqyrr690.cloudfront.net`. Those images are loaded from
  the third-party servers.
- No script or note in the repository records where the local
  `public/school-logos/`, `attached_assets/` or `client/src/assets/logos/`
  files came from. No permission or license file is stored with them.
- Status: source is partly documented for ESPN data. Rights for school and
  conference logos, including local copies, are unresolved. Confirm a
  nominative use position or obtain permission, and record the source of each
  local file.

## 5. Fonts and graphics

- No `.ttf`, `.otf`, `.woff` or `.woff2` files were found in `public/`,
  `client/src/` or `attached_assets/`.
- No `@font-face`, Google Fonts, Typekit or other web font link was found.
  `client/src/index.css` uses Tailwind `font-sans`; `tailwind.config.ts` does
  not add a custom font family. The app uses the device system font stack.
- Interface icons come from `lucide-react` (ISC) and `react-icons` (MIT), plus
  small local SVG or CSS graphics. Sport icons are mapped in
  `client/src/data/sportIcons.ts`.
- No font license issue was found. If a custom font is added later, record its
  license and keep the license text with the app.

## 6. News content

### School news and By The Belt

- The server reads school Sidearm news APIs and RSS feeds for the 12 full
  members. Hosts are listed in `server/services/newsService.ts`. It also reads
  the By The Belt RSS feed at `https://www.bythebelt.com/rss/`.
- The in-app article reader reads the full story body from allowed hosts in
  `server/services/articleService.ts`. It extracts `#article-body`, SIDEARM
  story containers or the Ghost `.gh-content` block. `NewsArticlePage.tsx`
  shows those blocks as the full story.
- School releases and By The Belt posts are copyrighted by their publishers.
  The repository has no license or permission for full-text reproduction.
  `docs/store-compliance.md` says "Keep linking to the source; do not host
  full articles", but the current reader does show full article text. Treat
  this as a high-priority rights question. Confirm permission for full text,
  or limit the reader to summaries and link to the publisher.
- News images are loaded from the publisher's feed or CDN. Their rights stay
  with the publisher. No image license record is stored.

### National Media

- `shared/nationalNews.ts` lists eight outlets: ESPN, AP News, CBS Sports,
  Yahoo Sports, Athlon Sports, FootballScoop, 247Sports and On3.
- ESPN and AP stories come through Google News RSS. CBS Sports, Yahoo Sports,
  Athlon Sports and FootballScoop also have direct RSS feeds. 247Sports and
  On3 come through Google News RSS.
- `server/services/nationalNewsService.ts` keeps titles, short summaries,
  dates, links and images from those feeds. Cards link to the outlet. The
  full story opens on the outlet's site.
- Feed use under Google News, ESPN and outlet terms is not legally reviewed.
  RSS availability does not by itself grant a redistribution right. Record the
  terms review and keep summaries short with clear attribution.

### Fan Media

- `shared/fanBlogs.ts` lists two sources: Ball State of the Union (Substack)
  and BG Football Talk (Medium). `server/services/fanBlogService.ts` reads
  their public RSS feeds and saves posts in SQLite.
- The reader shows preview blocks up to about 1,200 words and links to the
  original post. `docs/fan-blogs.md` says copyright stays with the blog and
  its author, and gives a removal path through the support address. It also
  says the reader shows a short preview. Verify that the 1,200-word limit is
  acceptable, and review Substack and Medium terms.
- `docs/fan-blogs.md` and `shared/fanBlogs.ts` are the source of the current
  permission notes. They are operational notes, not a legal review.

## 7. Scores, schedules, standings and statistics

- ESPN public endpoints: `site.web.api.espn.com` and related hosts, used by
  `server/services/espnScoreboardService.ts` and
  `server/services/espnGameStatsService.ts`. `scripts/build-espn-team-logos.mjs`
  also reads ESPN team data.
- NCAA data: `ncaa-api.henrygd.me` and `sdataprod.ncaa.com`. The header of
  `scripts/fetch-mac-stats.mjs` calls `ncaa-api.henrygd.me` MIT licensed.
  Verify that upstream license and the NCAA site terms directly before
  relying on them.
- MAC and school data: `getsomemaction.com` and the 12 school athletics sites.
  `server/services/schoolScheduleService.ts`,
  `server/services/sidearmService.ts` and `server/config/schoolFeeds.ts`
  read schedule pages, standings, stats pages and SIDEARM legacy endpoints.
- Radio and watch links add provider links for ESPN, ESPN+, Big Ten Network+,
  FloWrestling, CBS Sports Network, PSAC Digital Network and YouTube in
  `server/services/gameMediaService.ts`.
- Generated data files (`server/data/macPlayers.ts`,
  `client/src/data/macTeamStats.ts`, `client/src/data/espnTeamLogos.ts`) are
  built from these sources. `scripts/verify-generated-data.mjs` and
  `docs/stats-coverage.md` record the current counts and limits.
- No written API license, data agreement, robots review or terms review is in
  the repository. Public access is not the same as a redistribution license.
  This is especially important for a commercial or acquired product.
- `shared/legal.ts` says some sports may use FloWrestling, TFRRS and Swimcloud
  as public sources. No TFRRS or Swimcloud references were found in the
  current server or data scripts. FloWrestling appears only as a watch-link
  provider. Update the legal text or record the missing source use.

## 8. Podcasts, radio and school songs

### Podcasts

- `shared/podcasts.ts` lists eight public RSS feeds: Anchor, Art19 (four
  feeds), SoundCloud, Buzzsprout and StreamGuys (Ohio SportsBeat).
- `client/src/data/macPodcasts.ts` lists school and fan shows, hosts, artwork
  links and directory links to Apple Podcasts, Spotify, Art19 and show
  websites.
- The app plays episodes from RSS enclosure URLs through `AudioPlayerContext`
  and `PodcastPage.tsx`. The app does not host episode files. Artwork files
  `client/src/assets/podcast-logo.jpeg` and
  `client/src/assets/msc-podcast-logo.png` have no source or permission note.
- Copyright in episodes and artwork stays with each show. Review each feed's
  terms, keep the original show attribution and directory links, and record
  takedown requests through the support address.

### School radio and game audio

- `server/services/gameMediaService.ts` resolves audio from school sites and
  providers such as the Varsity Network, iHeartRadio, Amperwave, LeanStream,
  WMHW, CMU All-Access and other station streams.
- The server relays LeanStream audio through `/api/audio/proxy` in
  `server/routes/audio.ts`. Proxy and rebroadcast rules are not documented.
  `docs/store-compliance.md` already flags radio stream permission as not
  confirmed. Treat stream playback and proxying as unresolved until the
  provider terms are reviewed.

### Fight songs and alma maters

- `client/src/data/macSchoolSounds.ts` holds lyrics for each school's fight
  song and alma mater, with a short description. No recording files are
  stored. `public/audio/README.txt` explains that old test tones were removed
  and says to add only files with a right to use them.
- Song lyrics and compositions can be protected by copyright. The repository
  has no reprint permission, source links or license record for the lyrics.
  Confirm permission or replace the lyrics with links to official school
  pages. Also check the words against official school sources before release.

## 9. Embedded video and highlights

- `server/services/highlightsService.ts` reads the public YouTube RSS feed for
  the MAC channel "Get Some MACtion"
  (`UCpiOTTxIB7VvB4N4LIYMhVw`). It keeps video titles, dates, thumbnails from
  `i.ytimg.com` and watch links on `youtube.com`.
- The app plays highlights through the YouTube embedded player and
  `@capgo/capacitor-youtube-player` (MPL-2.0). Video files are not hosted in
  the app. Copyright stays with the MAC or the video uploader.
- YouTube API/embed terms, branding rules and Google privacy terms apply.
  `shared/legal.ts` discloses the Google player. The repository has no written
  terms review for YouTube feed or player use.

## 10. Historical content, championships and rivalries

- `client/src/data/championshipHistory/` holds all-time lists with a
  `sourceNote` field. Notes name sources such as MAC record books, MAC and
  school releases, NCAA records, Sports Reference and Wikipedia. Some notes
  are per list, not per row. There is no source URL on every entry.
- `client/src/data/championshipTracker.ts` and
  `client/src/data/currentChampions.ts` store the 2026-27 tracker and current
  champion records. Most entries have a `sourceUrl` to a MAC or school
  release. These files are maintained by hand.
- `client/src/data/macRivalries.ts` holds hardcoded series totals,
  descriptions and first-game dates. No per-row citation is stored.
- `client/src/data/macRivalryHistory.ts` is generated by
  `scripts/fetch-rivalry-history.mjs` from school Sidearm football schedule
  archives. Games before a school's online archive begins come from
  `SEED_GAMES` in that script. The header calls them "published all-time
  series results", but no per-game citation is stored.
- Historical facts are generally not owned, but long copied passages,
  record-book tables, descriptions and compilations can have copyright or
  database rights. Record the exact source and check dates for each
  correction. Do not assume that Wikipedia's license covers copied text
  without attribution and share-alike review.

## 11. GameDay, tickets, dining and venue information

- `client/src/lib/ticketLinks.ts` stores official school ticket-page URLs.
  `client/src/pages/GameDayPage.tsx` links to those pages and school athletics
  sites for venue, parking and campus details. The page says it does not list
  parking or venue details that a school has not published. No map API,
  directions service or parking data file was found.
- `client/src/data/macLocalEats.ts` is a hardcoded list of restaurants with
  descriptions, addresses, websites and price labels. Some descriptions cite
  Yelp lists. No source URL, source note or `lastVerified` field is stored for
  these entries. Business hours, names and status can change. Add source and
  verification date fields before treating this list as maintained.
- `client/src/data/macSocial.ts` links to official conference and school
  social accounts. The file says handles came from school and MAC sites. These
  are links only.

## 12. External services, APIs and accounts

- Hosting and operations: Render (`render.yaml`), GitHub Actions and GitHub
  repository, Codemagic (`codemagic.yaml`), SQLite on the Render disk.
- Distribution and messaging: Apple App Store Connect, TestFlight and APNs;
  Google Play and FCM; Web Push with VAPID keys.
- Data and content services: ESPN, NCAA and NCAA mirror, MAC and school
  sites, Sidearm and Sidearm CDN, YouTube and Google News RSS, podcast hosts
  (Anchor, Art19, SoundCloud, Buzzsprout, StreamGuys), radio providers
  (Varsity Network, iHeartRadio, Amperwave, LeanStream, station streams),
  Google OAuth token endpoint for FCM, and the third-party ticket, social and
  video links in `client/src/`.
- No credentials or private keys are stored in the repository. Secret names
  and setup are documented in `docs/deployment.md`, `docs/release-process.md`
  and `docs/push-alerts.md`. Keep secrets in Render, Codemagic, Apple, Google
  or GitHub secret stores.
- No advertising network or third-party analytics SDK was found in
  `package.json` or app code. `shared/legal.ts` says the app has no ads,
  profiling or cross-site tracking. Hosting and CDN providers can still keep
  standard access logs under their own terms.
- Confirm current terms and data processing terms for Render, Codemagic,
  GitHub, Apple, Google, YouTube, ESPN, NCAA and the radio providers before a
  commercial transfer.

## 13. Third-party software dependencies

From `package.json` and `package-lock.json` (checked December 30, 2026):

- Direct dependencies: 97 entries. The lock lists 86 MIT, 5 Apache-2.0
  (`class-variance-authority`, `drizzle-orm`, `drizzle-zod`, `sharp`,
  `typescript`), 2 MPL-2.0 (`@capgo/capacitor-youtube-player`, `web-push`),
  1 ISC (`lucide-react`), 1 Unlicense (`wouter`) and 2 without a license field
  in the lock (`passport-local`, `zod`). The installed `zod` package file says
  MIT. The installed `passport-local` package file has no license field;
  check its upstream license before distribution.
- Transitive packages in `package-lock.json`: 790 package entries. Metadata
  shows 658 MIT, 52 ISC, 25 Apache-2.0, 11 unknown, 10 BlueOak-1.0.0, 10
  BSD-2-Clause, 9 LGPL-3.0-or-later (optional `@img/sharp-libvips` binaries),
  7 BSD-3-Clause, 3 Unlicense, 2 MPL-2.0, and one each of MIT-0, CC-BY-4.0 and
  0BSD. These counts are metadata, not a legal review.
- MPL-2.0 and LGPL-3.0-or-later packages need notice and source-availability
  checks before distribution. The `sharp` package ships Apache-2.0 code with
  optional LGPL libvips binaries. `web-push` and the native YouTube player
  plugin are MPL-2.0. Unknown or missing metadata needs direct review.
- The server bundle keeps packages external, so server dependencies ship with
  the deployed service. The client bundle includes frontend dependencies.
  Development tools such as Vite, TypeScript and tsx are not part of the
  shipped mobile bundle, but they remain part of the repository toolchain.
- Add a `THIRD_PARTY_NOTICES` file or a generated license report before a
  commercial transfer. Do not guess missing license values.

## 14. Repository license and visibility

- Repository remote: `https://github.com/alexscheer90/App2point0.git`.
- GitHub API result on December 30, 2026: repository is public and
  `license: null`.
- `package.json`: `"license": "MIT"`. No `LICENSE` file is present, and the
  license is not mentioned in `README.md`.
- The app Terms of Use give a narrow personal license and prohibit copying and
  distribution. The privacy policy and terms say team names, logos and marks
  belong to their owners and are used only to identify teams. They also say
  the app is independent and not affiliated with the MAC or its schools.
- Do not change the license field, add a LICENSE file, or make ownership
  promises without the owner's approval. The open question is whether the
  code is meant to be open source under MIT, all rights reserved, or under a
  different license. Content and marks need a separate decision from code.

## 15. Unresolved rights questions for the owner or counsel

1. **License scope and file:** decide the code license, add a matching
   `LICENSE` file if approved, and resolve the mismatch between the MIT field
   and the personal-use Terms of Use. Confirm what the public repository may
   expose.
2. **Full article text:** decide whether to keep the in-app full story reader
   or switch to summaries plus links. Obtain permission from schools, Sidearm
   sites and By The Belt if full text stays. This is a high-priority issue
   because `docs/store-compliance.md` says not to host full articles.
3. **Trademarks and logos:** review use of MAC, school and affiliate logos,
   the MACtion name, app icons and the public logo library. Record the source
   and permission for local logo files.
4. **Feed and API terms:** review ESPN, NCAA, NCAA mirror, Sidearm, Google
   News, YouTube and podcast feed terms for commercial use, caching,
   redistribution and attribution.
5. **Radio streams:** confirm that in-app playback and the LeanStream proxy
   are allowed. Review each station or provider's terms and keep an external
   listen link fallback.
6. **Podcast and video media:** confirm feed playback, show artwork and
   YouTube embed use. Keep attribution and a removal path.
7. **Fight songs and alma maters:** confirm reprint permission for lyrics or
   replace them with links to official school pages. Check accuracy against
   school sources.
8. **Historical and rivalry records:** add per-list or per-row source notes
   and review the `SEED_GAMES` entries in
   `scripts/fetch-rivalry-history.mjs`. Confirm the right to redistribute
   record-book compilations and Wikipedia-derived text.
9. **Restaurant and venue information:** add source and last-verified fields
   to `client/src/data/macLocalEats.ts`; remove or refresh entries without a
   confirmed source.
10. **Dependency notices:** review MPL-2.0, LGPL-3.0-or-later and unknown
    license metadata. Confirm the upstream license for `passport-local` and
    add third-party notices.
11. **Privacy text accuracy:** remove or justify the TFRRS and Swimcloud
    mention in `shared/legal.ts` because no current code reads them.
12. **Support and takedown process:** confirm the support mailbox is monitored
    and record how removal requests for logos, articles, posts, podcast
    artwork and lyrics are handled.
