# Third-party privacy inventory

Status: Mobile #MACtion 2.2.0, January 2, 2027. This is a technical inventory,
not legal advice. Confirm current terms and data processing agreements before
commercial distribution.

| Provider | Purpose | Connection | User information it may receive | Terms / policy | Privacy options | Data protections | Ads / cookies / tracking | Additional disclosure / consent |
|---|---|---|---|---|---|---|---|---|
| Render | Hosting, database disk, backups, server logs | Backend | IP address, request time, device/browser type, API route shapes | Render privacy policy and terms | Standard plan settings only | Provider-side disk and transport protections; no app-level encryption at rest claimed | No app advertising; standard access logs | Disclosed §6, §12 |
| Apple Push Notification service | iOS push delivery | Backend to Apple | Device push token, notification content | Apple privacy policy and developer terms | User controls OS notification settings | Provider protections | No | Disclosed §7, §12 |
| Apple TestFlight | Beta distribution | Reader to Apple | Apple ID, device info, crash/feedback per Apple | Apple terms | User leaves TestFlight | Provider protections | No app tracking | Disclosed §12; store disclosure |
| Firebase Cloud Messaging | Android push delivery | Backend to Google | Device token, notification content | Google privacy policy and terms | User controls OS notification settings | Provider protections | No | Disclosed §7, §12 |
| Browser push service | Web push delivery | Browser to push service | Push endpoint, subscription keys | Browser vendor policy | User disables notifications | Provider protections | No | Disclosed §7, §12 |
| Publisher websites (MAC member/conference sites, By The Belt, national outlets, fan blogs and championship sources) | Complete original article automatically for non-native and preview-mode stories | Reader directly through the shared in-app browser (Safari View Controller on iOS, Chrome Custom Tabs on Android); external browser is optional after a failed in-app open | IP address, device/browser information, cookies or local storage, login or subscription details entered on the publisher page, and advertising interactions controlled by the publisher | Publisher privacy policy and terms; paywalls and access restrictions | Story tap opens the publisher page automatically; Retry and an Open in External Browser fallback are offered if the in-app browser fails; publisher controls cookies, ads and paywall | The browser view is outside the app WebView and has no app native bridge, saved preferences, notification tokens or push credentials | Publisher ads, paywalls, subscriptions, cookies and analytics may apply | Disclosed Privacy Policy §12 and Terms §8; full-text republication is not enabled for these sources |
| YouTube / Google embedded player | Highlight video playback | Reader directly to Google | IP address, device/browser info, playback data, cookies Google may set | Google privacy policy, YouTube terms of service, embed requirements | Reader controls playback; app does not autoplay or pass preferences | Provider protections | Google may set cookies or collect data; third-party advertising may be part of the player | Disclosed §12; Terms §8; store disclosure |
| Podcast providers (Anchor, Art19, SoundCloud, Buzzsprout, StreamGuys) | Podcast audio playback | Reader directly to provider | IP address, device type, playback request | Provider policies | Reader chooses whether to play | Provider protections | Provider-dependent | Disclosed §12; Terms §8 |
| Radio / audio stream providers (Varsity Network, iHeartRadio, Amperwave, LeanStream, school streams) | Live and school audio | Reader directly, or server proxy for LeanStream | IP address, device type; proxy sees server IP instead of reader for proxied streams | Provider terms | Reader chooses whether to listen | Provider protections | Provider-dependent | Disclosed §12; Terms §8; proxy use needs terms review |
| ESPN | Scores, schedules, stats, logos | Backend fetch of public data | No reader information sent by the app | ESPN terms | Server-side fetch only | N/A | Remote images loaded by device may see IP | Disclosed §12 |
| NCAA / NCAA mirror | Scores, stats | Backend fetch | No reader information | NCAA terms; mirror license noted in script header | Server-side fetch only | N/A | No | Disclosed §12 |
| Mid-American Conference and member-school sites | Schedules, news, history, Hall of Fame; publisher previews | Backend fetch of public pages; reader opens publisher pages in the in-app browser for complete stories | No reader information sent for server fetch; direct connection for in-app publisher page | Site terms and privacy policies | Server-side fetch only for previews; reader controls opening the publisher page | In-app browser keeps publisher pages outside the app WebView | Publisher ads, cookies and paywall may apply | Disclosed §12 |
| Google News RSS and national outlets (ESPN, AP, CBS Sports, Yahoo Sports, Athlon Sports, FootballScoop, 247Sports, On3) | News headlines and previews; complete stories on the outlet page | Backend fetch for headlines; reader opens stories in the in-app browser | No reader information for server fetch; direct connection for the publisher page | Outlet and Google News terms | Server-side fetch only for headlines; external browser option available | In-app browser keeps the outlet outside the app WebView | Outlet ads, cookies and paywall may apply | Disclosed §12 |
| Fan blogs (Ball State of the Union, BG Football Talk) | Preview content; complete post on the blog platform | Backend fetch of RSS; reader opens post or blog links in the in-app browser | No reader information for server fetch; direct connection for the publisher page | Substack/Medium and author terms | Server-side fetch only for previews; external browser option available | In-app browser keeps the blog outside the app WebView | Blog platform ads, cookies and paywall may apply | Disclosed §12; needs terms review |
| CDNs (ESPN CDN, Sidearm CloudFront, publisher image hosts) | Images and logos | Reader directly | IP address, device type | Provider terms | Not configurable | Provider protections | No app tracking | Disclosed §12 |

## Notes

- Server-side retrieval of public athletic data does not send reader
  information to that organization. The inventory separates that from direct
  reader connections.
- Embedded YouTube playback is controlled by Google. The app does not pass
  saved teams or preferences to the player. Third-party advertising or data
  collection may occur in the player and is disclosed.
- The shared news publisher browser uses the phone's system browser view
  (`@capacitor/browser`: Safari View Controller on iOS, Chrome Custom Tabs on
  Android). It is not an app WebView and receives no Capacitor bridge,
  JavaScript interface, app tokens, saved teams or notification credentials.
  The publisher page may still use browser cookies or local storage under its
  own policy and the device browser's cookie settings. The web app falls back
  to a new browser tab because most publishers block framing.
- No advertising network, cross-app tracking SDK or analytics SDK is included.
