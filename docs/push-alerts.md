# Game-start alerts

A reader can turn on **Game-start alerts** in Settings. When a school they
follow starts a game in football, men's basketball, women's basketball,
baseball or softball, the phone gets one alert. The server sends the alert only
after a live score feed confirms that the game is in progress. Tapping the
alert opens the game page with `?listen=1`, so the radio stream starts as soon
as the page and its audio source are ready.

Only real data is used. The MAC calendar gives the scheduled start time, but it
is not enough by itself: a delayed or postponed game does not send a start
alert until a live score feed shows it is underway. The message says "Tap to
listen" only when the server finds a playable radio stream for that game;
otherwise it says "Tap for the live score".

While alerts are on, Settings also shows a **Send test alert** button. The
server picks a real game near now with a playable radio stream (a followed
school's game comes first) and sends one "Test alert" push to that device. The
alert opens the same `/games/:id?listen=1` page, so a reader can check on a
phone that the alert arrives and the radio starts. A test alert does not mark
a game as alerted, so the real game-start alert still goes out later. Sends
are limited to one every 10 seconds per device.

## How it works

- `server/services/gameStartAlerts.ts` checks the cached MAC calendar once a
  minute. A game is a candidate from its scheduled start time until six hours
  after it, so a game delayed by weather or a late timer tick can still send
  the alert. Before sending, the server reads the score board for that sport
  and sends the alert only when the game's provider status is `live` and
  fresh. A delayed or postponed game stays open and is checked again on the
  next tick. A game that the provider already marks `final` or `cancelled` is
  closed without a start alert. The server records delivery for each device.
  A game is complete only when every target device has the alert or its token
  is gone. A failed or skipped device is retried on the next check by itself;
  devices that already received the alert are not sent it again.
- `server/services/pushStore.ts` keeps subscriptions, web push keys, the
  completion list and per-device delivery records in SQLite at
  `data/mobile-maction.sqlite` (set `DATA_DB_PATH` to move it; requires Node 24
  or newer). Feed health and recent server errors share this database. On first
  start, an older `data/push-store.json` (or `PUSH_STORE_PATH`) is imported once.
  A record holds the push address or device token plus the followed school ids.
  There are no names, emails or accounts. This is a single-server store: a
  multi-server deployment needs a shared database so every server sees the same
  subscriptions and delivery state.
- The server writes a daily backup to `data/backups` (the last seven copies are
  kept) and shortly after startup. Run `npm run backup:data` to write one on
  demand. To restore, stop the server and replace
  `data/mobile-maction.sqlite` with a backup copy.
- `server/services/pushService.ts` sends the alert:
  - Website readers: Web Push with VAPID keys.
  - Android app: Firebase Cloud Messaging (HTTP v1).
  - iPhone app: APNs with a token key.
- The service worker `public/sw.js` shows website alerts and opens the game
  when one is tapped. In the phone apps, `@capacitor/push-notifications`
  receives the alert and the app moves to the game screen.
- `client/src/pages/GameDetails.tsx` starts the radio when `listen=1` is in the
  address. If a browser blocks sound without a tap, the page shows a Listen
  banner at the top and the normal Game Links button.

Subscriptions that the push service reports as gone (404, 410 or an
unregistered token) are removed.

## Server environment

Web push works with no setup. On the first start the server makes a VAPID key
pair and saves it in the push store. For more than one server instance, set the
same keys on every instance:

```
VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:Mobilemaction@gmail.com
```

Generate a pair with:

```bash
node -e "const w=require('web-push');const k=w.generateVAPIDKeys();console.log(k.publicKey,k.privateKey)"
```

### Android (Firebase Cloud Messaging)

1. Make a Firebase project and add an Android app with package name
   `com.mobilemaction.app`.
2. Download `google-services.json` and put it in `android/app/`.
   `android/app/build.gradle` already applies the Google services plugin when
   that file is present.
3. In the Firebase project settings, make a service account key (Firebase
   Admin SDK) and give the server one of these:

```
FCM_SERVICE_ACCOUNT_FILE=/path/to/service-account.json
# or
FCM_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
```

### iPhone (APNs)

1. The iOS project includes the **Push Notifications** entitlement
   (`ios/App/App/App.entitlements`, `aps-environment`) and **Background Modes**
   with **Remote notifications** in `Info.plist`. In the Apple Developer portal,
   enable **Push Notifications** for the App ID `CSC-POD.MAC-APP-Like-ESPN` and
   use an App Store provisioning profile for that App ID that includes the
   `aps-environment` entitlement.
2. Make an APNs key (`.p8`) for the Apple Developer team and note its Key ID
   and Team ID.
3. Give the server:

```
APNS_KEY_FILE=/path/to/AuthKey_XXXXXXXXXX.p8
APNS_KEY_ID=XXXXXXXXXX
APNS_TEAM_ID=YYYYYYYYYY
APNS_BUNDLE_ID=CSC-POD.MAC-APP-Like-ESPN
APNS_PRODUCTION=true
```

`APNS_BUNDLE_ID` is the APNs topic and must match the iOS bundle identifier
`CSC-POD.MAC-APP-Like-ESPN`. Do not use the Android package name
`com.mobilemaction.app` here. Use `APNS_PRODUCTION=false` for builds installed
from Xcode; use `true` for TestFlight and the App Store.

The AppDelegate already forwards the APNs registration callbacks to Capacitor.

## Notes for release builds

- Build the phone app with `VITE_API_BASE_URL` set to the public server, then
  run `npm run cap:sync`.
- Android 13 and later asks for notification permission the first time the
  reader turns alerts on. The app declares `POST_NOTIFICATIONS` in
  `AndroidManifest.xml`.
- Website alerts on iPhone need the site added to the Home Screen (iOS 16.4+).
  Settings says so if the browser cannot show alerts.
- The phone shells allow audio without a tap (Capacitor turns off the WebView
  gesture requirement), so the stream can start as soon as the alert opens the
  game. Website browsers may still block sound until a tap; the Listen banner
  covers that case.
- Alerts need a server that stays up and can reach the push services. If the
  server is asleep at kickoff, the six-hour window gives it a chance to send
  the alert after it wakes, and a delayed game still gets its alert when the
  live feed confirms play has started.
