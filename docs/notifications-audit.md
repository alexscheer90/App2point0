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
