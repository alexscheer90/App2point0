# Content rights register

Status: Mobile #MACtion 2.2.0, January 2, 2027. Working draft for owner and
attorney review. This summary points to `docs/ip-content-rights-register.md`
for the current consolidated register, owner-reported school authorization,
private evidence retention and scope tracking.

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

### Owner-reported institutional authorization (January 2027)

- The owner reports that participating schools supplied athletic branding
  assets, institutional news feeds and related information directly to the app
  with their knowledge and authorization.
- Retain the evidence privately per school. It is not stored in this public
  repository. For each school, distinguish scope: specific assets and feeds,
  app display, Live Activity/widget use, caching, complete article text,
  images, commercial use, transfer and termination.
- This authorization applies only to materials supplied by the relevant
  participating school. **Do not classify independent media providers as
  authorized solely because institutional school permissions exist.** The
  conference, By The Belt, national outlets, Google News, fan blogs and
  podcasts need separate permission records.
- `shared/newsSources.ts` publisher policies and the code licence are unchanged
  by this legal revision. See `docs/ip-content-rights-register.md` sections 0
  and 2 for the status by category.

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

## 3. Rights-holder inquiry process

Public procedure: Terms of Use section 9 and the Copyright & Content Rights
support category.

- **Contact:** the support address in `shared/legal.ts`
  (`Mobilemaction@gmail.com` by default), with subject
  "Mobile MACtion content rights request".
- **Information requested:** identification of the material; its location in
  the app or website, including a relevant link or screenshot where available;
  identification of the applicable rights holder; the basis for the inquiry or
  requested correction; the action requested; and contact information
  sufficient for correspondence.
- **Review:** the operator evaluates the matter in accordance with applicable
  law, relevant permissions and the circumstances presented.
- **Interim action:** the operator reserves the right to modify, restrict,
  temporarily suspend or remove disputed material while an inquiry is being
  evaluated.
- **No admission:** submission of an inquiry does not constitute an admission
  of infringement, liability or wrongdoing by any party.
- **Response:** the reviewer records the date, decision and action. The
  operator responds as reasonably practicable; no fixed response time or
  statutory notice-and-takedown compliance is promised beyond the process the
  operator can administer.
- **Escalation:** unresolved disputes go to the owner and legal counsel.

## 4. Priority list

1. MAC shield as app icon and "MACtion" in the app name (not covered by school
   permissions).
2. Owner-reported school authorization evidence and scope per school for local
   school logos, feeds, complete text, caching and bundled widget logos; check
   opponent/affiliate logos separately.
3. Independent media permissions: conference content, By The Belt, national
   outlets, Google News and fan blogs. Do not infer these from school
   permissions.
4. Radio stream playback and LeanStream proxy.
5. Fight song and alma mater lyrics.
6. Historical text, Hall of Fame adapted notes and Wikipedia-derived passages.
7. Sports data feed terms (ESPN, NCAA and conference sources).
8. Dependency notices and licence declaration (no change to package licence
   without owner approval).
