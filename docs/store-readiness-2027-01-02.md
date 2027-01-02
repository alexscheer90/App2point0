# Store readiness worksheets and native permissions inventory

Date: January 2, 2027. App version: Mobile #MACtion `2.2.0`.
This document is an evidence-based preparation worksheet, not legal advice.
Submit store forms only after the final build is chosen and counsel/owner review
is complete.

**January 2027 legal revision:** `shared/legal.ts` now carries the revised
independent status, institutional relationships, IP, news, rights-holder
inquiry, warranty, liability and support wording, effective January 2, 2027.
The owner reports participating schools supplied branding assets and news feeds
with authorization; retain evidence privately and confirm scope per school.
Independent media providers are not authorized by institutional school
permissions. Store listing copy and disclaimers are in `docs/store-compliance.md`;
the production `/privacy` and `/support` pages need redeployment and recheck.
Earlier live-check notes below record the prior December 31, 2026 page text.

Status labels used here: `PASS`, `FAIL`, `NOT VERIFIED`,
`NOT SUPPORTED`, and `OWNER ACTION REQUIRED`.

## 1. Evidence snapshot

| Item | Value | Evidence |
| --- | --- | --- |
| Web/server version | `2.2.0` | `package.json`; live `/api/health` returned `version: "2.2.0"` on January 2, 2027 |
| iOS bundle ID | `CSC-POD.MAC-APP-Like-ESPN` | `ios/App/App.xcodeproj/project.pbxproj` |
| iOS widget bundle ID | `CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget` | `ios/App/App.xcodeproj/project.pbxproj` |
| App Store Connect record | Apple ID `6463467308`, SKU `111946` | `codemagic.yaml`, `docs/release-process.md` |
| Android application ID | `com.mobilemaction.app` | `capacitor.config.ts`, `android/app/build.gradle` |
| Android version | `versionName "2.2.0"`, `versionCode 5` | `android/app/build.gradle` |
| Android SDK levels | min 26, compile/target 37 | `android/variables.gradle` |
| iOS deployment target | iOS 16.0 app, iOS 16.2 widget extension | `project.pbxproj` |
| Production API | `https://mobile-maction-api.onrender.com` | `.env.example`, `codemagic.yaml`, `render.yaml` |
| Production push status | `web: true`, `ios: true`, `android: false` | `/api/push/config` on January 2, 2027 |
| Privacy Policy URL | `https://mobile-maction-api.onrender.com/privacy` | HTTP 200 on January 2, 2027 before the legal revision; redeploy and recheck the revised page |
| Support URL | `https://mobile-maction-api.onrender.com/support` | HTTP 200 on January 2, 2027 before the legal revision; redeploy and recheck the revised page |
| Support email | `Mobilemaction@gmail.com` | `shared/legal.ts` `DEFAULT_SUPPORT_EMAIL` |
| Policy date | January 2, 2027 | `shared/legal.ts` `LEGAL_LAST_UPDATED`; production page previously showed December 31, 2026 and needs redeploy |
| App targets | iPhone and iPad (`TARGETED_DEVICE_FAMILY = "1,2"`) | `project.pbxproj` |
| Native privacy manifests | Present in app and widget targets | `ios/App/App/PrivacyInfo.xcprivacy` and `ios/App/LiveActivityWidget/PrivacyInfo.xcprivacy`, both registered in `project.pbxproj`; checked by CI |
| Store screenshots in repository | None; only `store-assets/play-icon-512.png` (512×512 RGB) | `store-assets/` |

## 2. Apple App Privacy disclosure worksheet

Use this table for App Store Connect **App Privacy**. “Conditional” means the
feature is off until the reader turns it on or starts the feature. “Linked to
user” means linked to an account, name, email address or other identity. The
app has no account and no sign-in.

| Apple data category | Collected? | Linked to user? | Used for tracking? | Purpose | Retention and evidence |
| --- | --- | --- | --- | --- | --- |
| Contact Info (name, email, phone, address, other contact info) | No | No | No | Not applicable | No account or contact form. Support email is sent by the reader from their own mail app, outside the app. Evidence: `shared/legal.ts` §4, §11; `client/src/lib/*` storage keys. |
| Health & Fitness | No | No | No | Not applicable | No permission or code path. |
| Financial Info | No | No | No | Not applicable | No purchases, payments or payment SDK. |
| Location | No | No | No | Not applicable | No location permission or API. |
| Sensitive Info | No | No | No | Not applicable | Not requested. |
| Contacts | No | No | No | Not applicable | No contacts permission or API. |
| Photos or Videos | No | No | No | Not applicable | No photo library or camera permission. |
| User Content → Other User Content | Conditional (only when the reader submits the optional beta feedback form) | No | No | App Functionality | Up to 2,000 characters plus platform, app version and broad screen category. No installation ID or email is sent with the form. Kept up to 90 days. Evidence: `shared/legal.ts` §11; `shared/beta.ts`; `server/services/betaMonitorStore.ts`. |
| Browsing History | No | No | No | Not applicable | The server fetches public feeds. It does not record the reader's browsing history. |
| Search History | No | No | No | Not applicable | Search fields operate locally in the app; no search history is sent to the server. |
| Identifiers → Device ID | Conditional (notification token or Live Activity token when those features are on; random beta ID when optional beta diagnostics is on; one-way installation-derived ID when optional security reporting is on and a check fails) | No | No | App Functionality, Analytics (optional beta diagnostics), Security (optional security reports) | Push token until notifications are turned off or the token becomes invalid; Live Activity token until stopped/ended, with rows removed within 24 hours and delivery records within 14 days; beta usage rows up to 120 days; security flags up to 30 days. These are app/installation or push tokens, not the advertising ID or hardware serial number. Evidence: `shared/legal.ts` §3, §7–§10, §13; `docs/privacy-data-inventory.md` rows 7, 9, 17, 19, 24. |
| Purchases | No | No | No | Not applicable | No in-app purchases or subscriptions sold in the app. |
| Usage Data → Product Interaction | Conditional (only when **Share optional beta diagnostics** is on; off by default) | No | No | Analytics, App Functionality | App open and broad screen categories; server keeps a one-way hash of the random beta ID plus a one-way installation key for deletion. Up to 120 days. Evidence: `shared/legal.ts` §9; `client/src/lib/betaMonitoring.ts`; `server/services/betaMonitorStore.ts`. |
| Usage Data → Advertising Data | No | No | No | Not applicable | No advertising SDK, no IDFA and no tracking permission. |
| Diagnostics → Crash Data | Conditional (only when optional beta diagnostics is on and a script/WebView error occurs) | No | No | App Functionality | Redacted error message and stack trace with no installation ID. Up to 90 days. Native process crashes outside the WebView are not sent by the app. Evidence: `shared/legal.ts` §6, §9; `client/src/lib/betaMonitoring.ts`. |
| Diagnostics → Performance Data | No separate app-level performance collection | No | No | Not applicable | Server request timings use normalized routes and no user identifier. Evidence: `shared/legal.ts` §6; `docs/privacy-data-inventory.md` row 26. |
| Diagnostics → Other Diagnostic Data | No | No | No | Not applicable | No separate diagnostic type. |
| Other Data Types | No separate type beyond the rows above | No | No | Not applicable | Push tokens and Live Activity tokens are listed under Device ID above. Confirm Apple's category choice with counsel if preferred under Other Data. |

