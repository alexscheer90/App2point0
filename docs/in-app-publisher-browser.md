# Shared in-app publisher browser

Date: January 2, 2027. App version: `2.2.0`.

Status: source implementation is complete and the Capacitor Browser plugin is
synced into the iOS and Android projects. Automated source and routing checks
pass. The in-app browser is **NOT VERIFIED on physical devices** in this Linux
workspace.

## Reader behavior

Tapping a story opens it immediately for reading with no confirmation step:

- **Authorized full-text reader:** when the story is on a shared allowlisted
  host, is not marked external, and the server has `NEWS_READER_MODE=full`, the
  existing themed reader opens.
- **Every other story:** a non-native publisher, national outlet, fan blog,
  or an allowlisted story in the default `summary` mode automatically opens the
  original publisher page in the shared in-app browser. The publisher's ads,
  attribution, subscription prompts and paywall stay as published.
- **Optional external browser:** Safari or Chrome opens as a separate app only
  when the reader chooses **Open in External Browser** from the failure
  recovery UI. It is never the default.
- **Failure recovery:** if the in-app browser cannot open, the app shows a
  Retry button and the optional external-browser fallback. The app WebView is
  never navigated to third-party content.

This applies to Today, the News feed (Conference News, National Media, school
filters and all other filters), school news on School Profiles, Fan Blogs post
cards and source cards, external fan blog post links, championship and
standings source links, news notification clicks, shared article links and
app-link alert taps.

## Why an external prompt could still appear

The prompt reported from TestFlight is consistent with three source findings,
not just one installation issue:

1. **Routing required a second tap.** Before this refinement, NewsPage and
   SchoolProfile opened a news dialog with a **Read Full Article** link or
   **Read Full Story on …** / **Open in External Browser** buttons. The article
   route showed a publisher-preview card with buttons, and
   `ExternalFanBlogPostPage` also required a manual button press.
2. **Summary mode still used the preview route.** `NEWS_READER_MODE` defaults
   to `summary`, so allowlisted native hosts returned a short publisher preview
   instead of a full story. Tapping those stories led to a preview card rather
   than directly to the publisher page.
3. **The native build must contain the Browser plugin.** The in-app browser
   implementation and `@capacitor/browser` dependency were added in the 2.2.0
   work. A TestFlight build from 2.1.1 or earlier predates that plugin and the
   new web bundle. The installed TestFlight build number cannot be inspected
   from this workspace, so a new Codemagic build and TestFlight install are
   required to verify the new behavior on hardware.

## Components

- `shared/newsReader.ts` holds the allowlist, URL safety check, reader-mode
  target decision and `/news/article` route parser.
- `server/lib/urlAllowlist.ts` imports the same allowlist, so the server proxy
  and the client reader route cannot drift apart.
- `server/routes.ts` exposes `GET /api/news/reader-mode` and returns the
  current server mode. The default remains `summary`.
- `client/src/lib/newsReaderMode.ts` preloads the mode at launch. Network
  failures fail closed to summary mode, so a story opens in the publisher's
  original page instead of exposing full text without authorization.
- `client/src/lib/articleLauncher.ts` and `client/src/hooks/useArticleOpener.ts`
  make the routing decision for every entry point. Feed taps open the browser
  directly without changing the route, so closing it returns to the exact feed
  and scroll position. Authorized native reader taps pass a safe return path.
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
- `client/src/pages/NewsArticlePage.tsx` uses the themed reader only for an
  authorized full story. It automatically opens the in-app browser for
  summary/non-native links and on full-article fetch failure, with an inline
  Retry / optional external fallback card.
- `client/src/pages/ExternalFanBlogPostPage.tsx` automatically opens the
  original blog post in the in-app browser for shared links, with the same
  Retry / external fallback.
- `shared/legal.ts` Privacy Policy and FAQ text describe automatic opening,
  direct publisher connection and the optional external browser fallback. The
  policy date is January 2, 2027.
- `docs/third-party-privacy-inventory.md` and
  `docs/privacy-data-inventory.md` list direct publisher connections, cookies,
  ads, paywalls and subscription data.

## Privacy and isolation

Publisher pages load in the phone's system browser view, not in the Capacitor
WebView. They receive no Capacitor bridge, JavaScript interface, app tokens,
saved teams, notification tokens or push credentials. The app does not inject
scripts or cookies into the publisher page. Publishers may still use their own
cookies or local storage under their policy and the device browser's cookie
settings.

The app only accepts `http` or `https` URLs without a username or password. A
failed in-app browser call returns false and shows Retry plus the optional
external browser fallback; it never loads the publisher in the app WebView.

