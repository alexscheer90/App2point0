# Legal review checklist

Status: Mobile #MACtion 2.2.0, January 2, 2027. Revised legal language prepared
for owner and attorney review; attorney approval and store publication are
NOT VERIFIED.

## 1. Documents reviewed

| Document | Source | Consistency check | Status |
|---|---|---|---|
| Privacy Policy | `shared/legal.ts` -> in-app `/legal` and public `/privacy` | Matches implemented storage, consent, retention, deletion and third parties; adds independent status, institutional relationships and separate processing of athletic information | PASS for text sync; legal review NOT VERIFIED |
| Terms of Use | `shared/legal.ts` -> in-app and public `/privacy#terms` | Revised 15-section draft includes independent status, purpose, IP and branding, third-party news, athletic records, #MSCnarios, live services, privacy/institutional sources, rights-holder inquiries, warranties, liability and legal correspondence | PASS for text sync; legal review NOT VERIFIED |
| IP and trademark disclaimer | `IP_DISCLAIMER_PARAGRAPHS`, `SHORT_IP_DISCLAIMER` | Full form in Terms section 3; short form on About, public footer and store listing drafts | PASS |
| Support page | `shared/legal.ts`, `/support`, in-app `/legal` | Copyright & Content Rights category uses the six-item rights-holder inquiry procedure; contact text states support is not an official MAC/NCAA channel | PASS |
| Rights register | `docs/ip-content-rights-register.md` | Records owner-reported school assets and feeds with authorization; private evidence and scope fields; independent media not inferred from school permissions | PASS for record; evidence review NOT VERIFIED |
| Content ownership | `docs/content-ownership.md`, `docs/content-rights-register.md`, `docs/commercial-ownership.md`, `docs/intellectual-property-audit.md` | Ownership split and licence conflict documented; older summaries point to the main register | PARTIALLY RESOLVED |
| Apple App Store disclosures | `docs/store-privacy-disclosures.md`, `docs/store-compliance.md` | Draft answers and listing disclaimer updated for 2.2.0 and January 2027 legal text; store submission not done | NOT VERIFIED |
| Google Play disclosures | `docs/store-privacy-disclosures.md`, `docs/store-compliance.md` | Draft answers and listing disclaimer updated; Data Safety submission not done | NOT VERIFIED |

## 2. Implementation accuracy checks

- [x] No account and no sign-in.
- [x] Optional beta diagnostics are off by default.
- [x] Optional security reports are off by default and kept 30 days.
- [x] Installation-scoped deletion exists.
- [x] Native reader, per-source policies and explicit original-source browser are described accurately.
- [x] Android cloud backup is disabled.
- [x] Server logs omit request/response bodies and use normalized paths.
- [x] Public `/privacy` and `/support` pages and in-app legal page read the same shared text.
- [x] Public legal text contains no internal documentation paths, development notes or pending attorney-review wording.
- [x] Effective date is January 2, 2027.
- [x] Source-code licence, repository visibility, ownership structure and `shared/newsSources.ts` publisher policies are unchanged.
- [ ] Confirm production `/privacy` and `/support` are redeployed with the January 2027 text.
- [ ] Verify the legal and support pages on physical iOS and Android builds; automated route and web checks do not replace device verification.
- [ ] Confirm the support mailbox is monitored.
- [ ] Confirm store questionnaire answers and listing disclaimer match the shipped build.
- [ ] Owner and attorney final approval before store publication.

## 3. Questions for an attorney

1. Is the independent-status and institutional-relationship wording adequate, including the statement that participating schools furnished branding assets and institutional news feeds with knowledge and authorization?
2. What evidence and scope should be kept privately for each school's authorization (assets, feeds, complete text, images, caching, Live Activity/widget use, commercial use, transfer and termination)? Does the current public wording overstate or adequately qualify that authorization?
3. Does the current wording sufficiently avoid implying endorsement, sponsorship, joint venture or agency for institutional materials? Review use of the MAC shield as app icon, "MACtion" in the app name and school/opponent logos.
4. Are the third-party news and rights-holder inquiry provisions appropriate without overstating statutory notice-and-takedown compliance? Should the operator name a designated agent or add a specific DMCA/copyright contact process?
5. Review full-text school articles, conference content, By The Belt, RSS feeds, Google News and fan-blog previews separately. Institutional school permissions should not be treated as permission from independent media providers.
6. Are the warranty disclaimer, limitation of liability, service availability and platform clauses enforceable and appropriate for the intended markets? The draft has no governing-law, venue, arbitration, indemnity or formal entity/address clause; decide whether any is needed.
7. Confirm the operator identity and postal address disclosure approach and whether a separate legal entity is needed before commercial distribution.
8. Review Apple App Privacy and Google Play Data Safety disclosures against the release build, including optional beta diagnostics, security reports, push/Live Activity tokens, retention and installation-scoped deletion.
9. Review radio stream playback/proxy, fight song lyrics, Hall of Fame adapted notes, historical/record-book text and dependency notices before commercial release or transfer.
10. Confirm the code licence and repository visibility questions separately from content permissions.

## 4. Consistency findings and fixes

- Replaced the central legal text in `shared/legal.ts` with the proposed independent status, purpose, IP, editorial content, athletic records, #MSCnarios, live services, privacy/institutional sources, rights-holder inquiry, warranty, liability and support provisions.
- Removed public references to `docs/`, development notes and pending attorney-review instructions.
- Preserved technical privacy disclosures for retention, push and Live Activity tokens, optional beta diagnostics and security reports, installation-scoped deletion and external publisher links.
- Updated the Copyright & Content Rights support category and support contact wording.
- Updated the short-form disclaimer on About, public footers and store listing drafts.
- Updated the internal rights register for owner-reported school authorization, private evidence retention, scope tracking and separation from independent media providers.
- No changes were made to source-code licensing, repository visibility, ownership structure or `shared/newsSources.ts`.
- Remaining: production deploy check, physical iOS/Android page verification, owner/attorney approval, store submission and final trademark clearance.