**Tracking answer:** No. The app does not track readers across apps or
websites, does not use an advertising identifier and does not share data with a
data broker. Embedded YouTube playback is controlled by Google and is described
in the Privacy Policy §12. The app does not pass saved teams or the favorite
school to YouTube.

**Linked-to-user answer:** No. The app has no account, name, email address or
other identity to link records to. Random installation and activity IDs are
scoped to an installation or device.

**Owner/counsel review items for Apple:**

- Confirm whether Apple classifies push tokens, Live Activity tokens and random
  installation IDs under **Identifiers → Device ID** or **Other Data Types**.
  The table discloses them either way; do not answer “No” for all identifiers.
- Do not copy the older `docs/store-privacy-disclosures.md` row “Identifiers
  (device ID): No”; it conflicts with the later disclosure in
  `docs/store-compliance.md` and `shared/legal.ts`.
- The app can collect optional diagnostics and feedback only after consent or a
  reader action. Declare those data types because the capability is in the
  shipped build.
- Native crash reports outside the WebView are not collected.

## 3. Google Play Data Safety worksheet

Use this table for Play Console **App content → Data safety**. “Collected”
means the app transmits the data off the device. “Shared” means transferred to
a third party for its own use; service providers that process data only for the
developer are explained in the note below.

| Play data type | Collected? | Shared with third parties? | Optional? | Purpose | Retention, deletion and evidence |
| --- | --- | --- | --- | --- | --- |
| App activity → App interactions | Yes, conditional | No | Yes, off by default (Share optional beta diagnostics) | Analytics, App functionality | App open and broad screen categories with a hashed random beta ID and one-way installation key. Up to 120 days. Evidence: `shared/legal.ts` §9; `client/src/lib/betaMonitoring.ts`; `server/services/betaMonitorStore.ts`. |
| App info and performance → Crash logs | Yes, conditional | No | Yes, off by default (Share optional beta diagnostics) | App functionality | Redacted script/WebView error text and stack trace; no installation ID. Up to 90 days. Native crashes are not collected. Evidence: `shared/legal.ts` §9. |
| App info and performance → Diagnostics | No | No | Not applicable | Not applicable | Server request timings are normalized and have no user identifier. No separate performance or battery diagnostic collection was found. |
| Device or other IDs | Yes, conditional | No | Conditional: push or Live Activity features must be enabled; beta diagnostics and security reports are opt-in and off by default | App functionality, Analytics (beta), Security (optional reports) | Push token/Live Activity token until turned off or invalid (delivery records 14 days; ended Live Activity rows 24 hours); random beta ID hash up to 120 days; security ID flag up to 30 days. Evidence: `shared/legal.ts` §3, §7–§10, §13. |
| Personal info → Email address | No | No | Not applicable | Not applicable | Received only if the reader chooses to send an email from their own mail app, outside the app's data collection. |
| Personal info → Name, phone number, address, user IDs, race/ethnicity, political or religious beliefs, sexual orientation | No | No | Not applicable | Not applicable | No account or profile. |
| Financial info | No | No | Not applicable | Not applicable | No purchases inside the app. |
| Location | No | No | Not applicable | Not applicable | No location permission or API. |
| Health and fitness | No | No | Not applicable | Not applicable | Not requested. |
| Messages (emails, SMS, in-app messages) | No | No | Not applicable | Not applicable | Beta feedback is submitted to the developer only; it is not user-to-user messaging. Listed under User content below. |
| Photos and videos, audio files, files and docs | No | No | Not applicable | Not applicable | No permission or upload feature. Media playback reads streams; it does not upload files. |
| Calendar, contacts | No | No | Not applicable | Not applicable | No permission or API. |
| Web browsing history | No | No | Not applicable | Not applicable | Server fetches public feeds. Reader browsing history is not recorded. |
| App search history | No | No | Not applicable | Not applicable | Searches stay local to the app. |
| Installed apps | No | No | Not applicable | Not applicable | No package query or installed-app API use found in app code. |
| User content → Other user-generated content | Yes, conditional (only when submitted) | No | Yes, user action | App functionality | Beta feedback form, up to 2,000 characters, platform, app version, screen category. No ID or email attached. Up to 90 days. Evidence: `shared/legal.ts` §11; `server/services/betaMonitorStore.ts`. |
| Advertising data / ads | No | No | Not applicable | Not applicable | No ads or advertising SDK. |