## Returning to the app

The system browser view is presented over the app. Closing it with Done or
Close returns the reader to the same React screen and scroll position. Feed
taps and news push alerts on the phone open the browser over the current screen
instead of replacing the route, so the previous feed position is preserved.
When an authorized full story uses the themed reader, its return link restores
the saved feed route and position.

## Automated checks

`scripts/verify-publisher-browser.ts` checks:

- shared URL classification and server allowlist agreement
- `@capacitor/browser` dependency and iOS/Android plugin sync
- use of `Browser.open`, full-screen presentation, the external `_system`
  target and a safe web-tab fallback, with no iframe or WebView navigation
- routing of Today, school news, News, Fan Blogs, championship/standings
  sources, article page and notification clicks
- preview-by-default article extraction and the reader-mode endpoint
- policy date, policy text, privacy inventory rows and this checklist
- `test:services` includes the check

`scripts/verify-article-routing.ts` adds runtime and source regression checks:

- summary-by-default and explicit full reader mode
- native host, external story, national outlet and unsafe URL target choices
- article path parsing, safe return targets and unsafe return rejection
- rejected in-app open, invalid URL input, shared failure state, subscriber
  notifications and clear
- every article entry point uses the shared automatic launcher; article pages
  and the shared dialog keep Retry and the optional external fallback

`scripts/verify-native-readiness.ts` checks that the Browser plugin is present
in `ios/App/CapApp-SPM/Package.swift`, `android/capacitor.settings.gradle` and
`android/app/capacitor.build.gradle`, and validates the Codemagic and GitHub
native build workflow definitions.

## Physical-device checklist — NOT VERIFIED

No iOS or Android device was available in the workspace. Run this checklist on
real hardware before a store release:

### iOS (physical iPhone)

1. Open a non-native story from Today, the News feed, school news, National
   Media, a Fan Blog post card/source card and a championship or standings
   source link. Confirm tapping the story opens the browser immediately with no
   confirmation step.
2. Confirm Safari View Controller opens in-app with a visible Done button.
3. Confirm the complete publisher page loads with its ads, subscription prompt
   or paywall unchanged.
4. Confirm the publisher page cannot call app functions or read saved teams,
   app storage or push credentials.
5. Confirm Share opens the system share sheet with the publisher URL.
6. Close the in-app browser with Done and confirm the previous feed and exact
   scroll position return.
7. Tap a news push notification for a non-native source while the feed is
   scrolled. Confirm the browser opens over the current feed and closing it
   returns to the same position.
8. With `NEWS_READER_MODE=full`, open a native allowlisted source (for example
   `gozips.com`) and confirm the themed reader opens and its return link
   restores the previous feed position. With the default summary mode, confirm
   it opens the publisher page in the in-app browser instead.
9. Force an in-app browser failure where testable and confirm **Retry** and
   **Open in External Browser** appear; confirm external Safari opens only when
   that option is chosen.
10. Confirm a news alert or shared article link opens the article directly in
    the app/browser rather than an old preview dialog.

### Android (physical Android phone)

1. Repeat the same link paths from Today, News, school news, National Media,
   Fan Blogs, championship/standings sources and notifications.
2. Confirm Chrome Custom Tabs opens immediately with the close/Done control and
   the system back gesture closes the browser back to the same feed position.
3. Confirm the full publisher page, ads and paywall stay intact and the page
   has no access to the Capacitor bridge, app storage, saved teams or push
   credentials.
4. Confirm Share opens the Android share sheet.
5. Force a browser failure where testable and confirm Retry and the optional
   external-browser fallback; confirm Chrome opens only when chosen.
6. Confirm a native allowlisted source still opens the themed reader when full
   mode is authorized and the in-app browser in the default summary mode.
7. Repeat with the device in dark mode and with a slow or offline connection;
   confirm the app shows its failure recovery instead of loading the publisher
   in the app WebView.

## Verification results

Automated verification for this refinement is recorded in `CHANGELOG.md` under
`[2.2.0]`. Physical-device testing, signed TestFlight/Play builds and Codemagic
execution are separate release steps and remain **NOT VERIFIED** here unless
reported after the build runs.

## Limitations

- Device behavior is not verified until the checklist above is run on physical
  iOS and Android hardware.
- Web browsers open a new tab; embedded iframes are not used because publishers
  commonly block them. If the web browser blocks the new tab, the page shows
  Retry and the optional external-browser fallback.
- Signed release builds, TestFlight and Google Play submission are separate
  release steps.
