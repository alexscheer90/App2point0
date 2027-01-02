# Proposed store privacy disclosures

Status: Mobile #MACtion 2.2.0, January 2, 2027. Proposed answers for owner and
attorney review only. Do not submit automatically. The legal text was revised
on January 2, 2027; production `/privacy` and `/support` must be redeployed and
rechecked before store submission.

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

Stories open in the native reader, which shows content permitted by each
source's policy (complete text only where authorized, otherwise an excerpt or
summary) with an explicit original-source link. The original publisher page
opens only when the reader taps that original-source link, in the shared
system browser view (`SFSafariViewController` on iOS, Chrome Custom Tabs on
Android). The app does not automatically load or read the publisher page, but
the reader connects directly to the publisher on that explicit action. The
publisher may receive IP address, device/browser details, cookies or local
storage, and may show ads or require a subscription. This is disclosed in
Privacy Policy §12 and `docs/third-party-privacy-inventory.md`; the app passes
no credentials or saved preferences to the page.

Privacy manifest / required-reason APIs: review any use of file timestamp,
disk space, system boot time, active keyboard or user defaults APIs before
submission. The app uses `localStorage` and standard Capacitor plugins.

## Google Play Data Safety

| Question | Proposed answer | Evidence |
|---|---|---|
| Data collected | Yes, optional and feature-required data as listed | Push tokens, Live Activity tokens, notification preferences, optional beta diagnostics, optional security reports |
| Data shared | No sale; shared with service providers to run the app. Direct publisher connections occur only when the reader explicitly opens the original-source link in the system browser view; the app passes no app data to the publisher. | Render, APNs, FCM, browser push; Privacy Policy §12 and `docs/third-party-privacy-inventory.md` |
| Data collection optional vs required | Optional: beta diagnostics, security reports, notifications, Live Activities. Required for those features only. | Consent switches and settings |
| Encryption in transit | Yes, HTTPS when service is reached over HTTPS | `apiBase.ts`, server routes |
| Deletion | Users can request deletion of eligible server-held data for the installation | `/api/privacy/delete` |
| Permissions | Notifications, network; no location, contacts, camera, microphone | `AndroidManifest.xml` |
| SDK disclosures | Capacitor, Capacitor Browser (system browser view), web-push, Firebase, Apple push; no ads or analytics SDK | `package.json`; `docs/in-app-publisher-browser.md` |
| Target audience | General audience; not directed to children under 13 | Privacy Policy §15 |
| Privacy Policy URL | Public `/privacy` page | `publicPages.ts` |
| Support URL | Public `/support` page | `publicPages.ts` |
