# Store compliance notes

Status (2.2.0): the default article reader is publisher-preview only (at most
two blocks and 480 characters) with a link to the complete story on the
publisher's site. Full text is used only when the owner sets
`NEWS_READER_MODE=full` after written rights are established. The privacy policy, terms, support page, app icons and draft listing
text are in the repository. The production backend is live at
`https://mobile-maction-api.onrender.com`, so the public policy and support
pages are available at `/privacy` and `/support` (both returned HTTP 200 on
December 30, 2026). Store screenshots, App Privacy answers, Data Safety
submission, store records and final legal/branding clearance remain owner
actions. This file is a checklist and source of facts for the owner, not legal
advice.

## 1. Privacy Policy and Terms of Use

- Source of truth: `shared/legal.ts`. It feeds:
  - in-app **Settings → Privacy & Support** (`/legal`);
  - public `GET /privacy` (Privacy Policy and Terms of Use);
  - public `GET /support`.
- The page is server-rendered HTML, so it works without the app bundle. Set
  `SUPPORT_EMAIL` on the server for a different contact address.
- Last updated text: `December 2026`.
- The policy covers local storage, opt-in beta diagnostics, crash reports,
  beta feedback, email feedback, push alert data, security flags, third-party
  sources/YouTube embeds, children, security, retention and contact.
- **Public URLs:** `https://mobile-maction-api.onrender.com/privacy` and
  `https://mobile-maction-api.onrender.com/support` (HTTP 200 on
  December 30, 2026).

## 2. Apple App Privacy disclosure (draft answers)

Answer on the App Store Connect App Privacy form based on the actual release
build. The table below lists the app's current behavior so the form can be
filled accurately.

| Apple data category | Collected? | When | Purpose | Linked to the user? | Used for tracking? | Retention |
| --- | --- | --- | --- | --- | --- | --- |
| Usage Data → Product Interaction | Yes, optional | Only when **Share optional beta diagnostics** is on | Analytics / App functionality | No — random beta ID, stored as a one-way hash; no account | No | Up to 120 days |
| Diagnostics → Crash Data | Yes, optional | Only when beta diagnostics is on and a script/WebView error occurs | App functionality | No — no ID attached; sensitive text redacted before storage | No | Up to 90 days |
| User Content → Other User Content | Yes, optional | Only when the reader submits the in-app beta feedback form | App functionality / customer support | No — no ID or email stored with the form | No | Up to 90 days |
| Identifiers → Device ID | Yes, conditional | Random app device ID only when a jailbreak/root/debugger check fails; push token only when game alerts are turned on | Security / App functionality | No — random app ID or push address, no account or advertising ID | No | Security flags up to 30 days; push data until alerts are off or the token is invalid |
| Email address | Not collected by the app | Only when the reader chooses **Send feedback** and sends from their own email app | Support | n/a — arrives by email, not from an app account | No | Handled in the support mailbox |

Notes for the form:

- Diagnostics and usage collection is **optional and off by default**; if App
  Store Connect asks whether the data is collected, declare it if the build can
  collect it after opt-in. Do not mark it as required.
- The app has no account, no advertising identifier, no third-party analytics
  or crash SDK, and does not track across apps or websites.
- Native process crashes outside the WebView are not sent by the current app.
  TestFlight and App Store Connect may provide Apple's own crash reports.
- Re-check the form if any native crash SDK, analytics SDK, email capture field
  or account feature is added.

## 3. Google Play Data Safety (draft answers)

| Play data type | Collected | Shared | Optional? | Purpose | Notes |
| --- | --- | --- | --- | --- | --- |
| App activity → App interactions | Yes, if diagnostics opted in | No | Yes, off by default | Analytics | Broad screen categories and app opens; hashed random beta ID; 120 days |
| App info and performance → Crash logs | Yes, if diagnostics opted in and a script error occurs | No | Yes | App functionality | Error message/stack with emails, tokens, query strings, UUIDs and IP addresses redacted; no device ID; 90 days |
| App info and performance → Diagnostics | No separate performance data beyond crash logs and API request timings held by the server | No | n/a | n/a | API timings are server-side and have no user identifier |
| Personal info → Email | No | No | n/a | n/a | Only received if the reader emails support outside the app |
| User content → Other in-app messages | Yes, if submitted | No | Yes, user action | App functionality / support | Beta feedback form; no ID/email attached; 90 days |
| Device or other IDs | Yes, conditional | No | Security check cannot be turned off in native builds; game alerts are optional | Security / App functionality | Random app device ID on failed security check; push token for game alerts; not phone/ad ID |

