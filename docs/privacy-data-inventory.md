# Privacy data inventory

Status: Mobile #MACtion 2.2.0, January 2, 2027.

This inventory records what the web, iPhone, Android and backend applications
access, process, transmit, store or disclose. "Optional" means the feature is
off by default and requires consent. "Necessary" means the feature cannot work
without it. A random or hashed identifier can still distinguish an
installation, so it is not treated as anonymous.

## 1. Local preferences

| # | Data | Origin | Trigger | Optional / necessary | Reaches server | Purpose | Can identify installation | Stored | Third parties | Retention | Deletion | User control | Policy | Evidence |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Favorite school | Reader choice | Selecting a favorite | Necessary for that feature | No | Leading school in Today, Scores, Standings, News | No | `mac-favorite-school-v1` | None | Until changed or reset | Reset personalization | Privacy §3, §14 | `storageKeys.ts`, `favoriteSchool.ts` |
| 2 | Followed schools and sports | Reader choice | Following teams | Necessary | No | Filter and alerts | No | `mac-following-v1` | None | Until changed or reset | Reset personalization | §3, §14 | `useFollowing.ts` |
| 3 | Team filter setting | Reader choice | Toggle | Necessary | No | Show only followed teams | No | same | None | Until changed | Reset personalization | §3 | `useFollowing.ts` |
| 4 | Bottom bar shortcuts | Reader choice | Edit bottom bar | Necessary | No | Navigation | No | `mac-bottom-tabs-v2` | None | Until changed | Reset personalization | §3 | `bottomTabs.ts` |
| 5 | Notification preferences | Reader choice | Settings | Necessary for alerts | Yes, copy if alerts on | Alert types, scopes, games, frequency, quiet hours | No by itself; sent with subscription | `mac-notification-preferences-v1` | Push providers via server | Until changed or unsubscribe | Settings / server deletion | §7, §14 | `notificationPreferences.ts` |
| 6 | Followed Live Activity records | Reader action | Follow Live | Necessary for live tracking | Yes | Lock Screen / ongoing notification state | Activity ID is random; credential stays local | `mac-live-activities-v1` | APNs/FCM via server | Until stopped or game ends | Stop Following / server deletion | §8, §14 | `liveActivities.ts` |
| 7 | Notification device token cache | Native push registration | Enable alerts | Necessary for native alerts | Yes | Delivery address | Yes, delivery token | `mac-game-push-token-v1` | APNs/FCM | Until unregister | Disable alerts | §7 | `pushAlerts.ts` |
| 8 | Beta consent record | Reader choice | Settings | Optional | No | Whether optional beta reports run | No | `mac-beta-diagnostics-v1` | None | Until changed | Settings | §9 | `betaMonitoring.ts` |
| 9 | Beta install ID | Created when consent on | Opt in | Optional | Yes, hashed on server with one-way installation key | Count beta users and usage; bind deletion to installation | Yes, random ID plus one-way install key; server keeps beta ID only as hash | `mac-beta-install-id-v1` | Render (hashed) | Until opt out | Turn off beta diagnostics / server deletion | §9 | `betaMonitoring.ts` |
| 10 | Security consent record | Reader choice | Settings | Optional | No | Whether optional security reports run | No | `mac-security-consent-v1` | None | Until changed | Settings | §10 | `securityChecks.ts` |
| 11 | Installation secret | Created on first use | First storage access | Necessary for server deletion | With alerts, Live Activities, optional reports and deletion request | Derive installation key for scoping and deletion | Yes, secret is a credential and stays local | `mac-installation-secret-v1` | None in normal use | Until deletion/reset | Clear local data | §3, §13 | `installation.ts` |
| 12 | Pending report queues | Failed send while consent on | Network fault | Optional | Yes, when sent | Retry beta/security reports | Report contents only | `mac-beta-outbox-v1`, `mac-security-outbox-v1`, `mac-security-sent-v1` | Render if sent | Until sent or consent off | Turn off consent | §9, §10 | `betaMonitoring.ts`, `securityOutbox.ts` |
| 13 | Pending unsubscribe queue | Disable alerts while offline | Network fault | Necessary for retry | Yes, when sent | Remove server subscription | Endpoint/token | `mac-push-unsubscribe-pending-v1` | Render if sent | Until sent | Retry on launch | §7 | `pushAlerts.ts` |
| 14 | Live Activity disclosure flag | Reader action | First Follow Live | Necessary for consent record | No | Record that disclosure was shown | No | `mac-live-activity-disclosure-v1` | None | Until cleared | Clear site data | §8 | `FollowLiveButton.tsx` |