**Other Data safety answers:**

- **Data is encrypted in transit:** Yes. Production API and push/provider
  connections use HTTPS/TLS. Local `capacitor://`/`https://localhost` WebView
  assets are inside the app sandbox.
- **Users can request that data be deleted:** Yes. In-app **Settings →
  Privacy & Data** sends an installation-scoped deletion request to
  `/api/privacy/delete`. Readers can also use the support email. Explain in the
  Play form that beta crash reports and feedback hold no installation ID and
  expire under the 90-day limit; rotating database backups can hold deleted rows
  for up to 7 days. Evidence: `shared/legal.ts` §13; `server/routes/privacy.ts`.
- **Account creation:** No account is required. No login or test account is
  needed for review.
- **Independent security review:** No.
- **Ads:** No ads. No third-party advertising or analytics SDK is bundled.
- **Target audience:** General sports audience, not directed to children under
  13. Confirm the selected age groups in Play Console and the content rating.
- **Shared-data note for owner/counsel:** The app sends push tokens and
  notification content to Apple/Google push services and sends report data to
  Render as hosting provider. It does not sell data or share it for advertising
  or analytics. Embedded YouTube playback connects the device directly to
  Google and is controlled by Google. Confirm Play's service-provider
  definition and whether the embedded YouTube player requires a “shared”
  answer before submitting.
- **Correction to older drafts:** `docs/store-compliance.md` says the device
  security check cannot be turned off. The local check always runs on the
  device, but **reporting a failed check is off by default and requires
  explicit opt-in** (`shared/legal.ts` §10; `client/src/lib/securityChecks.ts`).
  Do not tell readers or Play that reports are always collected.
- The native reader follows per-source policies in `shared/newsSources.ts`:
  `authorized-full` sources show complete text where available; others show a
  permitted excerpt or summary. The old preview-only default and global
  `NEWS_READER_MODE=full` descriptions are superseded. Owner-reported school
  authorization for supplied school feeds has private evidence and scope to
  confirm per school; independent media providers are not covered by school
  permissions.

## 4. Native permissions inventory

### 4.1 iOS

| Item | Present? | Why it exists | Evidence and notes |
| --- | --- | --- | --- |
| Push Notifications entitlement | Yes | APNs alerts and Live Activity updates | `ios/App/App/App.entitlements` has `aps-environment = development` (Debug); `App.entitlements.release` has `aps-environment = production` (Release/TestFlight) |
| Remote notifications background mode | Yes | Alert delivery while backgrounded | `UIBackgroundModes` includes `remote-notification` |
| Background audio | Yes | Podcast/radio playback continues with the screen locked | `UIBackgroundModes` includes `audio`; native audio plugin uses AVFoundation/MediaPlayer controls |
| Live Activities | Yes | Lock Screen and Dynamic Island score tracking | `NSSupportsLiveActivities = true`; `NSSupportsLiveActivitiesFrequentUpdates = true`; widget target `LiveActivityWidgetExtension` embedded in the app |
| Lock Screen / Dynamic Island widget extension | Yes | Live score presentation and tap deep link | `ios/App/LiveActivityWidget/Info.plist` has `NSExtensionPointIdentifier = com.apple.widgetkit-extension`; widget bundle ID `CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget` |
| Custom URL scheme | Yes | Live Activity tap opens `mobilemaction://games/<id>`; other app links | `CFBundleURLSchemes` includes `mobilemaction`; `LiveActivityPlugin.swift` validates allowed paths |
| Jailbreak URL queries | Yes | Local integrity check uses `canOpenURL` for `cydia`, `sileo`, `zbra`, `undecimus` | `LSApplicationQueriesSchemes`; no data leaves the device unless optional security reporting is on. Be ready for an App Review question about these schemes. |
| Camera, microphone, photo library, contacts, location, health, Bluetooth, tracking usage strings | No | Not requested | No matching keys in `Info.plist`; no ATT prompt or advertising ID. The `postinstall` audio patch uses `.playback` for normal playback and skips `.playAndRecord`, so no microphone prompt occurs |
| App Transport Security exception | No | HTTPS only | No `NSAppTransportSecurity` key; default ATS applies. Production API is HTTPS. |
| App Groups | No | State is shared through the server/APNs | Do not add App Groups; Live Activity pushes use the app's push capability and the activity token |
| `UIRequiredDeviceCapabilities` | `armv7` | Legacy Xcode value present in `Info.plist` | Owner action: confirm this does not exclude any supported iPhone/iPad in App Store Connect or remove it only if the build/test matrix proves it is unnecessary |
| Orientations | iPhone portrait + landscape left/right; iPad all four | Preserve existing behavior | `UISupportedInterfaceOrientations` in `Info.plist`; physical rotation still NOT VERIFIED |

### 4.2 Android

The source manifest declares the first three permissions. The native audio
plugin's manifest contributes the remaining three. A final merged manifest from
the signed AAB must be inspected because transitive AndroidX, Media3 and
Firebase libraries can add permissions that are not visible in source files.

