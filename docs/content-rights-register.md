# Content rights register

Status: Mobile #MACtion 2.2.0, December 31, 2026. Working draft for attorney
review.

## 1. Ownership split

### Original Mobile #MACtion material (claimed by owner, subject to confirmation)

- Original application source code in `client/`, `server/`, `shared/`,
  `scripts/`, `ios/` and `android/`.
- Application design, interface layout, game-day theme and original graphics.
- Championship scenario calculations and algorithms, including #MSCnarios
  functionality and `shared/scenarioRules.ts`.
- Original database structure, software architecture and operational scripts.
- Original news summaries, original legal/support text and original application
  interface copy. Hall of Fame notes are not claimed as original prose; see
  the rights-holder table below.
- Original branding and graphics, subject to verifying authorship of the
  wordmark and icon exports.

### Third-party material (owned by others)

- MAC shield, MACtion name and conference marks.
- School, affiliate and opponent names, logos and marks.
- ESPN, NCAA, MAC and school data.
- News headlines, previews, articles and images.
- Fan blog posts and images.
- Podcast artwork and audio.
- Radio broadcasts and streams.
- YouTube videos, thumbnails and player.
- Fight song and alma mater lyrics.
- Historical compilations, record-book tables and Wikipedia-derived text.
- Open-source dependencies under their own licences.

### Contributions from outside developers

No contributor licence agreement, copyright assignment or list of outside
contributors was found in the repository. The owner must confirm whether any
outside contributions exist and document their ownership before transfer.

## 2. Repository licence conflict

| Item | Current state | Conflict | Recommendation |
|---|---|---|---|
| `package.json` licence | `"MIT"` | No `LICENSE` file; Terms grant a narrow personal licence | Owner decision: choose proprietary/all-rights-reserved or add an approved `LICENSE` file |
| Repository visibility | Public | Exposes code, data snapshots, lyrics and logos | Review whether public visibility is intended for a commercial asset |
| Open-source components | Mixed licences | MPL-2.0 and LGPL-3.0-or-later obligations need notices | Add `THIRD_PARTY_NOTICES` and review transferability |
| App Terms of Use | Personal, non-transferable, revocable licence | May conflict with MIT declaration | Align Terms, licence field and any licence file |

Do not change the licence or ownership declarations without owner approval.

## 3. Rights-holder concern process

- **Contact:** the support address in `shared/legal.ts`
  (`Mobilemaction@gmail.com` by default), with subject
  "Mobile MACtion content rights request".
- **Information requested:** the item, where it appears in the app or website,
  the rights holder, a contact address and the action requested.
- **Review:** the reviewer checks the item, source and available permission
  records. The reviewer removes or restricts the item while reviewing when
  appropriate.
- **Response:** the reviewer records the date, decision and action. We do not
  promise a fixed response time or statutory compliance that has not been
  established.
- **Escalation:** unresolved disputes go to the owner and legal counsel.

## 4. Priority list

1. MAC shield as app icon and "MACtion" in the app name.
2. Local school and opponent logo files and bundled widget logos.
3. Radio stream playback and LeanStream proxy.
4. Fight song and alma mater lyrics.
5. Full-text news only if enabled; keep preview-only default.
6. Historical text and Wikipedia-derived passages.
7. Sports data feed terms.
8. Dependency notices and licence declaration.
