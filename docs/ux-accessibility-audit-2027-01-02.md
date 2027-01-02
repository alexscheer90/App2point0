# Mobile #MACtion — Design & Usability Refinement Audit

Date: January 2, 2027. App version: `2.2.0`. Branch: `main`.

This pass refines navigation, responsiveness, accessibility, loading states and
interface consistency without redesigning the game-day identity. The navy,
green and team-colour palette, beveled menus, hard-shadow cards, typography,
header, bottom navigation customization, API configuration, signing identities
and TestFlight groups are unchanged.

## Method and evidence

- **Automated:** `npm run check`, the full `npm run test:services` chain including
  the new `scripts/verify-ux-refinement.ts` (322 assertions), production build,
  API smoke, `verify:deps`, `verify:data`, and CI native compilation.
- **Browser walkthrough:** production bundle on the preview server, headless
  Chromium. 25 routes (Today, Scores, GameDay, Standings, MACnarios, This Year's
  Champions, Schools, Toledo profile, Toledo Volleyball deep link, News, Media,
  Fan Blogs, Podcasts, a podcast detail, Highlights, MAC Legacy, Conference
  History, Championship History, Rivalries, Beyond the MAC, School Songs, Local
  Eats, Settings, Privacy & Support, Hall of Fame, Game Details) at 320, 375,
  390, 430, 768, 1024 px and landscape 844 x 390 (phone) plus 768 x 1024
  (tablet). Screenshots are in `docs/ux-audit-2027-01-02/`.
- **Limits:** no physical iPhone or Android device, no VoiceOver/TalkBack, no
  local iOS Simulator or Android emulator, and no signed TestFlight/Play build
  were available in this workspace. Those items are marked **NOT VERIFIED**.
- Wide statistical tables and long tab bars keep intentional horizontal
  scrolling inside their own containers. No page-level horizontal scroll was
  accepted.

## Browser audit results

| Width / orientation | Routes checked | Page overflow | Unnamed visible controls | Sub-44 px controls (default tabs) | Result |
| --- | --- | --- | --- | --- | --- |
| 320 x 760 (portrait, smallest phone) | 26 route/tab views | 0 | 0 | 0 (calendar days now 44 x 44) | PASS |
| 375 x 812 | 25 | 0 | audited | audited | PASS |
| 390 x 844 | 25 | 0 | 0 | 0 | PASS |
| 430 x 932 | 25 | 0 | 0 (labels checked) | audited | PASS |
| 768 x 1024 (tablet) | 25 | 0 | 0 (labels checked) | audited | PASS |
| 1024 x 768 (landscape tablet) | 25 | 0 | 0 (labels checked) | audited | PASS |
| 844 x 390 (landscape phone) | 25 | 0 | 0 (labels checked) | audited | PASS |
| Large text (20 px root, 125%) at 320 and 390 | 26 | 0 | 0 | n/a | PASS |

Additional browser checks:

- **Overlays at 320 px:** Edit teams, Edit bottom bar, More sheet, News article
  dialog, Player details dialog, Fan Blogs dropdown and Share menu were opened
  in the browser. Each overlay had 0 page overflow, 0 unnamed controls and 0
  sub-44 px controls. Focus stays inside each dialog under Tab and Escape
  closes it; focus returns to the opener (Edit teams, More, player Details, and
  the article's Read More control).
- **State preservation:** Scores tab (Calendar) and Toledo Players tab survive
  reload via sessionStorage; returning to Today after opening Scores restored
  the scroll position (474.5 px in test); bottom-bar shortcut changes survive a
  reload and Reset restores the default four; deep links
  (`/settings?edit=teams`, `/schools/toledo?sport=wvball`,
  `/standings?sport=football`, `/games/mac-136755?listen=1`) open their
  intended screens.
- **Back navigation:** 18 cold-load routes were opened directly and the header
  back button matched the intended parent (Scores, Schools, News, Podcasts,
  Media, Legacy, Championship History, GameDay, Settings, Today).
- **Keyboard and motion:** 12 Tab stops on Today all showed a visible focus
  outline (white on header/nav, accent on content); `prefers-reduced-motion`
  reduced transitions to 0.01 ms. More sheet returns focus to More on Escape.
- **Hidden diagnostics:** Data Sources is absent from More and Settings until
  five quick taps on Version in About; the 5-tap check opened it and Escape
  closed it.
- **Loading / offline:** a primed Today and Standings reloaded with API calls
  aborted and displayed saved content with no skeleton or error interruption.
  With the local data cache removed and API calls aborted, Scores showed
  "Schedule unavailable / We couldn't load the schedule right now." with a
  "Try again" button in ~3.1 s, 0 skeletons, and no indefinite spinner.
- **Contrast:** every Solid-background text element on all 25 routes passed
  4.5:1 (or 3:1 for large text) in the default theme and in the Bowling Green
  palette (light primary, worst case). Palette maths confirm all 12 MAC themes
  plus default: hero white text >= 5.68:1, hero tagline >= 4.75:1, accent text
  on white and team wash >= 4.78:1, body ink on team wash >= 5.08:1. Bowling
  Green's hero receives a calculated dark scrim only where its orange gradient
  needed it; dark palettes stay visually unchanged (a light scrim is used only
  where the default green tagline needed a contrast lift).

### Screenshot index (`docs/ux-audit-2027-01-02/`)

- Before: `before-today-375.png`, `before-standings-390.png`,
  `before-news-390.png`, `before-championships-390.png`,
  `before-hall-of-fame-390.png`, `before-settings-390.png`,
  `before-podcasts-390.png`, `before-history-768.png`,
  `before-today-1024.png`.
- After: matching `after-*.png` files, plus
  `after-bowlinggreen-today-390.png` and
  `after-bowlinggreen-standings-390.png` for the light-theme contrast review.
- Meaningful before/after corrections visible in the set: Today's truncated
  hero CTA is replaced by a working "Pick your team" link (no truncation at
  375); Standings rows wrap long school names instead of clipping and the
  "Conference play not started" / muted text is readable; Settings' Edit teams
  entry is 44 px and shows the unified My Teams card; Conference History at
  768 px uses the 672 px tablet shell with two-column controls; the 1024 px
  Today view has no squeezed shell; Podcasts uses a section `h2` hierarchy;
  Championships counts wrap; Hall of Fame Bio targets are 44 px.

## Screen-by-screen audit (21 sections)

| Section | Positive findings | Usability issues identified | Corrections implemented | Remaining limitations | Testing status |
| --- | --- | --- | --- | --- | --- |
| Today | Clear game-day hero, deck and Live Now panel; one strong entry point; cached scores load immediately. | Hero CTA text clipped ("PICK YOUR FAVORIT…") at narrow widths; CTA pointed to generic Settings; decorative watermark could bleed 4 px; scores empty/error copy needed retry paths. | CTA now says "Pick your team", links to `/settings?edit=teams` and has a descriptive label; hero overflow clipped; 44 px floors on deck rows/controls; unavailable/empty panels use friendly text with Try again/Open Scores; Skeleton loading; hero text and tagline contrast lifted with theme-aware scrim where needed. | Very limited sports data can still show an empty "No games" state; live radio depends on provider streams. | PASS (automated + browser at 320–1024, landscape, large text, offline cache, BG palette). |
| Scores | Sport/team/tab filters, calendar and schedule cards; works with saved cache. | Persisted filters reset when leaving; calendar day cells were 37 px wide at 320; unnamed select/search controls in places. | `scores:sport`, `scores:team` and `scores:tab` persist in sessionStorage; tabs, filter selects and calendar month buttons have accessible names; calendar cells measure 44 x 44 at 320; unavailable schedule/scores show "Try again" without technical errors; cold API failure verified in ~3.1 s. | A provider outage can still leave only cached or empty lists; no live play-by-play. | PASS (automated + browser at all widths; cold failure test; named/large states). |
| Game Details | Game header, tabs, audio/video resolution, follow-live controls, cache-backed data. | Loading used a spinner rather than content-shaped placeholder; tab selection reset when returning. | Content-shaped Skeleton with `aria-busy` and label; `game:<id>:tab` persists; media errors stay friendly with official fallback links; 44 px action targets and audio controls; deep link `?listen=1` preserved. | External audio/video availability depends on providers; native background playback not tested here. | PASS (automated + browser, deep link, keyboard/dialog checks). |
| GameDay | Hub cards for tickets, sounds, local eats, with school branding. | Small `gd-head-link` chevron links; no clear back target for `/eats` or `/sounds`; low-contrast muted gray notes. | Expanded hit areas (`gd-head-link::after`, 44 px); back fallbacks `/eats` and `/sounds` → `/gameday`; muted/warning text contrast tokens deepened; header/hub consistency preserved. | Ticket and external site destinations are owned by schools; not verified against every vendor. | PASS (automated + browser at all widths). |
| Standings | Leaders board and per-sport tables; source and spring-sport notes are clear; intentional wide-table scrolling kept. | Leader/champion rows truncated long school names and broke at 320/390; `text-gray-400` "Conference play not started" failed contrast; retry target was under 44 px. | Rows wrap with `min-w-0`/`break-words` instead of truncating; chip/label layout wraps; deeper gray and amber tokens pass 4.5:1; retry button and tabs are 44 px; Skeletons and friendly StandingsLoadError with Try again; sport deep link preserved. | Wide statistical tables scroll horizontally by design; unavailable sports show a text label, not real zeroes. | PASS (automated + browser at 320/390/large text, default + BG themes). |
| School Profiles | Team hero, 8 section tabs, schedules, stats, standings, players, news, rivalries, songs and eats in one place; deep-link support. | Tab/sport selection reset on return; some pickers lacked labels; Players search input was unnamed; Details icon button had no accessible name at narrow widths; long school titles could squeeze selects. | Persistent `school:<id>:tab` and sport pickers keyed by `?sport=`; all sport pickers/search inputs labelled; Player Details button has `aria-label="Details for <name>"` and 44 px target; header rows wrap; player filters labelled; lists use Skeletons; tab bar scrolls deliberately. | Player stats availability varies by sport/school; very large rosters rely on filters and pagination/grouping. | PASS (automated + browser at 320/390/768/large text; Players dialog audit). |
| Team and Individual Statistics | Stats/player selectors, roster cards with detail dialogs, aligned tables. | Some data selectors unnamed; Details button only icon at phone width; tall tables could clip inside cards; "provider" copy in Scenarios data note. | Named stat sport and player filters; roster search/position/class/sort labels; 44 px Details trigger with accessible name; table containers scroll intentionally; Skeletons; player dialog focus returns to trigger; friendly data copy. | Coverage still depends on scraped/ingested stats; not every historical season is available. | PASS (automated + browser controls/overflow; data coverage via `verify:data`). |
| MACnarios | Interactive pick'em, projections, tiebreakers and bracket; rules explained in plain language; status is text, not color-only. | Some rule/source links under 44 px; warning amber text dipped below 4.5:1 on tinted team cards; "provider's game results" wording; no persistent selections across visits. | 44 px buttons/links; warning amber deepened to `#92400e`; copy now "The latest game results"; source links named and 44 px; tab/scroll containment; Skeleton loading for projection data. | Tiebreakers remain unresolved when unsourced data is missing (explicitly labelled); picks are intentionally session-only. | PASS (automated + browser at 320/390/landscape; BG contrast residual cleared). |
| This Year's Champions | By-school/by-sport switcher, season phase chips, champion counts and source links. | Counts and long sport labels cramped at 320; small filter buttons; accent title counts under 4.5:1; muted notes marginal. | Filter buttons and rows are 44 px minimum; stat cards allow wrapping; title counts use `MAC_GREEN_DARK`; phase pills and text have contrast; keyboard focus/selected states are visible; heading hierarchy retained. | Champion resolution depends on final official results; "not started"/pending states are text-labelled. | PASS (automated + browser all widths, screenshots before/after). |
| News and National Media | Featured story, filters, share action and article dialog; cached news displays offline. | Hand-rolled pulse skeletons; compact share button lacked a name and was small; "Read More" overlay had no descriptive name; translucent gray/related notes were low contrast. | Both news card types use shared `Skeleton`; article overlay button has `aria-label="Read <title>"`; Share control is 44 x 44 with `aria-label="Share"`; article dialog has 44 px close, max 88dvh scroll and focus return; gray/muted tokens darkened; stale note explains saved stories; retry button present. | Some publisher content is preview-only or opens externally; live feeds depend on providers. | PASS (automated + browser at 320/390/all widths; dialog + focus + offline cache tests). |
| Fan Media and School Media | Media hub, Fan Blogs selector, school blog cards and external links; clean team branding. | Blog selector/rows were below 44 px; "All blogs"/"Open Fan Blogs"/"Read"/"Open on…" accent text failed contrast; school chips used bright accent on light tint; dropdown options unnamed for size. | Selector, options and links have 44 px targets; accent text and chips use `MAC_GREEN_DARK`; dropdown menu items 44 px; external icon labelled/hidden; muted notes deepened; blog dropdown verified at 320. | External feeds can be unavailable; the UI labels that state and keeps the site links. | PASS (automated + browser at 320/390/all widths; contrast default + BG). |
| Podcasts and Highlights | Podcast directory, in-app playback, featured episode controls, downloads/share, YouTube highlight feed and player. | Podcasts page had three `h1`s; featured download/share buttons and episode play/expand controls were under 44 px; some accent links failed contrast; no persistent search. | Section headings changed to `h2` with one page title; all playback/download/share/episode buttons are 44 x 44 (global audio bar included); `text-macgreenDark` for small links; search persists (`highlights:search`); Skeletons; labels on search/selects. | Playback depends on network/media URLs; background audio/lock-screen behavior needs physical devices; YouTube embeds may be restricted. | PASS (automated + browser at 320–1024, dialog/controls; native playback NOT VERIFIED). |
| MAC Legacy | Legacy hub cards, alumni/documents sections, clear navigation to history, rivalries and beyond. | Alumni school labels used bright accent text under 4.5:1; hub back targets inconsistent for nested pages. | Alumni labels use `MAC_GREEN_DARK`; back fallbacks cover `/history`, `/beyond`, `/rivalries`, `/championships`, `/championship-history`, `/hall-of-fame`; focus and touch floors applied. | Historical facts depend on source data and are date-stamped in the UI. | PASS (automated + browser all widths; back fallback matrix). |
| Conference History | Rich long-form history with cards, eras, year-by-year list and clear section headings. | At 768 the old 448 px shell squeezed labels; small date/timeline rows and accents failed contrast; some controls were cramped. | Shell widened to 42 rem at >=768 so existing `sm:/md:` grids work (672 px); date labels use `MAC_GREEN_DARK`; 44 px touch floors; muted tokens deepened; history timeline/select controls labelled; screenshot confirms two-column sport pickers and readable cards. | Long content remains a long scroll; no in-page jump links were requested. | PASS (automated + browser 320–1024 + landscape; before/after screenshots). |
| Championship History | Sport/list tabs, by-year and by-school views, stat cards and records; persistent view state. | Active sport/list reset when leaving; small tab targets; long labels wrapped poorly at 320. | `championship-history:sport` and list state persist; invalid saved sports fall back to the first available; tabs are 44 px; stat blocks wrap with break-words; accent and muted contrast corrected; Skeleton loading. | Sport history depth varies by record availability. | PASS (automated + browser all widths, persistence and focus). |
| Rivalries | Rivalry cards and detail dialog with series records and game logs. | Back fallback to Legacy was missing; dialog close target/contrast; long names needed wrap. | `/rivalries` fallback → `/legacy`; dialog uses shared 44 px close, max height and focus return; card text wraps; muted contrast overrides. | Series data depends on source availability; no live updates during a game. | PASS (automated + browser all widths; dialog audit; source contrast). |
| Beyond the MAC | Conference/sport directory with school notes and chips. | Accent uppercase note and conference chips failed 4.5:1; small controls. | Note and chips use `MAC_GREEN_DARK`; muted note tokens deeper; 44 px touch floors; wraps preserved. | Affiliate/conference membership can change; data stays source-dated. | PASS (automated + browser + BG contrast). |
| Personalization | Favorite school, followed schools/sports, "Show only my teams" filter, bottom-bar editor and theme takeover. | Today's favorite CTA needed extra taps; Edit teams dialog star buttons were only 31 px wide; bottom-bar editor's 24 px icon buttons were far under 44 px; More sheet Edit link was 37 px wide; dialog focus didn't return to uncontrolled openers. | One-tap `/settings?edit=teams` auto-open; 44 px aria-pressed stars and chips; bottom-bar move/remove/add controls are 44 x 44; More Edit link is 44 x 44; shared DialogContent restores focus to its opener; theme presets preserved with contrast-safe hero scrim; bottom-bar customization persists and resets. | Physical-device haptics/layout not tested; editing teams remains in Settings as designed. | PASS (automated + browser: auto-open, focus return, persistence, reset, 320 overlay). |
| Notifications | Comprehensive preferences (categories, teams, games, frequency, quiet hours) with test alert and clear server-state copy; labelled switches/inputs. | Trash/remove-event control needed 44 px hit area; quiet-hours inputs lacked labels; amber status copy marginal on tinted cards. | Remove-event button has `hit-area` 44 px; quiet-hours start/end have `aria-label`s; switches keep 44 x 24 track with 48 x 44 hit area; amber text deepened; status text always accompanies switches; focus-visible rings. | Real push delivery, permission prompts, FCM/APNs and quiet-hours behavior require signed physical devices and production FCM; production push is not configured. | PASS (UI/automated/browser audit); device delivery NOT VERIFIED. |
| Settings | Central personalization, notification preferences, appearance, About/Version and Privacy cards; no account required. | Long action buttons overflowed at 320 with 200% text; Version target/inline controls small; Edit teams trigger needed focus return; hidden diagnostics to verify. | Privacy action buttons allow wrapping and keep 44 px height; Version button has 44 px hit area; 5-tap Data Sources remains hidden and works; Edit teams/button focus returns; large-text scan at 20 px root shows 0 overflow on Settings; disabled/accent contrast fixed. | Some server-side feedback/diagnostics depend on connectivity; beta features remain opt-in. | PASS (automated + browser at 320/390/large text/overlays). |
| Privacy and Support | Clear local vs server data actions, beta consent details, legal/support links and email support. | Long destructive button overflowed at narrow large text; amber notes marginal; back fallback `/legal` → `/settings`. | Buttons wrap (`whitespace-normal text-left`, max-width), icons shrink-safe, 44 px targets; amber token deepened; back fallback verified; links named; 0 overflow at 320/20 px text. | Nothing is deleted on the server without explicit confirmation and installation credential; legal copy review stays with owner/counsel. | PASS (automated + browser; deletion flow not exercised against production). |

## Requirement verdicts

| Requirement | Automated | Browser | Simulator | Physical device | Overall |
| --- | --- | --- | --- | --- | --- |
| 1. Navigation and discoverability (back, state, deep links, hidden features, bottom-bar customization) | PASS | PASS | NOT VERIFIED | NOT VERIFIED | PASS for code/browser scope; device launch/notification taps NOT VERIFIED |
| 2. Mobile responsiveness (320/375/390/430/768/1024, landscape, tablet, safe areas, tables) | PASS (static floors + script) | PASS (0 page overflow; overlays; large text) | NOT VERIFIED | NOT VERIFIED | PASS for browser widths; physical safe-area/notch and device rotation NOT VERIFIED |
| 3. Accessibility (contrast, labels, semantics, large text, focus, reduced motion, touch targets, dialogs, non-color states) | PASS (322 assertions + palette maths) | PASS (default + BG palette; keyboard, dialogs, reduced motion, 20 px root) | NOT VERIFIED | NOT VERIFIED | PASS for automated/browser; VoiceOver/TalkBack NOT VERIFIED |
| 4. Loading, empty and unavailable states (cache first, skeletons, friendly errors, no refresh interruption, stale vs zero, recovery) | PASS | PASS (cached offline reload; cold API failure shows retry in ~3.1 s; no infinite skeleton) | NOT VERIFIED | NOT VERIFIED | PASS for automated/browser |
| 5. Interface consistency (header, hierarchy, cards, buttons, tabs, icons, headings, dialogs, skeletons, errors) | PASS | PASS (reviewed screenshots + route sweep) | NOT VERIFIED | NOT VERIFIED | PASS for browser scope |
| 6. First-time user experience (10 flows, no mandatory account) | PASS | PASS (one-tap favorite CTA, More menu contains all sections, links verified) | NOT VERIFIED | NOT VERIFIED | PASS for browser scope |
| 7. Comprehensive screen audit (21 sections documented) | PASS (this document) | PASS | NOT VERIFIED | NOT VERIFIED | PASS |
| 8. Regression testing and release verification | PASS (`verify:deps`, `verify:data`, `check`, `test:services`, `build`, `smoke`, `cap:sync`; CI native compile on push) | PASS (walkthrough + before/after screenshots) | NOT VERIFIED (no local simulator/emulator) | NOT VERIFIED (no physical devices, signing/TestFlight unchanged) | Automated/browser PASS; simulator/physical NOT VERIFIED |

### First-time user flows checked

1. **Find a favorite school** — Today's welcome card and "Pick your team" open
   the Edit teams dialog directly; star controls are 44 x 44 and labelled.
2. **Select followed sports** — same dialog lists sports with `aria-pressed`
   and 44 px rows; Settings My Teams shows removable chips.
3. **Find a live or upcoming game** — Today Live Now (Upcoming/Live/Results)
   and Scores tabs; `Try again` for unavailable states; calendar days 44 x 44.
4. **Locate team and individual stats** — Schools → Toledo → Team Stats/Players
   tabs; sport pickers and player search are labelled; Details opens a dialog.
5. **Check conference standings** — bottom-bar Standings; sport tabs and deep
   links (`/standings?sport=football`) select the intended sport; rows wrap.
6. **Read school-specific news** — News school filter + Settings favorite
   priority; cards open an article dialog with focus return; cached feed works.
7. **Listen to a broadcast or podcast** — Podcasts list/detail and Game Details
   audio; global player controls keep 44 px targets, aria-pressed and labels.
8. **Use MACnarios** — More → #MSCnarios (or bottom bar); pick a sport; result
   cards keep text statuses and links/buttons are 44 px.
9. **Enable and customize notifications** — Settings → Notifications; switches
   and frequency controls are reachable, quiet-hours inputs labelled; bottom-bar
   customization edited from Settings persists/reset works.
10. **Find privacy and support** — More → Privacy & Support; `/legal` back
    fallback to Settings; local actions wrap at large text and 44 px targets.

No mandatory account was introduced.

## Remaining owner actions

1. Run VoiceOver (iPhone) and TalkBack (Android) checks on Today, Scores, Game
   Details, Standings, School Profile, Podcasts and Settings on signed builds.
2. Check safe areas, Dynamic Island, phone rotation and large Dynamic Type on
   physical devices (CSS and 20 px root simulation pass in browser).
3. Confirm push notification delivery, Live Activities and background audio on
   physical devices; production FCM is still not configured.
4. Spot-check Chrome/Safari web audio playback as noted in the multimedia audit.
5. Radio proxy rights/terms review remains a separate legal action.
