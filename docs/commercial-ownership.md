# Commercial ownership and transfer readiness

Status: Mobile #MACtion 2.2.0, January 2, 2027. Working draft. This is not
legal advice. The owner reports that participating schools supplied assets and
news feeds with authorization; retain evidence privately and confirm scope per
school as recorded in `docs/ip-content-rights-register.md`. Do not treat
independent media providers as authorized by institutional school permissions.

## 1. Assets the owner appears to own

Subject to confirming authorship and assignments:

- Original application source code in `client/`, `server/`, `shared/`,
  `scripts/`, `ios/` and `android/`.
- Original application design, game-day theme, layout and interface code.
- #MSCnarios scenario calculations, tiebreaker model and scenario rules.
- Original database schema, server architecture, scheduling and operational
  scripts.
- Original news summaries, support text and legal drafts. Hall of Fame notes
  are adapted from official MAC bios and are listed under third-party review
  below, not claimed as original prose.
- Generated statistics and data snapshots, subject to the rights in the
  underlying data.
- Documentation, tests, CI workflows and build configuration.
- App Store Connect app record only if transferred by Apple account action; it
  is not part of the repository.

## 2. Assets that require authorization or review

- MAC shield, MACtion name and conference marks.
- School, affiliate and opponent names, logos and marks.
- Local logo files and bundled Live Activity logos (school-supplied assets are
  owner-reported; confirm private scope per school, and review opponent,
  affiliate and conference marks separately).
- ESPN, NCAA, MAC and school data feeds.
- News previews, headlines, images and full text (school authorization is
  owner-reported with private evidence and scope to verify; independent media
  providers including the conference, By The Belt, national outlets, Google
  News, fan blogs and podcasts need separate permission records).
- Fan blog previews.
- Podcast artwork and audio.
- Radio stream playback and proxy.
- YouTube highlighted videos and thumbnails.
- Fight song and alma mater lyrics.
- Historical compilations and record-book text.
- Restaurant and venue descriptions.
- Open-source dependencies under their own licences.

## 3. Commercial operating costs

Amounts must be checked in the provider dashboards before any transfer or
budget commitment.

| Cost | Current dependency | Owner action |
|---|---|---|
| Render compute plan and persistent disk | Production API, web app, SQLite disk, backups | Confirm current plan price and disk billing |
| Custom domain and TLS | Optional public address | Decide whether to transfer domain |
| Apple Developer Program and App Store Connect | iOS distribution, TestFlight, APNs | Verify team membership and transfer process |
| Codemagic macOS build minutes | Signed TestFlight builds | Confirm plan and transfer to buyer account |
| Google Play Console and Android upload key | Android distribution | Owner must create and securely transfer the upload key |
| Firebase/FCM project | Android push | Transfer project or recreate and rotate keys |
| Support mailbox | Privacy, support and rights requests | Transfer or recreate monitored mailbox |
| Optional off-site backup and uptime monitoring | Disaster recovery and alerts | Confirm whether included in sale |
| Future data or content licences | Commercial use of third-party data/media | Budget unknown pending legal review |
| Legal review | IP, privacy, Terms and store compliance | Owner must retain counsel |

No paid analytics, advertising SDK or third-party crash SDK is included.

## 4. Infrastructure dependencies

- GitHub repository, Actions and secrets.
- Render web service, environment variables, persistent disk and backups.
- Apple App Store Connect, APNs key, certificates and provisioning profiles.
- Google Play, Firebase project, FCM service account and Android upload key.
- Codemagic account and App Store Connect integration.
- Web Push VAPID key pair stored in SQLite.
- Support mailbox and optional monitoring service.

## 5. Secure transfer procedure

1. **Pre-transfer freeze:** tag a release commit, run all repository checks,
   record PASS/FAIL/NOT VERIFIED status, and confirm legal review status.
2. **Ownership evidence:** collect contributor assignments, licence decisions,
   trademark review, content permissions and provider terms.
3. **Buyer due diligence:** provide the release-readiness register, IP audit,
   content rights register, privacy package, acquisition guide and known risks.
4. **Accounts and billing:** transfer or recreate Render, GitHub, Codemagic,
   Apple, Google Play, Firebase and domain accounts with written buyer
   confirmation.
5. **Secrets:** rotate every credential after transfer. Never send secrets in
   email or commit them. Transfer through a password manager or provider handoff.
6. **Data handoff:** export the SQLite database and backups securely, then
   delete old copies according to the retention policy unless the buyer and
   owner agree otherwise.
7. **Signing assets:** transfer Android upload key and Apple signing assets
   through secure channels; keep access logs.
8. **Store records:** use Apple's app transfer process and Google Play transfer
   process. A new bundle/application ID may require a new listing.
9. **Verification:** buyer builds from a clean clone, runs checks, restores a
   backup, deploys to a staging service and verifies push, Live Activity and
   public legal pages.
10. **Post-transfer:** revoke old accounts and keys, update DNS, confirm
    monitoring, and record the handoff date and responsible parties.

## 6. Ownership and licence gaps

- No `LICENSE` file or contributor assignment is present.
- `package.json` says MIT while the Terms grant a narrow personal licence.
- The public repository exposes assets that may need permission.
- No private permission records are stored in the repository. The owner
  reports that participating schools supplied branding assets and news feeds
  with knowledge and authorization; retain that evidence privately and confirm
  scope per school (display, widget, caching, full text, commercial use and
  transfer).
- No separate records are recorded for radio, lyrics, ESPN/NCAA data feeds,
  conference marks or independent media providers. School permissions do not
  extend to independent media providers.
- Resolve these gaps before representing the asset as transferable.
