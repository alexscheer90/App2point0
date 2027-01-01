# Third-party privacy inventory

Status: Mobile #MACtion 2.2.0, December 31, 2026. This is a technical inventory,
not legal advice. Confirm current terms and data processing agreements before
commercial distribution.

| Provider | Purpose | Connection | User information it may receive | Terms / policy | Privacy options | Data protections | Ads / cookies / tracking | Additional disclosure / consent |
|---|---|---|---|---|---|---|---|---|
| Render | Hosting, database disk, backups, server logs | Backend | IP address, request time, device/browser type, API route shapes | Render privacy policy and terms | Standard plan settings only | Provider-side disk and transport protections; no app-level encryption at rest claimed | No app advertising; standard access logs | Disclosed §6, §12 |
| Apple Push Notification service | iOS push delivery | Backend to Apple | Device push token, notification content | Apple privacy policy and developer terms | User controls OS notification settings | Provider protections | No | Disclosed §7, §12 |
| Apple TestFlight | Beta distribution | Reader to Apple | Apple ID, device info, crash/feedback per Apple | Apple terms | User leaves TestFlight | Provider protections | No app tracking | Disclosed §12; store disclosure |
| Firebase Cloud Messaging | Android push delivery | Backend to Google | Device token, notification content | Google privacy policy and terms | User controls OS notification settings | Provider protections | No | Disclosed §7, §12 |
| Browser push service | Web push delivery | Browser to push service | Push endpoint, subscription keys | Browser vendor policy | User disables notifications | Provider protections | No | Disclosed §7, §12 |
| YouTube / Google embedded player | Highlight video playback | Reader directly to Google | IP address, device/browser info, playback data, cookies Google may set | Google privacy policy, YouTube terms of service, embed requirements | Reader controls playback; app does not autoplay or pass preferences | Provider protections | Google may set cookies or collect data; third-party advertising may be part of the player | Disclosed §12; Terms §8; store disclosure |
| Podcast providers (Anchor, Art19, SoundCloud, Buzzsprout, StreamGuys) | Podcast audio playback | Reader directly to provider | IP address, device type, playback request | Provider policies | Reader chooses whether to play | Provider protections | Provider-dependent | Disclosed §12; Terms §8 |
| Radio / audio stream providers (Varsity Network, iHeartRadio, Amperwave, LeanStream, school streams) | Live and school audio | Reader directly, or server proxy for LeanStream | IP address, device type; proxy sees server IP instead of reader for proxied streams | Provider terms | Reader chooses whether to listen | Provider protections | Provider-dependent | Disclosed §12; Terms §8; proxy use needs terms review |
| ESPN | Scores, schedules, stats, logos | Backend fetch of public data | No reader information sent by the app | ESPN terms | Server-side fetch only | N/A | Remote images loaded by device may see IP | Disclosed §12 |
| NCAA / NCAA mirror | Scores, stats | Backend fetch | No reader information | NCAA terms; mirror license noted in script header | Server-side fetch only | N/A | No | Disclosed §12 |
| Mid-American Conference and member-school sites | Schedules, news, history, Hall of Fame | Backend fetch of public pages | No reader information sent by the app | Site terms | Server-side fetch only | N/A | Links open publisher site | Disclosed §12 |
| Google News RSS and national outlets (ESPN, AP, CBS Sports, Yahoo Sports, Athlon Sports, FootballScoop, 247Sports, On3) | News headlines and previews | Backend fetch | No reader information | Outlet and Google News terms | Server-side fetch only | N/A | Links open publisher site | Disclosed §12 |
| Fan blogs (Ball State of the Union, BG Football Talk) | Preview content | Backend fetch of RSS | No reader information | Substack/Medium and author terms | Server-side fetch only | N/A | Links open publisher site | Disclosed §12; needs terms review |
| CDNs (ESPN CDN, Sidearm CloudFront, publisher image hosts) | Images and logos | Reader directly | IP address, device type | Provider terms | Not configurable | Provider protections | No app tracking | Disclosed §12 |

## Notes

- Server-side retrieval of public athletic data does not send reader
  information to that organization. The inventory separates that from direct
  reader connections.
- Embedded YouTube playback is controlled by Google. The app does not pass
  saved teams or preferences to the player. Third-party advertising or data
  collection may occur in the player and is disclosed.
- No advertising network, cross-app tracking SDK or analytics SDK is included.
