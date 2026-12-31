# Notifications audit (2.0.2)

Historical audit of the 2.0.2 game-start alert implementation. The 2.1.0
personalized notification engine, preference model, Live Activities and
physical-device gaps are documented in
`docs/v2.1.0-verification-report.md`; setup is in
`docs/push-notifications-live-activities-setup.md`. The limits listed at the
end of this file (only one toggle, no final-score or schedule-change alerts)
were addressed in 2.1.0.

Date: December 30, 2026. Scope: game-start alerts on web (Web Push) and the
iPhone/Android apps (APNs/FCM through `@capacitor/push-notifications`).

## Implementation reviewed

- Client: `client/src/lib/pushAlerts.ts`, `client/src/pages/SettingsPage.tsx`,
  `client/src/lib/appDeepLink.ts`, `public/sw.js`.
- Server: `server/routes/push.ts`, `server/services/pushService.ts`,
  `server/services/pushStore.ts`, `server/lib/pushEndpoint.ts`.
- Privacy disclosure: `shared/legal.ts`.

## What works in code and automated checks

- **Opt-in:** alerts are off by default. Settings shows one toggle for
  game-start alerts and explains that alerts cover followed schools in
  football, men's and women's basketball, baseball and softball.
- **Permission handling:** Settings reads the real browser or device state and
  distinguishes unsupported, blocked, off and enabled states. Enabling asks the
  browser/device for permission; denial shows a clear message instead of
  failing silently.
- **Audience:** the server stores only a push endpoint/token and the reader's
  followed school IDs (including a favorite school picked before the lists
  merged). Changing followed schools updates the server subscription while
  alerts are enabled (`alertSchoolKey` effect). Turning alerts off removes the
  device subscription.
- **Test alert:** Settings can send a test alert through the same path and
  reports whether the server accepted it.
- **Duplicate prevention:** the server records each game alert once
  (`alert_sent`) and each device/game delivery result, so retries do not send
  the same game-start alert twice to a device. Delivery records older than 14
  days are pruned; the privacy notice now discloses this retention.
- **Tap handling:** alert payloads open the matching Game Details screen through
  the shared app-link allowlist (`appDeepLink.ts`), including when the tap
  arrives before the router is ready.
- **Abuse limits:** web push subscription endpoints must be HTTPS push-service
  hosts on the default port with no credentials or IP literals (FCM/Google,
  Mozilla, Apple, Windows WNS). The check runs on input and again before
  sending. Stored subscription cap is 10,000.
- **Server push configuration:** `/api/push/config` reports which platforms are
  configured. Web Push generates a VAPID key pair when none is supplied. APNs
  and FCM require the server environment variables listed in `.env.example`.

## Owner checks before production alerts

- Delivery on a physical iPhone (APNs production key, permission prompts,
  background delivery, lock-screen behaviour) and physical Android device (FCM
  service account, notification channels, power-saving modes).
- Production Apple/Google credentials and Render environment values for APNs
  and FCM.
- Real Web Push delivery to Chrome, Firefox and Safari with live VAPID keys.
- Lock-screen and tap cold-start deep links on hardware.
- Scope limit: only the single game-start alert toggle and followed-school list
  exist today; there is no separate schedule-change or final-score
  notification.

## Status

Code paths and automated checks pass. Push notification delivery needs the
owner device checks above (signed iOS and Android builds, APNs/FCM credentials
and physical-device tests) before it can be called production-ready.

## 2.1.1 notification regression review (December 31, 2026)

The 2.1.0 engine and preference model remain intact. This review re-ran the
automated notification, notification-migration, service, security, Live
Activity and API smoke checks on the 2.1.1 tree. No notification behavior was
removed; the only ringing-pipeline changes are APNs key validation/JWT retry
and the separate Live Activity activity-secret path.

| Requirement | Result | Evidence |
| --- | --- | --- |
| 11 categories exist individually | PASS (automated) | `NOTIFICATION_CATEGORY_IDS` has all 11 categories; defaults, opt-in state and toggles are checked in `verify-notifications.ts`. |
| School, sport, favorite/followed, conference-wide and specific-game filtering | PASS (automated) | Matching rules and combinations are tested in `verify-notifications.ts`; specific-game follows override school/sport filters only while their category is on. |
| Low, balanced, high frequency presets | PASS (automated) | Hourly caps and minimum gaps are applied in shared rules and engine tests. |
| Quiet hours and time zone | PASS (automated) | Quiet-hours window, overnight wrap and time zone are tested in shared rules and engine. |
| Master switch and per-category switches | PASS (automated) | Disabled master switch suppresses all sends; one disabled category does not block others. |
| Duplicate suppression and stale-news/score suppression | PASS (automated) | Stable event keys, claim-before-send in-flight set, baseline reads and freshness gates are tested; old stories/media are not replayed after deploy. |
| Follow Live does not turn on other categories | PASS (automated) | Web Follow Live edits only the specific-game event list; phone Live Activity records live in their own store and never touch notification preferences. |
| Notification quality: school/team, score/status, sport, period/clock, deep link | PASS (automated) | Titles/body builders and deep-link allowlist are checked; sample copy includes both teams, score, sport label, period/clock and `/games/:id` link. |
| Short readable school labels for Apple Watch | PASS (content review) | Alert titles use the provider's team/school short names (for example "Toledo", "Ball State") rather than full legal names; Apple Watch receives the mirrored alert. No Watch-only payload is invented. |
| Token registration, rotation, unsubscribe, re-enable | PASS (automated); 2.1.1 physical NOT VERIFIED | Store tests and subscription routes cover registration/removal/re-enable; activity tokens are stored separately from alert tokens. |
| Multiple devices following the same game | PASS (automated) | Game-start delivery records are per device and only failed devices retry; Live Activity fan-out test covers 25-1000 rows on one game. |
| Repeated provider updates, out-of-order and corrected scores | PASS (automated) | Score-key dedupe, stale/final protection and state refresh rules are tested; a later verified correction replaces an earlier state. |
| Provider outages and delivery failures/retries | PASS (automated) | Bounded timeouts, stale snapshots, structured 503/502 responses and retry behavior are tested in stress and service suites. |
| Cold-start deep links | PASS (code/tests); physical NOT VERIFIED | Shared allowlist and pending-link handling exist in client, service worker and native shells; cold-start taps need the physical checklist. |
| Preference migration from 2.0.x/2.1.0 | PASS (automated) | `verify-notification-migration.ts` and `verify-notifications.ts` cover legacy alerts, fresh installs and preservation of 2.1.0 preferences. |
| Device evidence | Owner-reported 2.1.0 PASS; 2.1.1 NOT VERIFIED | Owner confirmed standard iPhone alerts, game-start alerts, live score updates and Apple Watch mirroring on 2.1.0. 2.1.1 physical validation is still required after the signed TestFlight build. |

Notification privacy and retention are unchanged: preferences are local to the
device and sent with a subscription while alerts are on; delivery records are
kept 14 days; no accounts, emails or advertising SDKs are used.
