# Android readiness and Google Play release workstream (2.1.1)

Date: December 31, 2026. Application ID: `com.mobilemaction.app`.
Version: `2.1.1`, `versionCode 4`. This is a separate workstream from the
immediate iOS TestFlight fix. Do not submit the Android app to production
without separate owner authorization. Never commit a keystore, passwords,
`google-services.json` or a Firebase service-account key.

## 1. Android notification and live tracking status

| Capability | Status | Evidence / remaining work |
| --- | --- | --- |
| Firebase Cloud Messaging integration | PASS (code/build), NOT VERIFIED (production) | `firebase-messaging:25.0.1` in `android/app/build.gradle`, `LiveScoreMessagingService` extends `MessagingService`, manifest receiver and `POST_PROMOTED_NOTIFICATIONS` present. Build conditionally applies Google Services when `google-services.json` exists. Production `/api/push/config` currently reports `android: false` because no FCM service account is set in Render. |
| Android 13+ notification permission | PASS (code) | `POST_NOTIFICATIONS` declared; `LiveActivityPlugin` exposes `checkPermissions` / `requestPermissions`; Follow Live asks before starting. Physical prompt still needs device test. |
| Device token registration and refresh | PASS (code/tests), NOT VERIFIED (device) | Standard alerts use `@capacitor/push-notifications` and `pushAlerts.ts`; Live Activity rows store the FCM device token separately. Token rotation hooks update active Android activities. |
| Notification channels | PASS (code) | Live score notification channel `maction_live_scores` ("Live game scores") is low-importance, silent, no vibration, no badge, public Lock Screen visibility. Standard alert channels are created by the notification plugin / app. |
| Foreground and background delivery | NOT VERIFIED | Needs FCM credentials and a physical Android device. |
| Notification deep links | PASS (code/tests), NOT VERIFIED (device) | Shared deep-link allowlist and pending-link handling; `MainActivity` captures live links. |
| Notification preference synchronization | PASS (automated) | Shared preference model and migration tests; subscription payload syncs preferences while alerts are on. Android device sync NOT VERIFIED. |
| Ongoing live scoreboard notification | PASS (code/build), NOT VERIFIED (device) | `LiveActivityNotificationService` uses a standard `Notification.Builder` ongoing notification with `setOnlyAlertOnce(true)`, `setOngoing(!endingFinal)`, silent channel, stale text ("Score updates delayed", "Last verified data may be out of date"). |
| Android 16+ Live Updates | PASS (code), NOT VERIFIED (device) | `setRequestPromotedOngoing(true)` and `setShortCriticalText(...)` are guarded for API level; falls back to a standard ongoing notification on older versions. Requires Android 16+ device test. |
| Automatic termination at final score | PASS (automated service tests), NOT VERIFIED (device) | Server sends FCM data `event: "end"`; Android service handles `"end"` and sets ongoing false; local final state also ends it. |
| Correct stale-data behavior | PASS (code/tests) | Server carries `stale`/`staleAfterMs`; service shows delayed/disclaimer text. |
| Team logos in ongoing notification | FAIL / known limitation | Standard ongoing notification shows school names, scores and game text, not team logo images. A custom notification layout is intentionally avoided because it is unreliable across Android versions. Enhancement for a later Android workstream. |
| Physical Android testing | NOT VERIFIED | No Android device or FCM credentials in this environment. |

## 2. Play Console setup checklist

1. **Developer account and app record:** create/confirm the Google Play Console
   app with package name `com.mobilemaction.app`, default language, app name,
   category (Sports), contact email and free/paid status. Keep the existing
   application ID and signing lineage.
2. **Upload keystore:** generate an Android upload keystore outside the
   repository, store it and its credentials in a password manager/owner vault,
   and enroll in Play App Signing. Use the same upload key for every future
   update. Losing it can block updates unless Play App Signing reset is used.
3. **Signed App Bundle:** build an `.aab` with the production API URL and a
   unique `versionCode` (current `4`; increment before every upload):
   `VITE_API_BASE_URL=https://mobile-maction-api.onrender.com VITE_APP_BUILD=4 npm run cap:sync`,
   then `./gradlew bundleRelease` with the upload keystore configured outside
   Git (see `docs/release-process.md`). Keep the signed AAB outside Git.
4. **Firebase configuration:** create the Android app in Firebase with package
   `com.mobilemaction.app`; place `google-services.json` in `android/app/`
   locally/CI secret store (not Git); create a service account for FCM HTTP v1
   and set `FCM_SERVICE_ACCOUNT_JSON` or `FCM_SERVICE_ACCOUNT_FILE` in Render.
   Confirm `/api/push/config` reports `android: true` and complete a physical
   delivery test before shipping Android notifications.
5. **Internal and closed testing:** create an Internal testing release first
   with the signed AAB, add owner/test accounts, then Closed testing. New
   personal Google Play developer accounts are generally required to run a
   closed test with a minimum number of testers (commonly 12) for a minimum
   period (commonly 14 days) before applying for production access. **Confirm
   the current requirement in Play Console at submission time**, because
   Google updates these rules. Organization accounts have different rules.
6. **Store listing:** use `store-assets/` icons/screenshots and draft copy in
   `docs/store-compliance.md`; add short/full description, category, support
   email (`Mobilemaction@gmail.com`), privacy policy URL
   `https://mobile-maction-api.onrender.com/privacy`, and content rating
   questionnaire answers.
7. **Data Safety:** use the draft in `docs/store-compliance.md`: no ads, no
   third-party advertising/analytics SDK, no accounts, no sold data; device
   push tokens and preferences stored server-side for alerts; opt-in beta
   diagnostics with random install ID and 90/120-day retention; security flags
   with 180-day retention; user can request deletion via support/takedown
   process. Confirm disclosures match the final build and update privacy text
   if Android analytics consent changes.
8. **Content rating:** complete the Play content rating questionnaire (news and
   sports content, user-generated? no user accounts/chat; radio/podcast audio;
   links to external sites). Confirm the resulting rating is acceptable.
9. **Account-specific requirements:** check Play Console pre-launch reports,
   app access instructions (no login required), ads declaration (no ads),
   target audience (general sports fans), news app declaration if applicable,
   and any testing requirements shown for the account. Confirm the current
   target API level requirement (`targetSdkVersion` is currently 37) before
   submission.
10. **Post-launch:** increment `versionCode` for every upload, keep the upload
    key backed up, monitor Play vitals/crash reports, and never submit the
    production track without owner approval.

## 3. Current blockers for Android production

- FCM service account not configured in Render (`android: false`).
- No physical Android device verification of alerts, channels, deep links,
  ongoing notifications, Android 16 Live Updates or token rotation.
- No signed AAB or upload keystore generated yet (owner action).
- Ongoing notification does not show team logos.
- Play Console app record and closed-testing requirements are owner actions.