## 2. Cached public content

| # | Data | Origin | Trigger | Optional / necessary | Reaches server | Purpose | Can identify installation | Stored | Third parties | Retention | Deletion | User control | Policy | Evidence |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 15 | Scores, schedules, standings, champions, tracker, Hall of Fame, news cards and permitted native-reader payloads | Public feeds, Sidearm detail API and authorized pages | Opening screens and reading a story | Necessary for offline use | Already received from server | Show last good public data and instant reader content | No | `mac-cache:v3:*` (reader copies under `article:v2:<url>`) in local/session storage | Source providers via server | 24 hours | Clear cached content | §5, §14 | `persistentCache.ts`, `useArticle.ts` |
| 16 | Old reader cache entries | Old cache prefix/key | Pre-2.2.0 use | Legacy | Server previously returned old preview/full text | None; ignored by current app | No | `mac-cache:v2:*` and older `article:<url>` entries | Publishers | Expired/ignored | Cache prefix and article key changed | §5, §10 | `persistentCache.ts`, `useArticle.ts` |

## 3. Server-held data

| # | Data | Origin | Trigger | Optional / necessary | Reaches server | Purpose | Can identify installation | Stored | Third parties | Retention | Deletion | User control | Policy | Evidence |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 17 | Push subscription | Reader opts in | Enable alerts | Necessary for push | Yes | Send alerts | Yes, delivery token/address and one-way install key | `push_subscriptions` | APNs/FCM/browser push | Until unsubscribe or invalid token | Turn off alerts / server deletion | §7, §13 | `pushStore.ts` |
| 18 | Notification delivery records | Server sends alert | Delivery attempt | Necessary | Server-side | Track delivery and retries | Subscription ID | `notification_deliveries`, `alert_deliveries` | Push providers | 14 days | Removed with subscription/deletion | §13 | `pushStore.ts` |
| 19 | Live Activity registration | Reader follows a game | Follow Live | Necessary for live tracking | Yes | Lock Screen / ongoing notification updates | Activity ID, one-way install key, activity credential hash | `live_activities` | APNs/FCM | Active while following; ended rows removed within 24 hours | Stop Following / server deletion | §8, §13 | `liveActivityStore.ts` |
| 20 | Live Activity delivery records | Server sends update | Update attempt | Necessary | Server-side | Track delivery and retries | Activity ID | stored in `live_activities` bookkeeping | APNs/FCM | 14 days after end | Cleanup / deletion | §8, §13 | `liveActivityStore.ts` |
| 21 | Optional beta usage rows | Consent on | App open/screen view | Optional | Yes | Count active users and feature use | One-way hash of beta ID plus one-way installation key | `beta_activity` | Render | 120 days | Delete rows bound to installation key / expiry | §9, §13 | `betaMonitorStore.ts` |
| 22 | Optional beta crash reports | Consent on | Script error | Optional | Yes | Fix crashes | No install ID; platform/version/screen | `beta_crashes` | Render | 90 days | Expiry only | §9, §11 | `betaMonitorStore.ts`, `beta.ts` |
| 23 | Optional beta feedback | Reader submits form | Submit button | Optional | Yes | Product feedback | No install ID; platform/version/screen | `beta_feedback` | Render | 90 days | Expiry only | §11 | `beta.ts`, `betaMonitorStore.ts` |
| 24 | Optional security flags | Consent on | Failed integrity check | Optional | Yes | Detect misuse | One-way installation-derived ID | `security_flags` | Render | 30 days | Server deletion / expiry | §10, §13 | `securityFlagStore.ts` |
| 25 | Operational error records | Server error | Unhandled exception | Necessary for operations | Server-side | Diagnose service faults | Request path only; no body | `error_monitor` or equivalent | Render | Rotated/capped | Retention cleanup | §6 | `errorMonitor.ts` |
| 26 | Server request metrics | API request | Any API call | Necessary for operations | Server-side | Performance and health | Normalized route only | In-memory/metrics store | Render logs | Short operational window | Not user-controlled | §6 | `requestMetrics.ts` |
| 27 | Database backups | Scheduled job | Daily | Necessary for recovery | Server-side | Restore service | Same as source rows | SQLite backup files | Render disk | 7 days | Rotation; restored copy can hold rows deleted later | §13 | `sqliteDb.ts` |