| Permission or component | Source | Purpose | Notes |
| --- | --- | --- | --- |
| `android.permission.INTERNET` | App manifest; YouTube plugin manifest | API, audio/video streams, push delivery | No sensitive user data permission |
| `android.permission.POST_NOTIFICATIONS` | App manifest | Standard alerts and ongoing live-score notification on Android 13+ | Runtime permission is requested only when the reader enables notifications/Follow Live; denial blocks the feature and shows an explanation |
| `android.permission.POST_PROMOTED_NOTIFICATIONS` | App manifest | Android 16+ Live Updates promoted ongoing notification | Normal permission; older Android versions use a standard ongoing notification and do not show a promoted control |
| `android.permission.FOREGROUND_SERVICE` | Native audio plugin manifest | Background audio playback | Merged from `@smartcompanion/native-audio-player` |
| `android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK` | Native audio plugin manifest | Foreground media playback service on Android 14+ | Service has `foregroundServiceType="mediaPlayback"` |
| `android.permission.MODIFY_AUDIO_SETTINGS` | Native audio plugin manifest | Audio focus and routing for playback | Not a runtime dangerous permission |
| `AudioPlayerService` + `MediaButtonReceiver` | Native audio plugin manifest | Media session, lock-screen and Bluetooth headset controls | Both are declared `exported="true"` with Media3 intent filters; review in the merged manifest and Play app content |
| `LiveScoreMessagingService` | App manifest | Receives FCM alert and Live Activity data messages while backgrounded or closed | Replaces the push plugin's `MessagingService` (`tools:node="remove"`) so only one service handles FCM |
| `FileProvider` | App manifest | Local file sharing support from Capacitor | `exported="false"`; authority `${applicationId}.fileprovider` |
| `android:allowBackup="false"`, `fullBackupContent="false"`, data extraction rules | App manifest and `res/xml/data_extraction_rules.xml` | Keep local preferences, tokens and credentials out of Android cloud backup and device transfer | Keep these checks in CI and in the signed AAB manifest |
| Camera, microphone, location, contacts, storage, phone state, advertising ID | Not declared in app or plugin source | Not requested | Confirm absence in the final merged manifest; no `READ_MEDIA_*` or `WRITE_EXTERNAL_STORAGE` found |

**Android build facts to verify at signing and Play upload:**

- `minSdkVersion = 26`, `compileSdkVersion = 37`, `targetSdkVersion = 37`.
- Play requires new apps and updates to target API 36 or higher since
  August 31, 2026; API 37 is above that floor. Google has stated API 37 will be
  required in August 2027; confirm the exact date in Play Console before each
  upload.
- Gradle wrapper `9.8.2`, Android Gradle Plugin `9.4.1`, Google Services plugin
  `4.5.0`, Java 21, Capacitor `9.2.0`.
- 16 KB memory page size compatibility: no app-owned native `.so` libraries
  were found. The `android-play-beta` Codemagic workflow and GitHub Actions
  debug-APK workflow now check packaged `.so` files for 16 KB ELF segment
  alignment. Status: `NOT VERIFIED` until the signed AAB is built and its
  check passes; also confirm in Play Console's app bundle explorer.

## 5. Third-party SDK and dependency inventory

### 5.1 Native SDKs and plugins

| SDK or plugin | Version | Licence | Platform | Purpose | Privacy manifest / notes |
| --- | --- | --- | --- | --- | --- |
| `@capacitor/core` | 9.2.0 | MIT | iOS, Android, web | Native bridge runtime | `@capacitor/ios` ships a `PrivacyInfo.xcprivacy` with empty accessed-API/collected-data arrays and `NSPrivacyTracking=false` |
| `@capacitor/ios` / `@capacitor/android` | 9.2.0 | MIT | iOS, Android | WebView container and native bridge | Android library manifests add no permissions in the checked package; inspect merged manifest |
| `@capacitor/push-notifications` | 9.0.2 | MIT | iOS, Android | APNs/FCM registration, permission and token events | No `PrivacyInfo.xcprivacy` in the package; Android uses `firebase-messaging` |
| `@capgo/capacitor-youtube-player` | 9.0.4 | MPL-2.0 | iOS, Android | Native YouTube highlight player | No `PrivacyInfo.xcprivacy` in the package; Android pulls `com.pierfrancescosoffritti.androidyoutubeplayer:core:12.1.2`; YouTube playback is governed by YouTube/Google terms |
| `@smartcompanion/native-audio-player` | 3.0.0 | BSD-2-Clause | iOS, Android | Background audio, lock-screen metadata, remote commands, interruptions | No `PrivacyInfo.xcprivacy` in the package; Android pulls AndroidX Media3 `media3-exoplayer` and `media3-session` 1.11.1 and declares foreground media permissions |
| `firebase-messaging` (Android) | 25.0.1 | Apache-2.0 (Android Firebase SDK) | Android | FCM delivery | Configured through `google-services.json`; no Firebase Analytics or Crashlytics SDK is present |
| Google Services Gradle plugin | 4.5.0 | Apache-2.0 | Android build | Applies `google-services.json` only when the file exists | Plugin is conditional in `android/app/build.gradle` |
| `web-push` (server) | 4.0.0 | MPL-2.0 | Node server | Web Push delivery | Not bundled in the phone apps; no client-side SDK |

**Other native AndroidX dependencies:** AppCompat 1.8.0, CoordinatorLayout
1.3.0, Core 1.19.1, Core SplashScreen 1.2.0, Activity 1.13.0, Fragment 1.9.1,
WebKit 1.17.1, Window 1.5.1, Media3 1.11.1, YouTube player core 12.1.2.
Review the final Gradle dependency report and Play Console SDK index with the
signed AAB.

**Not present:** Firebase Analytics, Firebase Crashlytics, Google Mobile Ads,
Facebook SDK, TikTok SDK, Adjust/AppsFlyer, Sentry, Segment, Mixpanel, OneSignal
or any advertising/tracking SDK. The only crash/usage collection is the app's
own opt-in beta service described above.

### 5.2 Web and server libraries

