# Legal review checklist

Status: Mobile #MACtion 2.2.0, December 31, 2026. Working draft pending
independent attorney review.

## 1. Documents reviewed

| Document | Source | Consistency check | Status |
|---|---|---|---|
| Privacy Policy | `shared/legal.ts` -> in-app `/legal` and public `/privacy` | Matches implemented storage, consent, retention, deletion and third parties | PASS for text sync; legal review NOT VERIFIED |
| Terms of Use | `shared/legal.ts` -> in-app and public `/privacy#terms` | Added full IP and trademark disclaimer; preview-only reader; rights-holder process | PASS for text sync; legal review NOT VERIFIED |
| IP and trademark disclaimer | `IP_DISCLAIMER_PARAGRAPHS`, `SHORT_IP_DISCLAIMER` | Used in Terms, Privacy, About card, public footer and store drafts | PASS |
| Support page | `shared/legal.ts`, `/support`, in-app `/legal` | Categories match features and support process | PASS |
| Content ownership | `docs/content-ownership.md`, `docs/content-rights-register.md`, `docs/commercial-ownership.md` | Ownership split and licence conflict documented | PARTIALLY RESOLVED |
| Apple App Store disclosures | `docs/store-privacy-disclosures.md`, `docs/store-compliance.md` | Draft answers updated for 2.2.0 retention and opt-in reporting; store submission not done | NOT VERIFIED |
| Google Play disclosures | `docs/store-privacy-disclosures.md`, `docs/store-compliance.md` | Draft answers updated; Data Safety submission not done | NOT VERIFIED |

## 2. Implementation accuracy checks

- [x] No account and no sign-in.
- [x] Optional beta diagnostics are off by default.
- [x] Optional security reports are off by default and kept 30 days.
- [x] Installation-scoped deletion exists.
- [x] News reader is preview-only by default.
- [x] Android cloud backup is disabled.
- [x] Server logs omit request/response bodies and use normalized paths.
- [x] Public `/privacy` and `/support` pages read the same shared text.
- [ ] Confirm production `/privacy` and `/support` match the new version.
- [ ] Confirm the support mailbox is monitored.
- [ ] Confirm store questionnaire answers match the shipped build.

## 3. Questions for an intellectual property attorney

1. Does the MAC shield as the app icon create a trademark or affiliation risk?
2. Does "Mobile #MACtion" infringe or dilute the MACtion name, and what
   licence or rename options exist?
3. Can school and opponent logos be bundled and shown in a Live Activity under
   nominative use, or is written permission needed?
4. Is server-side collection and caching of public ESPN, NCAA, MAC and school
   data permitted for a commercial app?
5. Are radio stream playback and proxy permitted, and what alternative is safe?
6. Can fight song and alma mater lyrics be displayed without a reprint licence?
7. What licence, contribution assignment and notice files are needed before a
   transfer?
8. What must the app do to support a rights-holder complaint process without
   overstating statutory compliance?
9. Are the Terms of Use, warranty, liability and platform clauses enforceable
   and appropriate for the intended markets?
10. Are the Apple and Google privacy disclosures accurate for the planned
    release build?

## 4. Consistency findings and fixes

- Removed the outdated "full article" description from the store draft and
  documented the preview-only default.
- Removed TFRRS and Swimcloud from the Privacy Policy source list because no
  current code reads them.
- Added the approved IP disclaimer to the Terms, Privacy Policy, About card,
  public footer and store listing drafts.
- Added a rights-holder contact and review process to the Terms and support
  category.
- Remaining: legal counsel sign-off, store submission and final trademark
  clearance.