A successful installation deletion sends an end update to matching Live
Activities before removing their rows. It then writes a one-way marker in
`installation_deletions` and in `installation-deletions.jsonl` next to the
database for 120 days. The marker blocks stale automatic registrations that
still carry the deleted installation key; it holds only a hash and deletion
time, never a secret, token or raw identifier. A restored backup from before a
deletion can contain deleted rows; on startup, rows whose installation key
matches a surviving marker are removed again, and other restored rows keep
their normal expiry jobs. The device no longer holds the secret or consent to
re-register them.

## 4. Network and hosting data

| # | Data | Origin | Trigger | Optional / necessary | Reaches server | Purpose | Can identify installation | Stored | Third parties | Retention | Deletion | User control | Policy | Evidence |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 28 | HTTP method, normalized route, status, duration | API request | Any API call | Necessary | Yes | Operate and protect service | No identifiers | Request log line | Render | Provider log period | Not user-controlled | §6 | `index.ts`, `requestMetrics.ts` |
| 29 | IP address and device/browser type | API request | Any API call | Necessary for hosting | Yes | Hosting provider standard logs | Provider may derive this | Render logs | Render | Provider period | Not user-controlled | §6, §17 | Render terms |
| 30 | Public health/status output | Monitoring | Health check | Necessary | Yes | Public service status | No | Response only | None | Not stored | Not applicable | §6 | `operations.ts`, `publicPages.ts` |

## 5. Third-party media and content

| # | Data | Origin | Trigger | Optional / necessary | Reaches server | Purpose | Can identify installation | Stored | Third parties | Retention | Deletion | User control | Policy | Evidence |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 31 | Native reader article payload, metadata and source link | RSS/Atom feeds, Sidearm story detail API and authorized publisher pages | Opening a story | Necessary for feature | Server reads approved feeds/structured APIs/authorized pages only; non-authorized pages are never fetched | Show permitted headline, date, attribution, image and sanitized article blocks: full only for `authorized-full`, otherwise feed excerpt or summary | No user data sent to publisher for server reads | `news-content:*` snapshots in server SQLite; permitted reader copy cached locally | Publisher/Sidearm via server | Server last-good snapshots; client 24 hours | Clear cached content / replace snapshot | §5, §12 | `articleService.ts`, `newsContentStore.ts`, `feedXml.ts`, `articleBlocks.ts` |
| 34 | Publisher page in shared in-app browser | Original publisher website | Reader explicitly taps Read original story, Read original post, Open on platform or Open in External Browser | Necessary for explicit source action | Device connects directly to publisher; app server is not in the path | Show the complete original publisher page after an explicit tap | Publisher may see IP address, device/browser details, cookies/local storage, login or subscription actions | Publisher-side only; browser view data may persist under device browser cookie settings | Publisher, its ad and analytics providers | Publisher and browser cookie policy | Publisher controls; reader can use Open in External Browser or clear browser data | Explicit only; no automatic page load on story tap; native page has Done/Close; failed opens offer Retry and optional Open in External Browser; §12 | `publisherBrowser.ts`, `NewsArticlePage.tsx`, `ExternalFanBlogPostPage.tsx`, `FanBlogsPage.tsx` |
| 32 | YouTube embedded player data | Reader plays highlight | Play button | Provider-controlled | Browser connects to Google | Play highlight | Google may collect under its policy | Provider-side | Google/YouTube | Provider policy | Provider controls | §12 | YouTube embed |
| 33 | Podcast/radio stream connection | Reader plays audio | Play button | Provider-controlled | Device connects to provider | Play audio | Provider may see IP/device type | Provider-side | Podcast/radio providers | Provider policy | Provider controls | §12 | Audio player |

## 6. Data not requested

The app does not request or create an account, and does not request name,
email, password, phone number, contacts, photos, precise location, health data,
advertising identifier or hardware serial number. It does not use advertising,
profiling or cross-app/cross-site tracking. See Privacy Policy §4.

## 7. Notes on anonymity

- Beta install IDs are random, but they distinguish an installation over time.
- Installation keys and security device IDs are one-way hashes, but they still
  distinguish an installation.
- Push tokens and Live Activity tokens are credentials and can identify a
  device to the push provider.
- Server logs can contain IP addresses, which can identify a person in some
  cases. The app does not use them for that purpose.