`package.json` contains the complete list: React 18.3.1, Wouter 3.3.5,
TanStack React Query 5.60.5, Radix UI packages, lucide-react, Recharts, Embla
Carousel, Vaul, Zod, Express 4.22.3, `ws`, `fast-xml-parser`, `cheerio`,
`rss-parser`, `sharp`, `web-push`, `axios` and supporting packages. The
repository has no ad, analytics or third-party crash SDK. Mixed open-source
licences are listed in `package-lock.json`; a consolidated
`THIRD_PARTY_NOTICES` file and the MIT/package licence conflict are unresolved
(`docs/content-ownership.md`, `docs/intellectual-property-audit.md`).

### 5.3 Service providers that receive data

| Provider | What it receives | Evidence / disclosure |
| --- | --- | --- |
| Render | Hosted API requests, standard server logs (may include IP address, time, device type), SQLite database and backups | Privacy Policy §6, §12, §17; `docs/third-party-privacy-inventory.md` |
| Apple Push Notification service / TestFlight | Push token, notification and Live Activity content; TestFlight tester/device data under Apple's terms | Privacy Policy §7, §8, §12 |
| Firebase Cloud Messaging (Google) | Android push token and notification/Live Activity data messages | Privacy Policy §7, §8, §12; `/api/push/config` currently reports `android: false` |
| Browser push service | Web Push endpoint and subscription keys | Privacy Policy §7, §12 |
| YouTube / Google embedded player | IP address, device/browser and playback data; Google may set cookies | Privacy Policy §12; `docs/third-party-privacy-inventory.md` |
| Podcast and radio providers | IP address, device type and playback request when the reader plays audio | Privacy Policy §12 |
| Public data sources (ESPN, NCAA, MAC, schools, publishers, CDNs) | Server-side fetches send no reader data; device image loads may reveal IP address | `docs/privacy-data-inventory.md` §5; `docs/third-party-privacy-inventory.md` |

## 6. Apple privacy manifest and required-reason API status

Status: `PASS` (source and project registration), `NOT VERIFIED` (archive
privacy report / App Store review).

| Target or package | `PrivacyInfo.xcprivacy` | Finding |
| --- | --- | --- |
| App target `Mobile #MACtion` | Present | Added `ios/App/App/PrivacyInfo.xcprivacy`, tracked in `project.pbxproj` and copied into the app bundle. Declares no tracking and no tracking domains. Declares collected data matching §2: Device ID (app functionality, analytics), Other User Content (app functionality), Product Interaction (app functionality, analytics) and Crash Data (app functionality), all not linked and not used for tracking. Accessed API categories are empty. |
| Live Activity widget extension | Present | Added `ios/App/LiveActivityWidget/PrivacyInfo.xcprivacy`, tracked in `project.pbxproj` and included in widget resources. Declares no tracking, no collected data and no accessed API categories (the widget only displays data). |
| Custom native plugins (`LiveActivityPlugin`, `SecurityChecksPlugin`) | Covered by app manifest | Built into the app target; no separate manifest is required for source files in that target. |
| `@capacitor/ios` | Present | Declares empty `NSPrivacyAccessedAPITypes`, empty `NSPrivacyCollectedDataTypes`, empty tracking domains and `NSPrivacyTracking=false` |
| `@capacitor/push-notifications` | Missing | No manifest in the package; not on Apple's required third-party SDK list from the source check, but review its code and privacy report |
| `@capgo/capacitor-youtube-player` | Missing | No manifest in the package; wraps the YouTube IFrame player |
| `@smartcompanion/native-audio-player` | Missing | No manifest in the package; uses AVFoundation playback |

**Source findings for required-reason APIs:**

- The custom app Swift code uses `FileManager.default.fileExists` and
  `removeItem`/write for the jailbreak probe. Apple's file-timestamp required
  reason does not apply; file existence and deletion are not restricted APIs.
- Capacitor's `KeyValueStore.swift` and bridge files use `FileManager`
  existence/creation/removal calls and `UserDefaults` for preferences. The
  Capacitor package manifest declares no accessed API types. Confirm during the
  Xcode build whether UserDefaults reason `CA92.1` is needed by linked code.
- The widget uses `Date()` and `DateFormatter` for display; no restricted API
  call was found in the widget source scan.

**Remaining owner/verification actions:**

1. Re-run an Xcode archive and inspect the privacy report before submitting to
   the public App Store. Confirm the app/widget manifests are copied into the
   archive and check whether any linked dependency requires additional reasons.
2. Review the three Capacitor plugins for required-reason API use. Ask the
   plugin vendors for manifests or add reviewed manifests only where the
   licence/build process allows it.
3. Do not claim App Store privacy-manifest compliance until the archive
   privacy report is checked.

## 7. Store screenshot requirements

### Apple App Store

- Upload 1–10 screenshots per required device size, in `.jpeg`, `.jpg` or `.png`
  with no alpha channel or transparency.
- At least one screenshot is required for **iPhone with Dynamic Island (medium
  display)**: `1206×2622` or `1179×2556` portrait (swap for landscape).
- The app targets iPad (`TARGETED_DEVICE_FAMILY = "1,2"`), so an **iPad
  13-inch** screenshot set is also required: `2064×2752` or `2048×2732` portrait.
- A large Dynamic Island set (`1320×2868`, `1290×2796` or `1260×2736`) is
  recommended. If no large Dynamic Island set is provided, Apple's large Face ID
  sizes are listed as the fallback.
- Apple scales smaller devices from the largest uploaded set. Confirm the exact
  required rows in App Store Connect at upload time because Apple updated the
  device classes to Dynamic Island names.
