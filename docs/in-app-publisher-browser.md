# Shared in-app publisher browser

Date: January 2, 2027. App version: `2.2.0`.

Status: source implementation is complete and the Capacitor Browser plugin is
synced into the iOS and Android projects. Automated source checks pass. The
in-app browser is **NOT VERIFIED on physical devices** in this Linux workspace.

## Scope

News stories that do not have a permitted native reader now open the complete
original publisher page inside Mobile #MACtion by default. This applies to:

- Today
- school news on school profiles
- the News feed and National Media
- Fan Blogs source cards and external blog posts
- championship and standings source links
- news notification clicks

The existing native full-article or preview reader stays in use only when the
URL host is in the shared native-reader allowlist and the story is not marked
external. `NEWS_READER_MODE` is still preview/summary by default. Full-text
extraction for other publishers is not enabled.

## Components

- `shared/newsReader.ts` holds one allowlist and URL check for the client and
  the server. It rejects non-http(s) URLs, embedded credentials and lookalike
  domains such as `gozips.com.evil.example`.
- `server/lib/urlAllowlist.ts` imports the same host list, so the server proxy
  and the client reader route cannot drift apart.
- `client/src/lib/publisherBrowser.ts` uses the official
  `@capacitor/browser` plugin. On iOS this is `SFSafariViewController`; on
  Android this is Chrome Custom Tabs. It requests a full-screen view and has
  native **Done** / **Close** controls. The web app opens a new tab because
  most publishers block framing.
- `client/src/components/PublisherBrowserActions.tsx` gives the reader a
  primary in-app browser button and an optional **Open in External Browser**
  button. Sharing stays separate in the existing share controls.
- `client/src/pages/NewsArticlePage.tsx` has three modes: native reader,
  native preview with an in-app browser button, and a publisher-page card with
  in-app and external browser buttons and a link back to the previous feed.
- `shared/legal.ts` Privacy Policy §12, Terms and FAQ text describe the
  in-app browser, direct publisher connection and the external browser option.
  The policy date is January 2, 2027.
- `docs/third-party-privacy-inventory.md` and
  `docs/privacy-data-inventory.md` list direct publisher connections, cookies,
  ads, paywalls and subscription data.

## Privacy and isolation

Publisher pages load in the phone's system browser view, not in the Capacitor
WebView. They receive no Capacitor bridge, JavaScript interface, app tokens,
saved teams, notification tokens or push credentials. The app does not inject
scripts or cookies into the publisher page. Publishers may still use their own
cookies or local storage under their policy and the device browser's cookie
settings. Their ads, subscription prompts and paywalls stay as published.

The app only accepts `http` or `https` URLs without a username or password. If
the native browser fails to open, the app shows an error and does not navigate
the app WebView to third-party content. A reader who wants the phone's full
browser can choose **Open in External Browser**.

## Returning to the app

The system browser view is presented over the app. Closing it with Done or
Close returns the reader to the same React screen and scroll position. Every
publisher action closes any open news dialog before opening the browser, so
the dialog does not cover the return view.

## Automated checks

`scripts/verify-publisher-browser.ts` checks:

- shared URL classification and server allowlist agreement
- `@capacitor/browser` dependency and iOS/Android plugin sync
- use of `Browser.open`, full-screen presentation and the external `_system`
  target, with no iframe or WebView navigation
- routing of Today, school news, News, Fan Blogs, championship/standings
  sources, article page and notification clicks
- preview-by-default article extraction
- policy date, policy text, privacy inventory rows and this checklist
- `test:services` includes the check

`scripts/verify-native-readiness.ts` also checks that the Browser plugin is
present in `ios/App/CapApp-SPM/Package.swift`, `android/capacitor.settings.gradle`
and `android/app/capacitor.build.gradle`.

## Physical-device checklist — NOT VERIFIED

No iOS or Android device was available in the workspace. Run this checklist on
real hardware before a store release:

### iOS (physical iPhone)

1. Open a non-native story from Today, school news, National Media, a Fan Blog
   source card and a championship source link.
2. Confirm Safari View Controller opens in-app with a visible Done button.
3. Confirm the complete publisher page loads with its ads, subscription prompt
   or paywall unchanged.
4. Confirm the publisher page cannot call app functions or read saved teams,
   app storage or push credentials.
5. Confirm Share opens the system share sheet with the publisher URL.
6. Tap **Open in External Browser** and confirm Safari opens the page.
7. Close the in-app browser with Done and confirm the previous screen and scroll
   position return.
8. Open a news notification for a non-native source and confirm the in-app
   browser opens.
9. Open a native allowlisted source (for example `gozips.com`) and confirm the
   existing native reader still opens.

### Android (physical Android phone)

1. Repeat the same link paths from Today, school news, National Media, Fan
   Blogs, championship/standings sources and notifications.
2. Confirm Chrome Custom Tabs opens with the close/Done control and the system
   back gesture closes the browser back to the same feed position.
3. Confirm the full publisher page, ads and paywall stay intact and the page
   has no access to the Capacitor bridge, app storage, saved teams or push
   credentials.
4. Confirm Share opens the Android share sheet.
5. Tap **Open in External Browser** and confirm Chrome opens the page.
6. Confirm a native allowlisted source still opens the existing native reader.
7. Repeat with the device in dark mode and with a slow or offline connection;
   confirm the app shows its error state instead of loading the publisher in
   the app WebView.

## Verification results

Run on January 2, 2027:

| Check | Result |
|---|---|
| `npm run check` | PASS |
| `tsx scripts/verify-publisher-browser.ts` | PASS (95 assertions) |
| `tsx scripts/verify-native-readiness.ts` | PASS (169 assertions) |
| `tsx scripts/verify-news-experience.ts` and `verify-publisher-preview.ts` | PASS |
| `npm run test:services` | PASS (exit 0) |
| `npm run verify:deps` and `npm run verify:data` | PASS |
| `npm run build` | PASS |
| `SMOKE_READ_ONLY=1 npm run smoke` against a local built server | PASS (50 passed, 0 failed, 9 read-only skips) |
| Live `/privacy` page | Shows `Last updated: January 2, 2027` and the in-app browser text |
| `npm run cap:sync` | PASS; Browser plugin is in iOS SPM and Android Gradle projects |

No physical iOS or Android device was available, so the in-app browser
behavior on hardware, signed builds and store beta distribution remain **NOT
VERIFIED**.

## Limitations

- Device behavior is not verified until the checklist above is run on physical
  iOS and Android hardware.
- Web browsers open a new tab; embedded iframes are not used because publishers
  commonly block them.
- Signed release builds, TestFlight and Google Play submission are separate
  release steps. No beta or store upload was triggered for this change.
