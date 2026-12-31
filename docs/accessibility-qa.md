# Accessibility and functional QA (Mobile #MACtion 2.1.1)

Date: December 31, 2026. Application version: `2.1.1`.
Scope: local production build (`dist/`), served on the chat preview URL with a
temporary SQLite database. No visual redesign was made. This check is a
functional DOM/routing walkthrough plus automated checks; physical-device
assistive-technology testing remains an owner action.

## Method

- Headless Chromium opened the production build at desktop width, then at a
  390 x 844 phone viewport.
- Each primary route was loaded and checked for: page title/heading, an error
  boundary message, visible buttons and links with no accessible name
  (inner text, `aria-label` or `title`), images without an `alt` attribute,
  document language, and horizontal overflow.
- School Profile tabs (Team Stats and Players), Scores-to-Game Details
  navigation, Follow Live visibility on a scheduled game, and News rendering
  after feed load were also checked.
- This is not a screen-reader, contrast-meter or physical-device test. Items
  that need those tools are marked **NOT VERIFIED** below.

## Section results

| Primary section | Status | Evidence |
| --- | --- | --- |
| Today | PASS | `/today` loaded, one `h1` ("YOUR MAC / YOUR WAY"), no error boundary, no unnamed visible controls, images have `alt`, no horizontal overflow at 390 px. |
| Scores | PASS | `/scores` rendered schedule/game cards with one `h1`, no error boundary, 0 unnamed controls, 0 images without `alt`, no overflow at 390 px. |
| Game Details | PASS | Opened `/games/mac-136755` from a Scores link; one `h1`, upcoming game details, Follow Live entry, no error boundary, 0 unnamed controls, no overflow at 390 px. |
| GameDay | PASS | `/gameday` loaded with heading "MACTION GAMEDAY", no error boundary, 0 unnamed controls, images have `alt`. |
| Standings | PASS | `/standings` loaded with heading "STANDINGS", no error boundary, 0 unnamed controls. |
| School Profiles | PASS | `/schools/toledo` rendered profile, tabs and 4,982 characters of content; one `h1`, no error boundary, no overflow at 390 px. |
| Team and Player Statistics | PASS (DOM/data) | School Profile Team Stats and Players tabs switch and render content (Players tab rendered about 10,000 characters). Generated data coverage is checked by `npm run verify:data`; visual table review is not done. |
| #MSCnarios | PASS | `/scenarios` loaded with heading "#MSCNARIOS", no error boundary. Rule logic is covered by `verify-scenarios.ts` and `verify-services.ts`. |
| This Year's Champions | PASS | `/championships` loaded with heading "THIS YEAR'S CHAMPIONS", no error boundary. Phase logic is covered by `verify-release-readiness.ts`. |
| News and National Media | PASS | `/news` rendered story cards after feed load ("Toledo loses steam early...", By The Belt), no error boundary; `/media` loaded "MACTION MEDIA". |
| Fan Media and School Media | PASS | `/blogs` loaded "FAN BLOGS" with posts; `/media` and school profile news paths render. |
| Podcasts | PASS | `/podcasts` loaded "MAC PODCASTS", "FAN PODCASTS" and "SCHOOL PODCASTS"; no error boundary. |
| Highlights | PASS | `/highlights` loaded "MAC HIGHLIGHTS"; no error boundary. |
| MAC Legacy | PASS | `/legacy` loaded "MAC LEGACY"; no error boundary. |
| Conference History | PASS | `/history` loaded "CONFERENCE HISTORY" with about 10,000 characters; no error boundary. |
| Championship History | PASS | `/championship-history` loaded "CHAMPIONSHIP HISTORY"; no error boundary. |
| Rivalries | PASS | `/rivalries` loaded "MAC RIVALRIES"; no error boundary. |
| Beyond the MAC | PASS | `/beyond` loaded "BEYOND THE MAC"; no error boundary. |
| Personalization | PASS (UI) | `/settings` rendered favorite/followed team controls, notification preferences and appearance options; no error boundary. Existing preference storage compatibility is covered by `verify-release-readiness.ts` and `verify-notification-migration.ts`. |
| Notifications | PASS (UI/code), NOT VERIFIED (2.1.1 device) | Notification preferences card rendered; 11 categories, filters, quiet hours, frequency limits, dedupe and migration pass automated checks. 2.1.1 physical delivery is not yet tested; owner reports 2.1.0 standard alerts and Watch mirroring working. |
| Settings and legal pages | PASS | `/settings` and `/legal` loaded ("LEGAL & SUPPORT", about 16,000 characters); no error boundary. Public `/privacy` and `/support` are checked by smoke tests. |

