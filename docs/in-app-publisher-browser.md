# Shared in-app publisher browser

Date: January 2, 2027. App version: `2.2.0`.

Status: source implementation is complete and the Capacitor Browser plugin is
synced into the iOS and Android projects. Automated source and routing checks
pass. The in-app browser is **NOT VERIFIED on physical devices** in this Linux
workspace.

## Role after restoring the native reader

The publisher browser is no longer the default destination for a story tap.
Every safe story URL opens the native Mobile #MACtion reader immediately with
no confirmation step. The publisher browser opens only when the reader
explicitly taps an original-source action:

- **Read original story on …** in the native reader footer (and in the reader
  error card);
- **Read original post on …** in a native fan blog post;
- **Open on {platform}** on a fan blog source card;
- **Open in External Browser** in the failure recovery dialog.

All news entry points (Today, News feed filters including Conference and
National Media, School Profiles, Fan Blogs, championship/standings source
links, notifications, shared article links and app-link alerts) route to the
native reader. The publisher's ads, subscription prompts and paywall appear
only after an explicit source tap. The app WebView is never navigated to
third-party content.

## Why a TestFlight prompt was reported earlier

An earlier 2.2.0 pass auto-opened the publisher page in the shared in-app
browser for non-native and preview-mode stories. That flow has been replaced
by the native reader with per-source permissions and an explicit original-source
link. A TestFlight build from before this change, or from 2.1.1 or earlier,
does not contain the current bundle. The installed build number cannot be
inspected from this workspace, so a new Codemagic build and TestFlight install
are required to verify the new behavior on hardware.

## Components

- `shared/newsReader.ts` holds the authorized host allowlist, URL safety check,
  native-reader target decision and `/news/article` route parser.
- `shared/newsSources.ts` holds the per-source policy table.
- `server/lib/urlAllowlist.ts` imports the same allowlist, so page/API reads
  and client routing cannot drift apart. Non-authorized publishers are never
  fetched by the article service.
- `server/services/newsContentStore.ts` stores article blocks separately from
  card summaries under `news-content:*` snapshots.
- `server/services/articleService.ts` resolves permitted full text from cache,
  RSS, Sidearm detail API or authorized pages, and falls back to feed
  excerpts/summaries otherwise.
- `client/src/lib/articleLauncher.ts` and `client/src/hooks/useArticleOpener.ts`
  route every article tap to the native reader with a safe return target.
- `client/src/lib/publisherBrowser.ts` uses the official
  `@capacitor/browser` plugin. On iOS this is `SFSafariViewController`; on
  Android this is Chrome Custom Tabs. It requests a full-screen view with
  native **Done** / **Close** controls. On the web app it opens a new tab
  because most publishers block framing.
- `client/src/lib/publisherBrowserCore.ts` runs one open attempt and stores the
  shared failure state.
- `client/src/components/PublisherBrowserFailureDialog.tsx` is mounted once in
  `App.tsx`. It shows the publisher, **Retry** and optional **Open in External
  Browser**.
- `client/src/pages/NewsArticlePage.tsx` always renders the themed native
  reader. It loads permitted content from the API, uses a saved local copy
  immediately, shows a notice when only an excerpt/summary is permitted, and
  opens the publisher browser only from **Read original story on …**.
- `client/src/pages/ExternalFanBlogPostPage.tsx` renders the native fan-blog
  post and opens the original post only from **Read original post on …**.
- `shared/legal.ts` Privacy Policy and FAQ text describe native-reader content,
  per-source permissions, explicit publisher opening, direct publisher
  connection on that tap and the optional external browser fallback. The
  policy date is January 2, 2027.
- `docs/third-party-privacy-inventory.md` and
  `docs/privacy-data-inventory.md` list direct publisher connections, cookies,
  ads, paywalls and subscription data.

## Privacy and isolation

When the reader chooses the original-source action, the publisher page loads
in the phone's system browser view, not in the Capacitor WebView. It receives
no Capacitor bridge, JavaScript interface, app tokens, saved teams, notification
tokens or push credentials. The app does not inject scripts or cookies into the
publisher page. Publishers may still use their own cookies or local storage
under their policy and the device browser's cookie settings.

The app only accepts `http` or `https` URLs without a username or password. A
failed in-app browser call returns false and shows Retry plus the optional
external browser fallback; it never loads the publisher in the app WebView.

## Returning to the app

The system browser view is presented over the native reader. Closing it with
Done or Close returns the reader to the same scroll position. The reader's
return link restores the saved feed route and scroll position through the
existing `App.tsx` scroll map. Opening a story from a notification or shared
link uses the native reader route as well.

## Automated checks

`scripts/verify-publisher-browser.ts` checks:

- shared URL classification and server allowlist agreement
- `@capacitor/browser` dependency and iOS/Android plugin sync
- use of `Browser.open`, full-screen presentation, the external `_system`
  target and a safe web-tab fallback, with no iframe or WebView navigation
- native routing from Today, school news, News, Fan Blogs, championship and
  standings sources, notifications and shared links
- explicit-only publisher browser actions, no automatic open, fallback
  recovery dialog and the removed global client reader mode
- updated policy date, privacy text, data inventory and this document
- `test:services` includes the check

`scripts/verify-article-routing.ts` adds runtime and source regression checks:

- every safe story routes to the native reader; unsafe URLs are rejected
- per-source policy table (authorized-full, feed-excerpt, summary-only,
  awaiting-permission) and verified RSS availability
- article path parsing, safe return targets and unsafe return rejection
- rejected in-app open, invalid URL input, shared failure state, subscriber
  notifications and clear
- no automatic publisher browser launch anywhere in the client

`scripts/verify-native-readiness.ts` checks that the Browser plugin is present
in `ios/App/CapApp-SPM/Package.swift`, `android/capacitor.settings.gradle` and
`android/app/capacitor.build.gradle`, and validates the Codemagic and GitHub
native build workflow definitions.

## Physical-device checklist — NOT VERIFIED

No iOS or Android device was available in the workspace. Run the full checklist
in `docs/native-article-reader.md` on real hardware before a store release. It
covers both platforms:

1. Every story tap opens the native reader immediately with no automatic
   publisher page, browser sheet, ad or pop-up.
2. The reader shows permitted complete text, headings, lists, images, Share
   and the explicit original-source button; partial sources show a notice and
   summary/excerpt.
3. **Read original story on …** opens Safari View Controller with a visible
   Done button on iOS, or Chrome Custom Tabs on Android, only after that tap.
4. Closing the browser view returns to the reader; the return link restores
   the feed and exact scroll position.
5. A forced browser failure shows **Retry** and **Open in External Browser**;
   external Safari/Chrome opens only when that option is chosen.
6. Fan Blog cards open the native post; only the explicit original-post or
   source-site action opens the platform page.
7. News alerts and shared article links land in the native reader.
8. Slow/offline behavior loads cached permitted content immediately and shows
   a retry card with an explicit source button instead of a blank screen.

## Verification results

Automated verification for this refinement is recorded in `CHANGELOG.md` under
`[2.2.0]`. Physical-device testing, signed TestFlight/Play builds and Codemagic
execution are separate release steps and remain **NOT VERIFIED** here unless
reported after the build runs.

## Limitations

- Device behavior is not verified until the checklist is run on physical iOS
  and Android hardware.
- Web browsers open a new tab for the explicit original-source action;
  embedded iframes are not used because publishers commonly block them. If the
  web browser blocks the new tab, the reader shows Retry and the optional
  external-browser fallback.
- Signed release builds, TestFlight and Google Play submission are separate
  release steps.
