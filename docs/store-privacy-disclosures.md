# Proposed store privacy disclosures

Status: Mobile #MACtion 2.2.0, December 31, 2026. Proposed answers for owner
review only. Do not submit automatically.

## Apple App Store Connect App Privacy

| Data type | Collected? | Linked to user? | Used for tracking? | Purpose | Evidence |
|---|---|---|---|---|---|
| Contact Info | No | No | No | N/A | No account, no email collected by app |
| Health & Fitness | No | No | No | N/A | Not requested |
| Financial Info | No | No | No | N/A | Not requested |
| Location | No | No | No | N/A | Precise location not requested |
| Sensitive Info | No | No | No | N/A | Not requested |
| Contacts | No | No | No | N/A | Not requested |
| User Content (feedback) | Optional | No | No | App functionality | Beta feedback form and email drafts |
| Browsing History | No | No | No | N/A | Not collected |
| Search History | No | No | No | N/A | Not collected |
| Identifiers (device ID) | No | No | No | N/A | No advertising ID or hardware ID; installation secret stays on device |
| Identifiers (user ID) | No | No | No | N/A | No accounts |
| Purchase History | No | No | No | N/A | No purchases |
| Usage Data (product interaction) | Optional | No | No | Analytics, app functionality | Optional beta diagnostics only, off by default |
| Diagnostics (crash data) | Optional | No | No | App functionality | Optional beta crash reports, off by default |
| Diagnostics (performance data) | Optional | No | No | App functionality | Optional beta usage counts, off by default |
| Other Data (push tokens, Live Activity tokens) | Yes, if alerts or live tracking are used | No | No | App functionality | Push and Live Activity registration |
| Other Data (security reports) | Optional | No | No | App functionality, fraud prevention | Optional security reports, off by default |

Tracking: No. The app does not track users across apps or websites.

Privacy manifest / required-reason APIs: review any use of file timestamp,
disk space, system boot time, active keyboard or user defaults APIs before
submission. The app uses `localStorage` and standard Capacitor plugins.

## Google Play Data Safety

| Question | Proposed answer | Evidence |
|---|---|---|
| Data collected | Yes, optional and feature-required data as listed | Push tokens, Live Activity tokens, notification preferences, optional beta diagnostics, optional security reports |
| Data shared | No sale; shared with service providers to run the app | Render, APNs, FCM, browser push |
| Data collection optional vs required | Optional: beta diagnostics, security reports, notifications, Live Activities. Required for those features only. | Consent switches and settings |
| Encryption in transit | Yes, HTTPS when service is reached over HTTPS | `apiBase.ts`, server routes |
| Deletion | Users can request deletion of eligible server-held data for the installation | `/api/privacy/delete` |
| Permissions | Notifications, network; no location, contacts, camera, microphone | `AndroidManifest.xml` |
| SDK disclosures | Capacitor, web-push, Firebase, Apple push; no ads or analytics SDK | `package.json` |
| Target audience | General audience; not directed to children under 13 | Privacy Policy §15 |
| Privacy Policy URL | Public `/privacy` page | `publicPages.ts` |
| Support URL | Public `/support` page | `publicPages.ts` |
