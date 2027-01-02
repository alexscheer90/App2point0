# Native article reader

Date: January 2, 2027. App version: `2.2.0`.

The native Mobile #MACtion reader is the default destination for every news
story: Today, the News feed (All, conference, National Media, By The Belt and
school filters), School Profiles, Fan Blogs, championship/standings source
links, notifications, shared `/news/article` links and app-link alerts.

## Reading experience

The reader uses the existing `gd-article-*` theme and shows:

- headline, publication date, author byline and publisher attribution;
- permitted lead image and sanitized article images with captions;
- sanitized paragraphs, subheadings, lists, quotes and images;
- fallback notice when only a feed excerpt, permission-limited excerpt or
  summary is available;
- Share button using the public `/news/article?url=...` link (or native
  `/blogs/:source/:slug` link for fan blogs);
- explicit **Read original story on …** button;
- return link that preserves the previous screen and its saved scroll
  position.

No publisher webpage, navigation, ads, pop-up or embedded browser loads
automatically. The shared publisher browser opens only after the reader taps
the original-source button. If that browser fails, the shared
`PublisherBrowserFailureDialog` offers Retry and an optional external browser.

## Routing and caching

- `shared/newsReader.ts` routes every safe `http(s)` story URL to
  `native-reader`; `chooseArticleOpenTarget` no longer depends on a global
  mode. `client/src/lib/newsReaderMode.ts` was removed.
- `client/src/lib/articleLauncher.ts` builds `/news/article?url=...` with a
  safe `returnTo` (and `from=championships` when applicable). Feed taps stay
  in the app; the existing `App.tsx` scroll map restores feed position on
  return.
- `useArticle` uses a versioned local cache key (`article:v2:<url>`) so saved
  permitted reader content renders immediately while a background request runs.
  Old preview/browser payloads under `article:<url>` are ignored.
- The server keeps a separate content store (`server/services/newsContentStore.ts`)
  under the `news-content:*` prefix (`news-content:source:<sourceId>` and
  `news-content:article:<hash>` snapshots), separate from the card feed
  (`news:<sourceId>`). Card summaries remain capped at 200 characters.
- Authorized full stories are cached after the first successful Sidearm/API or
  page read. By The Belt full stories come from RSS `content:encoded`; no
  publisher page is requested when RSS has usable content. Failed authorized
  page/API reads cool down briefly to avoid repeat publisher requests.

## Ingestion pipeline

1. `server/lib/feedXml.ts` extracts RSS `<item>` and Atom `<entry>` fields:
   `content:encoded`, Atom `content`, RSS `description`, Atom `summary`,
   author/byline, categories, links, dates, media/enclosure images and inline
   images. Entity-escaped Atom HTML is decoded before sanitization.
2. `server/lib/articleBlocks.ts` sanitizes HTML into `ArticleBlock[]` via
   cheerio. It removes scripts, styles, iframes, forms, embeds, unsafe image
   URLs and SIDEARM promo asides, and preserves headings, paragraphs, lists,
   quotes, images, captions and link labels as plain text.
3. `newsService.ts` and `nationalNewsService.ts` keep the 200-character card
   summary separate from the seed's `excerptBlocks` and full blocks.
4. `articleService.ts` resolves a URL in this order:
   - saved complete story for `authorized-full`;
   - full RSS `content:encoded` for By The Belt;
   - Sidearm story detail API for authorized schools;
   - authorized page extraction for the conference, Western Michigan and
     school fallback links without a story ID;
   - permitted feed excerpt/summary for all other sources.
5. `shared/newsSources.ts` holds the per-source policy, RSS availability,
   article source and notes. `NEWS_READER_MODE=summary` is only an emergency
   process cap for `authorized-full` sources; `NEWS_READER_MODE=full` does not
   globally enable full text.

## Source permissions

See `docs/news-source-content-report.md` for the source-by-source audit and
`docs/ip-content-rights-register.md` for the wider rights register. In short:

- `authorized-full`: 12 school sites, Mid-American Conference, By The Belt.
- `feed-excerpt`: CBS Sports, fan blogs.
- `awaiting-permission`: Yahoo Sports, Athlon Sports (their RSS carries full
  `content:encoded`, but only description excerpts are shown).
- `summary-only`: FootballScoop, ESPN, AP News, 247Sports, On3, Google News.
- Unknown hosts are never fetched and have no authorized body.

No written publisher permission records exist in the repository. The policy
table is the single place to change a source when permission is granted or
revoked.

## Verification

Automated checks:

- `scripts/verify-article-routing.ts` — native routing for every entry point,
  source policy table, safe return targets, no auto publisher browser, failure
  dialog state, and removal of the old global client mode.
- `scripts/verify-news-experience.ts` — feed parsing, authorized page
  extraction, By The Belt full RSS with zero page requests, metadata and share
  links.
- `scripts/verify-publisher-preview.ts` — sanitizer, RSS/Atom field parsing,
  200-character card cap, per-source policy shaping, Sidearm API full story and
  cache reuse, non-authorized no-fetch behavior, legacy summary cap.
- `scripts/verify-publisher-browser.ts` — plugin sync, explicit browser helper,
  updated privacy/legal/documentation statements and physical-device checklist.
- Full `npm run test:services`, `npm run check`, `npm run build`,
  `npm run cap:sync` and smoke checks run for the release.

Physical-device behavior remains **NOT VERIFIED** in this Linux workspace until
the checklist is run on real iOS and Android hardware, and signed
Codemagic/TestFlight/Play builds are separate release checks.

## Physical-device checklist — NOT VERIFIED

### iOS and Android (repeat on both)

1. From Today, News, a School Profile, a championship/standings source link
   and a notification, tap a school story, a conference story and a By The Belt
   story. Confirm the native reader opens immediately with no publisher page,
   browser sheet, ad or pop-up loaded automatically. Confirm article text,
   headings, lists, images and the Share button render in the app theme.
2. Scroll the feed to a middle position, open a story, tap the return link,
   and confirm the feed comes back at the same scroll position. Repeat with a
   story opened from Today and from a school page.
3. Open a National Media story from each outlet class (CBS excerpt, Yahoo or
   Athlon permission notice, FootballScoop/ESPN/Google summary). Confirm the
   reader shows the permitted content and the notice, and no publisher page
   loads automatically.
4. Tap **Read original story on …** once. Confirm iOS presents Safari View
   Controller with a visible Done button, or Android presents Chrome Custom
   Tabs with its close control. Confirm the full publisher page and its
   ads/subscription prompt appear only after this tap. Confirm the page has no
   access to the app WebView, saved teams or push credentials.
5. Close the browser view and confirm the reader is still in place; return to
   the feed and confirm position is preserved. Force a browser failure where
   testable and confirm Retry and optional Open in External Browser appear.
6. Tap a Fan Blog card. Confirm the native `/blogs/:source/:slug` post opens
   without a publisher page. In the post, tap **Read original post on …** and
   confirm the platform page opens only then. A blog source card's **Open on
   …** link is the only other explicit publisher-browser action.
7. Open a shared `/news/article?url=...` link and a news alert tap. Confirm
   both land in the native reader, not an old preview dialog or automatic
   browser.
8. Test offline/slow connection: a previously opened reader payload shows
   immediately from cache; a story with no cached copy shows a retry card and
   an explicit original-source button instead of a blank screen. Confirm no
   publisher request repeats for a non-authorized source.