- Current repository status: no store screenshots exist. `OWNER ACTION
  REQUIRED` — capture real screens from a signed production-API build (suggested:
  Today, Scores, Standings, School page, #MSCnarios, News, Settings). Do not use
  mock scores, invented screens or hidden diagnostics screens.

### Google Play

- At least 2 phone screenshots are required to publish; up to 8 per device type.
- Each side must be 320–3840 px; the long side must be no more than 2.3 times
  the short side; JPEG or 24-bit PNG with no alpha; up to 8 MB each.
- Use 9:16 portrait or 16:9 landscape. For featuring eligibility, provide at
  least 4 screenshots at 1080×1920 or larger.
- A **feature graphic** (`1024×500` PNG/JPEG, no alpha) is required; it is not
  in the repository. `store-assets/play-icon-512.png` (512×512 RGB) is present
  for the high-resolution icon.
- Tablet and Chromebook screenshots are optional unless targeting those devices
  with tablet-specific layouts; capture 7-inch and 10-inch sets if the listing
  will show tablet support.
- Use real app UI and real data. Do not show admin screens, credentials or
  personal information. Show the default theme or clearly show real favorite
  team theming without suggesting official affiliation.

## 8. Support and privacy policy URL verification

| Check | Result on January 2, 2027 | Status |
| --- | --- | --- |
| `https://mobile-maction-api.onrender.com/privacy` | HTTP 200 before revision; previously showed `Last updated: December 31, 2026`. Source now shows `January 2, 2027` | SOURCE PASS; PRODUCTION RECHECK REQUIRED AFTER DEPLOY |
| `https://mobile-maction-api.onrender.com/support` | HTTP 200 before revision; support email and category links present. Source now includes the revised Copyright & Content Rights procedure | SOURCE PASS; PRODUCTION RECHECK REQUIRED AFTER DEPLOY |
| Source of truth | `shared/legal.ts`; local tests check revised date and wording; policy date source = `January 2, 2027` | PASS (source check); live page recheck pending |
| Render free-plan behavior | Free services spin down after 15 minutes without inbound traffic and take about a minute to wake; the first page load may show a loading page | OWNER ACTION / infrastructure limitation (see §11) |
| Support mailbox monitored | Not verifiable from repository | OWNER ACTION REQUIRED |
| Legal review of policy/terms | Not recorded as complete | OWNER ACTION REQUIRED |

Keep both URLs live and unchanged through store review. If the production host
or support address changes, update `shared/legal.ts`, `SUPPORT_EMAIL`,
`VITE_SUPPORT_EMAIL`, App Store Connect and Play Console together.

## 9. Google Play content rating questionnaire preparation

Complete the IARC questionnaire in Play Console. Proposed answers based on the
current app content; the owner must confirm each answer in the console.

| Question area | Proposed answer | Evidence |
| --- | --- | --- |
| App category / content type | Sports news and scores reference app | `README.md`, `shared/legal.ts` |
| Violence, violent references, blood, gore | No | No violent content produced by the app; external sports news links may discuss games |
| Sexual content, nudity, suggestive content | No | Public sports news and scores; external publisher links are not an in-app feed of adult content |
| Profanity or crude humour | No | No user-generated public content; beta feedback is private to the developer |
| Controlled substances, alcohol, tobacco, gambling | No | No gambling, betting, lottery or age-restricted goods |
| User-generated content visible to other users | No | Beta feedback is submitted to the developer only, not published to other users |
| User-to-user communication or sharing location | No | No chat, comments or location sharing |
| Personal information sharing | No | No account or profile |
| Digital purchases | No | No in-app purchases |
| Advertising | No ads | No ad SDK or ad placement |
| External links / external content | Yes — links open publishers, audio/video providers and stores' own media players | News source links, YouTube highlights, podcast/radio streams; YouTube is an embedded third-party player |
| Interactive features | Reader can choose favorite/followed teams, play audio/video, and submit private beta feedback | No multiplayer, no chat, no trading |
| Likely rating | Expect the lowest general-audience rating (for example Everyone / PEGI 3 / ESRB E) | Confirm the actual IARC result before publishing |

Also complete these Play Console declarations:

- **Ads:** No ads.
- **App access:** All features are available without a login. Notifications,
  Live Activities and diagnostics are optional. Give reviewers a short note
  that no account is required and that live-game and notification checks depend
  on a real game and server push.
- **News app:** Answer the console's news declaration truthfully. The app
  aggregates public sports news and links to publishers; it is not a government
  app.
- **Target audience:** General sports fans, not directed to children under 13.
  Confirm age groups and whether the Families policy applies.
- **Data safety:** Use §3 of this document.
- **Content rating:** Use the table above.
- **Government, financial, health, VPN or anti-virus declarations:** Not
  applicable.

## 10. Store review notes

### 10.1 Apple App Review notes (draft)

> Mobile #MACtion is an independently developed sports information application
> for Mid-American Conference fans. It has no account, login, purchases, ads or
> subscriptions. Users can choose a favorite school, follow teams and sports,
> read scores, standings and news, play audio, and watch YouTube highlights.
>
> Notifications are optional and off by default. Settings asks for notification
> permission only after the user turns alerts on. Live Activities are optional
> and start only after the user taps Follow Live on a live game. Live score
> updates depend on a real game feed and server push; a reviewer can inspect
> the Follow Live disclosure, settings and fallback text without starting a
> live activity. The Live Activity widget is embedded as
> `CSC-POD.MAC-APP-Like-ESPN.LiveActivityWidget`.
>
> Audio playback supports background audio and lock-screen controls. The app
> uses the standard iOS media controls and YouTube's embedded player for
> highlight videos. External links open publisher, audio or video provider
> sites.
>
> The app runs local jailbreak/debugger checks on device. The checks never block
> use and do not send anything unless the user opts in to optional security
> reporting in Settings. The app has no tracking, advertising ID or
> cross-app/cross-site tracking. The privacy policy is at
> `https://mobile-maction-api.onrender.com/privacy` and support is at
> `https://mobile-maction-api.onrender.com/support`.
>
> Mobile #MACtion operates independently of the Mid-American Conference, the
> NCAA, their member institutions and third-party media organizations. Certain
> institutional materials were furnished by participating institutions with
> their knowledge and authorization; that does not imply endorsement,
> sponsorship, joint venture or agency, and the app is not an official
> publication or service of the MAC, the NCAA or their member institutions
> unless expressly stated otherwise.

### 10.2 Google Play review notes (draft)

> No account or sign-in is needed. All core scores, standings, news, audio and
> video features work without permissions. Notifications are optional and are
> requested only after the user enables alerts in Settings. Android 13+ shows
> the runtime notification prompt; older versions do not ask for it.
>
> Follow Live uses an ongoing silent notification by default. On Android 16+
> the notification may be promoted to a Live Update where the device supports
> it; on older versions it stays a standard ongoing notification. If
> notifications are denied, Follow Live is unavailable and the app explains how
> to enable them. Live score updates depend on a real game feed and server
> push, so reviewer testing may show the disclosure state when no live game is
> in progress.
>
> Background audio uses Android's media playback foreground service with
> lock-screen and Bluetooth controls. Highlight videos use an embedded YouTube
> player. No ads, in-app purchases, accounts, analytics SDK or public
> user-generated content are present.
>
> The production API is `https://mobile-maction-api.onrender.com`. Privacy
> policy: `https://mobile-maction-api.onrender.com/privacy`. Support:
> `https://mobile-maction-api.onrender.com/support` or
> `Mobilemaction@gmail.com`.

Do not include reviewer-only credentials in the app or repository. If review
asks about the hidden Data Sources screen, explain that five taps on the version
number in Settings → About opens a read-only support diagnostic; it is not
required for normal use.

## 11. Release, environment and rollback procedures

### 11.1 Version and release rules

- `package.json` `version` is the single marketing version source. Run
  `npm run sync:version` and `npm run check:version`; current value is `2.2.0`.
- iOS TestFlight uses the existing App Store Connect app
  `CSC-POD.MAC-APP-Like-ESPN` (Apple ID `6463467308`, SKU `111946`), preserves
  the existing `MAC Chat` group, and calculates the next build number above the
  latest TestFlight build. Release uses `App.entitlements.release`
  (`aps-environment = production`). Do not expire old builds or submit to the
  public App Store without owner approval.
- Android uses `com.mobilemaction.app`. `versionCode` must increase for every
  Play upload. The signed AAB workflow must calculate a code above the last
  uploaded build and preserve a separate debug APK workflow for testing.
- Production API value compiled into the app:
  `https://mobile-maction-api.onrender.com`. No credentials or path may be
  added to `VITE_API_BASE_URL`.
- Keep beta update notices enabled by platform. During beta,
  `APP_PUBLIC_STORE` stays off, `APP_PLAY_TESTING_URL` uses a Play testing
  opt-in URL only, and mandatory updates remain disabled. `docs/app-updates.md`
  is the source for `testflight`, `play-testing`, `public`, `web` and `beta`
  behavior.

### 11.2 Render free-plan and production limitations

`render.yaml` describes a paid plan with a persistent disk because a Render
free web service cannot attach a disk. The current production service reports
`storage.durable: true`, but the repository cannot prove the dashboard plan or
disk attachment. Known free-plan limits to document honestly:

- A free web service spins down after 15 minutes without inbound HTTP or
  WebSocket traffic and takes about one minute to wake. Requests during
  spin-up can be slow or fail before the service is ready.
- Free web services have an ephemeral filesystem. If production is actually on
  the free plan, SQLite files, push subscriptions, Live Activity rows, security
  reports and beta records are lost on deploy, restart or spin-down, and daily
  backups are not durable. The changing Web Push public key noted in
  `docs/release-process.md` is evidence that this needs owner verification.
- Background timers, board polling and notification delivery stop while the
  service is asleep. Do not promise real-time notifications or Live Activity
  updates during Render sleep, network loss, OS background restrictions or
  provider delays.
- Free instance hours are limited per workspace per month; exhausting them
  suspends free services until the next month.
- Do not add artificial traffic to keep Render awake. Verify the plan, disk,
  `DATA_DB_PATH=/var/data/mobile-maction.sqlite` and backups in Render before
  enabling push/Live Activity testing at scale.

### 11.3 Update and migration checks

Preserve these local keys and server records across upgrades:

- Local preferences: `mac-favorite-school-v1`, `mac-following-v1`,
  `mac-bottom-tabs-v2`, `mac-notification-preferences-v1`,
  `mac-live-activities-v1`, `mac-game-push-token-v1`,
  `mac-beta-diagnostics-v1`, `mac-security-consent-v1`,
  `mac-installation-secret-v1`, pending report/unsubscribe queues, and podcast
  playback progress keys.
- Server records for valid device registrations, notification preferences,
  quiet hours, frequency and Live Activity rows remain compatible because
  there is no account and no destructive reset in the current migration code.
  Automated migration coverage exists in `verify-notifications.ts` and
  `verify-notification-migration.ts`.
- Physical upgrade testing from the current TestFlight/Play beta builds is
  `NOT VERIFIED`. Test the checklist in `docs/push-notifications-live-activities-setup.md`
  and record device, OS, old build, new build and result.
- If an upgrade or migration is interrupted, keep local storage intact, retry
  token registration and pending unsubscribe queues on the next launch, and
  roll back the server only when the server change caused the failure. Do not
  clear tester data to fix a server bug.

### 11.4 Rollback

- **Backend:** In Render choose **Deploys → Rollback** to the last known-good
  deploy. If data is damaged, restore the newest verified SQLite backup from
  `/var/data/backups` (stop service, replace the database and remove `-wal` and
  `-shm`, then start). Check `/api/health`, `/api/status` and `/privacy` and
  `/support`. Revert a bad commit with `git revert`; do not rewrite `main`.
- **iOS:** Stop adding the build to TestFlight groups; keep prior builds
  available. Ship a fixed build with a higher build number and the same bundle
  ID/profiles. Do not submit to the public App Store.
- **Android:** Halt rollout or remove the bad release from the testing track;
  testers who installed it keep it until a fixed AAB with a higher `versionCode`
  is uploaded. Use Play App Signing; do not delete the app record or reuse a
  version code.
- **Native data:** Installed apps cannot be downgraded in place. Preserve
  storage keys and server schemas so old and new clients can coexist during
  rollout.

### 11.5 Credentials placement summary

| Credential | Store it in | Never put it in |
| --- | --- | --- |
| APNs auth key `.p8`, `APNS_KEY_ID`, `APNS_TEAM_ID` | Render environment (`APNS_KEY` or `APNS_KEY_FILE`) | Git, app bundle, Codemagic, logs, chat |
| Apple Distribution certificate and both App Store provisioning profiles | Codemagic code signing identities | Git, app bundle, Chat |
| App Store Connect API key / integration | Codemagic integration `Mobile MACtion` | Git, app bundle |
| `google-services.json` / `GOOGLE_SERVICES_JSON_BASE64` | Local build or Codemagic secret variable `GOOGLE_SERVICES_JSON_BASE64` | Git, app bundle, web assets, logs, chat |
| Optional `GOOGLE_PLAY_SERVICE_ACCOUNT_CREDENTIALS` | Codemagic secret variable (only for Play latest-build lookup; omit if not wanted) | Git, app bundle, logs, ordinary chat |
| Firebase service account JSON | Render `FCM_SERVICE_ACCOUNT_JSON` or `FCM_SERVICE_ACCOUNT_FILE` | Git, Codemagic, app bundle, chat |
| Android upload keystore and passwords | Owner vault and Codemagic Android keystore signing | Git, app bundle, ordinary chat |
| Google Play developer account and Play App Signing | Play Console owner account | Repository |
| VAPID keys (Web Push) | Render environment or SQLite-generated store | Git |
| `VITE_API_BASE_URL` | Codemagic `production` group | Not a secret; must be the HTTPS production origin |
| Support mailbox access | Owner-controlled mailbox | Repository |

**Credential rotation findings:**

- `docs/security-audit.md` and `docs/operational-runbook.md` state that the old
  APNs key created during 2.1.0 setup has not been revoked and must be treated
  as potentially exposed. Owner action: verify delivery with the current key,
  then revoke the old key in Apple Developer.
- No credential was found in the tracked source tree by the earlier text-pattern
  audit, but the repository is public. Never commit credentials, and rotate any
  value that may have been pasted into logs or chat.
- Production Web Push key changes were observed after deploys in 2.1.1. Confirm
  whether the SQLite store is being recreated before trusting push persistence.
- Do not request private keys or passwords through ordinary chat messages.
  Configure them directly in Apple Developer, Firebase, Render, Codemagic or
  Play Console.

## 12. Unresolved legal and content-ownership issues

These items are **not resolved** by this readiness work and must be reviewed by
the owner and qualified counsel before public distribution:

1. **MAC shield and “MACtion” name:** no permission or licence record found for
   the app icon, splash, wordmark or app name. The icon uses the MAC shield.
   Counsel must decide whether a licence, renaming or artwork replacement is
   needed.
2. **School and opponent logos:** the owner reports participating schools
   supplied branding assets with knowledge and authorization; retain private
   evidence and confirm scope per school (app display, Live Activity/widget,
   derived copies, commercial use and transfer). Opponent, affiliate, remote
   ESPN/Sidearm and conference logo rights remain separately reviewed.
3. **News content:** the native reader follows per-source policies in
   `shared/newsSources.ts`. The owner reports schools supplied institutional
   feeds with authorization; retain private evidence and confirm scope per
   school for complete text, images, caching and transfer. Independent media
   providers (conference, By The Belt, national outlets, Google News, fan blogs)
   are not authorized by school permissions and need separate records.
4. **Podcasts, radio streams and LeanStream proxy:** no written rebroadcast or
   proxy permission record found; review provider terms and disable any proxy
   that is not permitted.
5. **Fight songs and alma mater lyrics:** no reprint permission record found.
6. **Hall of Fame, championship history, rivalries and historical photos:**
   facts are public, but adapted bios, compilations and images have incomplete
   source or permission records.
7. **Data feeds and terms:** ESPN, NCAA, MAC, school Sidearm, Google News RSS,
   fan blogs and image CDN terms/robots/API policies need owner/counsel review.
8. **Repository licence:** `package.json` declares `MIT`, there is no `LICENSE`
   file, and the Terms grant a narrow personal licence. Choose a consistent
   licence and add contributor/ownership evidence before transfer.
9. **Operator identity and policy review:** Privacy Policy §1 says the app is
   operated by its developer with no separate company and no postal address.
   The revised Terms and Privacy Policy are prepared for final owner/attorney
   review; confirm legal entity, jurisdiction, privacy contact process,
   international-transfer wording, governing law and policy/terms with counsel.
10. **Support mailbox:** confirm `Mobilemaction@gmail.com` is monitored and
    ready for store, privacy and content-rights requests. Do not claim a fixed
    response time. Support channels are not official correspondence channels
    for the MAC, NCAA or their member institutions.
11. **DMCA/notice process:** Terms §9 and the Copyright & Content Rights
    category use the six-item rights-holder inquiry procedure (material,
    location/link/screenshot, rights holder, basis, action requested, contact
    information) and state that an inquiry is not an admission. The policy does
    not claim statutory notice-and-takedown compliance; confirm this with
    counsel.
12. **Store forms:** owner must submit Apple App Privacy, Google Play Data
    Safety, content rating and declarations only after checking the final
    signed build and counsel guidance.
