# Accessibility and functional QA (Mobile #MACtion 2.2.0)

Date: January 2, 2027. Application version: `2.2.0`.

This record supersedes the 2.1.1 walkthrough. It covers the January 2027 UX,
accessibility and responsiveness refinement pass. Full per-section findings,
before/after screenshots and remaining limits are in
`docs/ux-accessibility-audit-2027-01-02.md`.

## Scope and environment

- Production bundle (`dist/`) served on the chat preview URL with a temporary
  SQLite database, inspected in headless Chromium at 320, 375, 390, 430, 768
  and 1024 px and landscape 844 x 390.
- 25 routes plus the Toledo Volleyball deep link, open overlays, loading and
  failure states, keyboard focus, reduced motion, 20 px root text scaling, and
  colour contrast in the default and Bowling Green themes.
- No redesign: game-day colours, typography, cards, header, bottom-bar
  customization, API configuration, signing identities and TestFlight groups
  are unchanged. A theme-aware hero scrim is applied only where a light school
  palette needed contrast support.
- No physical device, VoiceOver/TalkBack, local simulator/emulator or signed
  store build was available. Those checks remain **NOT VERIFIED** below.

## Automated checks

- `npm run check` (TypeScript) — PASS.
- `npm run test:services` — PASS, including the new
  `scripts/verify-ux-refinement.ts` with 322 assertions for zoom/text scaling,
  reduced motion, focus rings, 44/48 px touch floors, dialogs, labels,
  navigation fallbacks, persistence, cache-first loading and palette contrast.
- `npm run build` — PASS.
- `npm run smoke` (API) — PASS.
- `npm run verify:deps` and `npm run verify:data` — PASS.
- CI native Android/iOS compilation runs on push to `main`; signing,
  TestFlight groups and production API settings are untouched.

## Browser section summary

All 21 visible sections from the request were reviewed and documented in the
audit file. Every route has one visible `h1`, `lang="en"`, no page-level
horizontal overflow and no unnamed visible controls. At 320 and 390 px the
default-tab sweep found 0 controls below 44 px (calendar day cells now measure
44 x 44; wide statistical tables and long tab bars keep intentional internal
horizontal scrolling). Overlays at 320 px (Edit teams, Edit bottom bar, More,
News article, Player details, Fan Blogs dropdown, Share menu) each had 0
unnamed and 0 sub-44 px controls; Tab stays inside dialogs and Escape closes
them, returning focus to the opener.

## Accessibility checklist

| Area | Status | Notes |
| --- | --- | --- |
| VoiceOver navigation | NOT VERIFIED | Needs a physical iPhone with a signed build. No accessibility tree walk on device was possible here. |
| TalkBack navigation | NOT VERIFIED | Needs a physical Android device; production FCM is not configured. |
| Dynamic Text / larger font sizes | PASS (browser) / NOT VERIFIED (device) | Root font scales with `clamp(13.5px, calc(0.45rem + 2.1vw), 100%)`; iOS `-apple-system-body` rule added; `maximum-scale=1` removed. 20 px root (125%) at 320 and 390 shows 0 page overflow across 26 views, including Settings action buttons wrapping. Real Dynamic Type on iOS/Android still needs device checks. |
| Button and icon accessible labels | PASS (DOM + automated) | 0 unnamed visible controls across audited routes and overlays. Icon-only controls added names (Share, Player Details, search/filters, quiet hours, More Edit, calendar days). |
| Selected / state semantics | PASS (DOM) | Tabs use Radix `aria-selected`; toggles use `aria-pressed`/`role="switch"`; live/final/upcoming/stale/unavailable states always include text, not colour alone. |
| Focus ordering and keyboard operation | PASS (browser) | 12 Tab stops on Today showed visible rings (white on dark header/nav/audio, accent on content). Dialog focus is trapped and returns to the opener (More, Edit teams, player Details, article Read More). |
| Colour contrast | PASS (automated + browser) | Solid-background text on all 25 routes passes 4.5:1 (3:1 large) in default and Bowling Green themes. Palette maths for 12 MAC themes + default: hero white >= 5.68:1, tagline >= 4.75:1, accent text on white/team wash >= 4.78:1, ink on wash >= 5.08:1. Muted gray, amber warning and small accent text tokens deepened. |
| Reduced-motion behaviour | PASS (browser + CSS) | `prefers-reduced-motion: reduce` sets animation/transition durations to 0.01 ms; verified computed transitions on Today. |
| Touch target sizes | PASS (browser + CSS) | 320/390 default sweep: 0 controls below 44 px. Overlays: Edit teams stars 44, bottom-bar editor buttons 44 x 44, More Edit 44 x 44, dialog close 44 x 44, calendar days 44 x 44, audio play/stop 44, switches 44 x 24 track with 48 x 44 hit area. Landscape/tablet widths have no overflow. |
| Safe-area handling | NOT VERIFIED | CSS `env(safe-area-inset-*)` handling is unchanged; needs physical notch/Dynamic Island device. |
| Small-screen layouts | PASS (browser) | 320, 375, 390 and 430 px: 0 page-level overflow; long school names wrap in Standings, Championships, School Profile; Settings and Privacy actions wrap at large text. |
| Tablet and landscape layouts | PASS (browser) | 768 x 1024, 1024 x 768 and 844 x 390: 0 page-level overflow across 25 routes. Shell is 42 rem at >=768 so existing sm/md layouts fit; Conference History screenshot confirms two-column sport pickers and unclipped labels. Physical device rotation is NOT VERIFIED. |
| Loading, error and empty states | PASS (browser + automated) | Cache-first query client returns saved copies before fetching and falls back after failure; 8 s foreground deadline bounds waits. Cached Today/Standings reloaded with API calls aborted showed no skeleton or interruption. With cache cleared and API aborted, Scores showed "Schedule unavailable / We couldn't load this schedule right now." and a 44 px "Try again" in ~3.1 s, with 0 skeletons. Skeletons replace ad-hoc pulse blocks and spinner-only screens. |
| Stale vs zero / non-colour states | PASS (DOM + copy) | Unavailable sports say "Not listed" or show an unavailable panel with retry; pre-play standings table rows still list every team with 0–0 records and a dash for rank; real 0–0 scores remain distinct; stale notes explain saved data; status chips include text labels. |
| Hidden diagnostics | PASS (browser + automated) | Data Sources is absent from More and Settings surfaces; five quick Version taps in About opens it and Escape closes it. |

## Preserved behaviour

- Existing preference storage keys (`mac-favorite-school-v1`,
  `mac-following-v1`, `mac-bottom-tabs-v2`, notification/diagnostics keys) are
  unchanged; existing migration/persistence tests pass.
- Bottom-bar customization still supports four shortcuts, moves/removes/adds,
  saves and resets; verified through reload.
- Back arrow returns to in-app history when available and otherwise uses a
  parent fallback for shared/deep links; 18 cold-load routes verified.

## Remaining owner actions

1. Rebuild and install the signed 2.2.0 TestFlight/Play builds after this
   commit (signing, API settings and TestFlight groups unchanged).
2. Complete VoiceOver (iPhone) and TalkBack (Android) runs on Today, Scores,
   Game Details, Standings, School Profile, Podcasts and Settings.
3. Check Dynamic Type/font scale, safe areas, Dynamic Island and rotation on
   physical hardware.
4. Confirm live push delivery, Live Activities and background audio on devices;
   production FCM is not configured.
5. Spot-check Chrome/Safari web audio playback (multimedia audit follow-up).