Other Data Safety answers:

- **Data is encrypted in transit:** yes (HTTPS/WSS).
- **Users can request that data be deleted:** yes — turn off diagnostics in
  Settings to delete the local beta ID; existing server rows expire under the
  retention periods; contact the support email to request deletion of feedback
  or other rows. Provide the support email as the deletion request method.
- **Data is not shared with third parties:** the app sends data only to the
  app's own server. Hosting and delivery providers process it on the app's
  behalf. Highlight videos play through YouTube's embedded player (inline on
  the web and in the native in-app player on phones), which is controlled by
  Google and covered in the policy.
- **Independent security review:** no.
- **Families policy:** the app is general athletic news, not directed to
  children under 13. Complete the content rating questionnaire truthfully.
- **Ads:** the app contains no ads.
- **Account creation:** no account creation.

## 4. Third-party data, media and branding rights

Current sources and uses (also listed in the privacy policy section 5):

- Mid-American Conference and member-school public websites, schedules, news
  RSS feeds and standings;
- ESPN public score/stat endpoints and NCAA public scoreboard/box score
  endpoints (the primary NCAA box score mirror is `ncaa-api.henrygd.me`, MIT
  licensed; the fallback is NCAA's own public GraphQL endpoint);
- school and conference names, logos and marks, used to identify teams;
- YouTube channel RSS feeds and the YouTube embedded player for highlights;
- public RSS feeds for the two fan blogs, with source links, short previews and
  a removal contact;
- public podcast RSS feeds for in-app episode playback, podcast directory links
  and school radio/audio stream links.

Status and items to confirm before wide release:

- The app is independent and states it is not affiliated with, endorsed by or
  sponsored by the MAC or its schools. The disclaimer is in the privacy policy
  and terms.
- **Trademark and logo clearance:** owner or counsel must confirm permission
  or a nominative fair-use position for conference and school marks. Do not
  suggest sponsorship.
- **Feed and media terms:** owner or counsel must review the terms of use and
  robots/API policies for NCAA, ESPN, Sidearm/school sites, YouTube and
  podcast/radio streams. Keep linking to the source; do not host full articles
  or highlight video files.
- **Radio streams** are linked/proxied from school or third-party providers.
  Confirm that public playback in the app is permitted before promotion.
- **Fan blogs:** keep the source link, preview limit and removal process in
  `docs/fan-blogs.md`; add a contact path for takedown requests.
- No scores, statistics, links, articles or images were invented. Data comes
  from source feeds and generated files checked by `npm run verify:data`.
- Removal requests: support email (`Mobilemaction@gmail.com` by default).

## 5. Icons, screenshots and store listing text

### Icons and splash screens present in the repository

The previous native assets were still the default Capacitor placeholder
(blue X on white). They were replaced on December 24, 2026 with the existing
MAC shield (`public/mac-logo.png`) on the existing MAC navy (`#0B213E`). No new
branding was designed.

- iOS: `ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`
  (1024×1024 opaque RGB PNG, no alpha; checked) and `Contents.json`.
- iOS splash: `ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732*.png`
  (2732×2732 RGB, navy background with the centered MAC shield; checked).
- Android: adaptive icon (`mipmap-anydpi-v26/ic_launcher.xml` and
  `ic_launcher_round.xml`) with navy background (`#0B213E`) and transparent
  `ic_launcher_foreground` in each density (shield kept inside the adaptive
  safe zone), plus legacy/round `ic_launcher` mipmaps (xxxhdpi 192×192,
  foreground 432×432; checked).
- Android splash: all `android/app/src/main/res/drawable*/splash.png` files
  (portrait and landscape densities) use the navy background with the centered
  MAC shield; checked.
- Play Console listing icon: `store-assets/play-icon-512.png` (512×512 RGB
  PNG, checked).
- Brand artwork: `public/maction-logo.svg`, `public/mac-logo*.png`.

Owner device check: verify icon safe zones, splash appearance and colors on
real iOS and Android devices (including Android themed icons if the launcher
applies one).

### Screenshots

No store screenshots exist in the repository. Capture real screens from a
functional build (with the production API) at the sizes currently required by
App Store Connect and Google Play; use the real app UI and real MAC data. Do not
mock scores, invent screens or expose hidden screens. A suggested set: Today,
Scores, Standings, a School page, #MSCnarios, News and Settings.

### Draft listing copy

**App name:** Mobile MACtion

**iOS subtitle (≤30 characters):** MAC scores, news & radio

**Android short description (≤80 characters):** MAC scores, schedules, standings, news, radio and fan blogs.

**Full description (draft):**

> Mobile MACtion is an independent fan app for Mid-American Conference sports.
> Follow your favorite MAC schools and sports, then see Today, live and recent
> scores, schedules, standings, school pages, conference championship
> scenarios and news in one place. Listen to school radio streams, read fan
> blogs and podcasts, and turn on game-start alerts for the schools you follow.
>
> Features:
> - Today page with your favorite school, live games, news and highlights
> - Scores, upcoming games, results and a calendar of MAC events
> - Football, basketball and other MAC standings and #MSCnarios projections
> - School pages with schedules, rosters, stats and news
> - Fan blogs, podcasts, school songs and radio links
> - Optional game-start alerts and opt-in optional beta diagnostics
>
> Scores, schedules, logos and stories come from public conference, school,
> NCAA and ESPN sources. Mobile #MACtion is an independent sports information
> app. It is not affiliated with, sponsored by, endorsed by or operated by the
> Mid-American Conference, the NCAA, any member institution or any third-party
> media organization. All third-party names, logos, trademarks and branding
> belong to their respective owners and are used for identification and
> information. Always check the official source for the latest score, time or
> event detail.

**Store description disclaimer (use in both App Store and Google Play drafts):**

> Mobile #MACtion is an independent sports information app. It is not affiliated
> with, sponsored by, endorsed by or operated by the Mid-American Conference,
> the NCAA, any member institution or any third-party media organization. All
> third-party names, logos, trademarks and branding belong to their respective
> owners and are used for identification and information.

**Keywords (iOS draft):** MACtion, MAC football, MAC basketball, Mid-American Conference, college scores, MAC standings, Toledo, Ohio, Miami OH, Akron, Kent State, Buffalo

**Support URL:** `https://<production-host>/support`

**Privacy policy URL:** `https://<production-host>/privacy`

**Marketing URL (optional):** `https://<production-host>/`

## 6. Support and feedback contact

- Default support address: `Mobilemaction@gmail.com` (`DEFAULT_SUPPORT_EMAIL`
  in `shared/legal.ts`).
- Server override: `SUPPORT_EMAIL`. App override at build time:
  `VITE_SUPPORT_EMAIL`.
- In-app: Settings → About → Send feedback opens an email draft; Settings →
  Beta Program → Send beta feedback posts a message to the server (no reply
  address).
- **Owner confirmation needed:** confirm the support mailbox is monitored and
  advertised on both store listings, and that someone reviews beta feedback and
  crash reports regularly.

## 7. Before submission checklist

- [x] Backend deployed on Render; `/privacy` and `/support` returned HTTP 200
      over HTTPS on December 30, 2026.
- [ ] iOS: existing App Store Connect app `Mobile #MACtion` (bundle ID
      `CSC-POD.MAC-APP-Like-ESPN`, Apple ID `6463467308`, SKU `111946`),
      version `2.0.2`, build number from Codemagic/TestFlight confirmed in the
      signed build.
- [ ] Android: application ID `com.mobilemaction.app`, version `2.0.2`, build
      `2` confirmed in the signed build; increase `versionCode` for each upload.
- [ ] Apple App Privacy answers match the shipped build.
- [ ] Google Play Data Safety form matches the shipped build.
- [ ] Content rating, ads declaration, account declaration and news/app
      category forms completed.
- [ ] Age rating and children's policy confirmed.
- [ ] App icons exported and checked at store sizes.
- [ ] Real screenshots captured from a functional build.
- [ ] Store description, keywords and support contact entered.
- [ ] Third-party logo/feed/audio rights reviewed by the owner or counsel.
- [ ] TestFlight and Play internal/closed testing tracks configured.