No route showed an application error boundary. Every inspected route had one
visible `h1` (Podcasts has three section headings), `lang="en"`, zero visible
unnamed buttons/links and zero images missing `alt`.

## Accessibility audit checklist

| Area | Status | Notes |
| --- | --- | --- |
| VoiceOver navigation | NOT VERIFIED | Needs a physical iPhone with the signed build. |
| TalkBack navigation | NOT VERIFIED | Needs a physical Android device; production FCM is not configured. |
| Dynamic Text / larger font sizes | NOT VERIFIED | Needs device/browser font scaling; no text is locked in images for scores. |
| Button and icon accessible labels | PASS (sampled DOM) | 0 visible unnamed buttons/links across all inspected routes, including icon-only controls with `aria-label`/`title`. Automated code review of every icon is not exhaustive. |
| Focus ordering and keyboard operation | NOT VERIFIED | DOM order is standard; keyboard tab walkthrough was not run. |
| Color contrast | NOT VERIFIED | Existing theme preserved. No automated contrast measurement was run this pass. |
| Reduced-motion behavior | NOT VERIFIED | Needs a browser/device prefers-reduced-motion walkthrough. |
| Touch target sizes | PASS after fix (sampled) | At 390 px, Settings had only an inline "Privacy & Support" link under 24 px (inline-text exception). News had a "Read More" button at 20 px high; `FeaturedNewsItem.tsx` now sets `min-h-11 inline-flex items-center`. Rechecked on the rebuilt 2.1.1 production bundle at 390 x 844: the button measured 44 px high with computed min-height 44 px. Other inspected mobile routes had no small visible targets. |
| Safe-area handling | NOT VERIFIED | Needs physical notch/Dynamic Island device; CSS safe-area handling is unchanged from 2.0.2 and checked by existing layout docs. |
| Small-screen layouts (390 px) | PASS (sampled) | No horizontal overflow on Today, Scores, Toledo profile, Settings, News, Game Details. All pages remained readable. |
| Tablet layouts | NOT VERIFIED | No tablet viewport run this pass. |
| Dynamic Island presentation | NOT VERIFIED | Needs signed iOS build on supported iPhone hardware (see 2.1.1 verification report). |
| Loading, error and empty states | NOT VERIFIED (all) | Normal loads and some feed delays were observed without error boundaries. Forced empty/error/offline states were not re-run this pass; existing automated checks cover stale/offline service responses. |
| Scores/status not conveyed only by color | PASS (DOM) | Scores, "Upcoming", period/status labels and stale notices appear as text in the DOM (for example Upcoming game text and "Game data updated"). Visual contrast remains NOT VERIFIED. |

## Preserved behavior

- Visual identity, typography, colors and game-day theme were not changed.
- The only visual-code change in this pass is the News "Read More" touch target
  height. No layout redesign was made.
- Existing preference storage keys and notification migration tests pass.

## Follow-up for the owner

1. Rebuild/reinstall the 2.1.1 TestFlight build after the final commit.
2. Confirm the News "Read More" button feels comfortable on the phone
   (the rebuilt bundle measured 44 px high at 390 px width in the browser).
3. Complete VoiceOver (iPhone) and TalkBack (Android) checks on the primary
   routes listed above.
4. Check large Dynamic Type on iPhone and large font scale on Android.
5. Check color contrast and reduced-motion settings in the approved theme.
6. Check safe areas and Dynamic Island on physical hardware.
