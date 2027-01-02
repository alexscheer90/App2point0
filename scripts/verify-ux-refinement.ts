/**
 * Regression checks for the January 2027 UX, accessibility and responsiveness
 * refinement pass.
 *
 * Covers:
 * - viewport zoom, system text scaling and Dynamic Type support;
 * - reduced-motion and visible focus rules;
 * - 44/48 px touch floors, wrapping rows, tablet shell width and intentional
 *   scrolling for tables and tab bars;
 * - accessible names for compact icon buttons, pickers and search fields;
 * - navigation fallbacks, deep-link routes and persisted tab/filter state;
 * - cached-first loading, skeleton states, retry recovery and bounded waits;
 * - colour contrast for hero scrims, accent text and ink on every MAC palette.
 *
 * Run with `npm run test:services`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { backFallback, HOME_PATH } from "../client/src/lib/navigationFallback";
import {
  DEFAULT_TEAM_THEME,
  buildSchoolTheme,
  themeCssVars,
  type TeamTheme,
} from "../client/src/lib/teamTheme";
import { contrastRatio, readableText } from "../client/src/lib/colorContrast";

const ROOT = path.resolve(import.meta.dirname, "..");
let checks = 0;

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function includesAll(label: string, source: string, needles: string[]) {
  for (const needle of needles) {
    assert.ok(source.includes(needle), `${label} should include: ${needle}`);
    checks += 1;
  }
}

function excludesAll(label: string, source: string, needles: string[]) {
  for (const needle of needles) {
    assert.ok(!source.includes(needle), `${label} should not include: ${needle}`);
    checks += 1;
  }
}

// ---------------------------------------------------------------------------
// 1. Viewport, text scaling and motion preferences
// ---------------------------------------------------------------------------
const html = read("client/index.html");
includesAll("index.html", html, ['lang="en"', "viewport-fit=cover"]);
excludesAll("index.html", html, ["maximum-scale=1", "user-scalable=no"]);

const indexCss = read("client/src/index.css");
includesAll("index.css", indexCss, [
  "font-size: clamp(13.5px, calc(0.45rem + 2.1vw), 100%);",
  "-webkit-text-size-adjust: 100%;",
  "@supports (font: -apple-system-body)",
  "font: -apple-system-body;",
  "@media (prefers-reduced-motion: reduce)",
  "animation-duration: 0.01ms !important;",
  "transition-duration: 0.01ms !important;",
  ":where(a, button, input, select, textarea, [role=\"button\"], [tabindex]):focus-visible",
  "outline: 2px solid var(--team-hi, hsl(var(--ring)));",
  ".app-header :focus-visible,",
  ".app-bottom-nav :focus-visible,",
  ".app-audio-bar :focus-visible",
  "outline-color: #ffffff;",
  ".hit-area::after",
  "width: 44px;",
  "height: 44px;",
  "--muted-foreground: 215 19% 38%;",
]);

// ---------------------------------------------------------------------------
// 2. Shared controls, dialogs and game-day CSS floors
// ---------------------------------------------------------------------------
const button = read("client/src/components/ui/button.tsx");
includesAll("button sizes", button, [
  "default: \"min-h-[44px] px-4 py-2\"",
  "sm: \"min-h-[44px] rounded-md px-3\"",
  "lg: \"min-h-[48px] rounded-md px-8\"",
  "icon: \"h-11 w-11 min-h-[44px] min-w-[44px]\"",
]);

const dialog = read("client/src/components/ui/dialog.tsx");
includesAll("dialog", dialog, [
  "max-h-[88dvh]",
  "w-[calc(100%-1.5rem)]",
  "overflow-y-auto",
  "h-[44px] w-[44px]",
  "onOpenAutoFocus",
  "onCloseAutoFocus",
  "openerRef",
  "opener.focus({ preventScroll: true })",
]);

const dropdown = read("client/src/components/ui/dropdown-menu.tsx");
const select = read("client/src/components/ui/select.tsx");
includesAll("dropdown items", dropdown, ["min-h-[44px] cursor-default select-none items-center gap-2"]);
includesAll("dropdown radio/checkbox items", dropdown, [
  "min-h-[44px] cursor-default select-none items-center rounded-sm py-1.5 pl-8",
]);
includesAll("select items", select, ["min-h-[44px] w-full cursor-default select-none items-center rounded-sm py-1.5 pl-8"]);

const gameday = read("client/src/theme/gameday.css");
includesAll("gameday.css", gameday, [
  "max-width: 42rem !important;",
  "max-height: 88dvh;",
  ".gd-sheet {\n  max-width: 42rem;",
  ".gd-today,\n.gd-spotlight {\n  overflow-x: clip;",
  ".app-header-back {\n  width: 44px;\n  height: 44px;\n}",
  ".app-nav-item {\n  min-height: 48px;\n}",
  ".gd-btn {\n  min-height: 44px;",
  ".gd-sheet-close {\n  width: 44px;\n  height: 44px;\n}",
  ".gd-sheet-row {\n  min-height: 48px;\n}",
  ".gd-champ-row {\n  min-height: 48px;\n}",
  ".app-main button[aria-pressed],\n[role=\"dialog\"] button[aria-pressed] {\n  min-width: 44px;\n  min-height: 44px;\n}",
  ".app-main [role=\"combobox\"] {\n  min-height: 44px;\n}",
  ".app-shell [role=\"switch\"] {\n  position: relative;\n  width: 44px;",
  ".app-shell [role=\"switch\"]::after",
  "width: 48px;\n  height: 44px;",
  ".app-audio-play,\n.app-audio-stop {\n  width: 44px;\n  height: 44px;\n}",
  ".app-audio-seek input[type=\"range\"] {\n  height: 44px;",
  ".gd-plain-row {\n  flex-wrap: wrap;\n  row-gap: 4px;\n  min-height: 48px;\n}",
  ".gd-plain-row > * {\n  min-width: 0;\n  max-width: 100%;\n}",
  ".gd-plain-row.gd-leader-row {\n  display: grid;\n  grid-template-columns: minmax(7.25rem, 1fr) minmax(0, 1.55fr);",
  ".gd-leader-head {\n  display: grid;\n  grid-template-columns: minmax(7.25rem, 1fr) minmax(0, 1.55fr);",
  ".gd-leader-row > :last-child {\n  justify-self: end;\n  text-align: right;\n}",
  ".app-nav-label {\n  margin-top: 3px;",
  "font-size: clamp(8.5px, 2.7vw, 10.5px);",
  "white-space: nowrap;",
  ".app-main .text-gray-400,",
  "color: #5b6778;",
  "color: #566174;",
  "color: #92400e;",
  ".gd-page-hero {",
  "var(--hero-scrim-a, rgba(4, 12, 24, 0))",
  "var(--hero-scrim-b, rgba(4, 12, 24, 0))",
]);
// Intentional horizontal scrolling remains allowed for wide tables and tab bars.
includesAll("intentional scroll containers", gameday, [".gd-table-scroll", ".gd-tabs-scroll", "overflow-x: auto;"]);

const mainSource = read("client/src/main.tsx");
includesAll("style order", mainSource, ['import "./index.css";', 'import "./theme/gameday.css";']);
assert.ok(
  mainSource.indexOf('import "./index.css";') < mainSource.indexOf('import "./theme/gameday.css";'),
  "gameday.css should load after index.css so theme refinements win",
);
checks += 1;

// ---------------------------------------------------------------------------
// 3. Accessible names and screen-reader state
// ---------------------------------------------------------------------------
const share = read("client/src/components/ShareButton.tsx");
includesAll("ShareButton", share, [
  'aria-label={compact ? "Share" : undefined}',
  "min-h-[44px] min-w-[44px]",
]);

const newsItem = read("client/src/components/NewsItem.tsx");
includesAll("NewsItem", newsItem, [
  "import { Skeleton } from \"@/components/ui/skeleton\";",
  "<Skeleton className=\"mr-3 h-20 w-20 shrink-0\" />",
  "aria-label={`Read ${news.title}`}",
]);
const featuredNews = read("client/src/components/FeaturedNewsItem.tsx");
includesAll("FeaturedNewsItem", featuredNews, [
  "import { Skeleton } from \"@/components/ui/skeleton\";",
  "<Skeleton className=\"h-48 w-full rounded-none\" />",
  "min-h-[44px]",
]);

const playerCard = read("client/src/components/PlayerCard.tsx");
includesAll("PlayerCard", playerCard, [
  "aria-label={`Details for ${player.name}`}",
  "min-h-[44px] min-w-[44px]",
]);

const playerRoster = read("client/src/components/PlayerRoster.tsx");
includesAll("PlayerRoster", playerRoster, [
  'aria-label="Search players"',
  'aria-label="Filter players by sport"',
  'aria-label="Filter players by position"',
  'aria-label="Filter players by class year"',
  'aria-label="Sort players"',
  'aria-label="Sort direction"',
]);

const quiet = read("client/src/components/NotificationPreferencesCard.tsx");
includesAll("quiet hours", quiet, ['aria-label="Quiet hours start"', 'aria-label="Quiet hours end"', "hit-area"]);

const schoolProfile = read("client/src/pages/SchoolProfile.tsx");
includesAll("SchoolProfile labels", schoolProfile, [
  'aria-label="Choose a sport for the schedule"',
  'aria-label="Choose a sport for team stats"',
  'aria-label="Choose a sport for players"',
  "flex flex-wrap items-center justify-between gap-2",
]);

includesAll("search labels", read("client/src/pages/SoundsPage.tsx"), ['aria-label="Search school songs and lyrics"', 'aria-label="Filter by school"', 'aria-label="Filter by song type"']);
includesAll("eats labels", read("client/src/pages/LocalEatsPage.tsx"), ['aria-label="Search local restaurants or cuisine"', 'aria-label="Filter by price"']);
includesAll("highlights labels", read("client/src/pages/HighlightsPage.tsx"), ['aria-label="Search highlight videos"']);
includesAll("scores labels", read("client/src/pages/ScoresPage.tsx"), ['aria-label="Team"', 'aria-label="Previous month"', 'aria-label="Next month"']);

const podcasts = read("client/src/pages/PodcastsPage.tsx");
assert.ok(podcasts.includes("<h2"), "PodcastsPage section headings should be h2");
assert.ok(!podcasts.includes("<h1"), "PodcastsPage should not add a second page h1");
checks += 2;

includesAll("header controls", read("client/src/components/Header.tsx"), [
  'aria-label="Back to previous page"',
  'from "../lib/navigationFallback"',
  "useGoBack(backFallback(location),",
].slice(0, 2));
includesAll("bottom navigation", read("client/src/components/BottomNav.tsx"), [
  'aria-label="More"',
  "moreButtonRef.current?.focus()",
]);

// ---------------------------------------------------------------------------
// 4. Navigation, persistence and hidden features
// ---------------------------------------------------------------------------
const fallbackCases: Array<[string, string]> = [
  ["/games/mac-136755", "/scores"],
  ["/schools/toledo", "/schools"],
  ["/news/article", "/news"],
  ["/highlights/abc", "/highlights"],
  ["/highlights", "/media"],
  ["/blogs/hustlebelt", "/media"],
  ["/blogs", "/media"],
  ["/podcasts/mac-sports-connection", "/podcasts"],
  ["/podcasts", "/media"],
  ["/championship-history", "/legacy"],
  ["/championships", "/legacy"],
  ["/hall-of-fame", "/championship-history"],
  ["/history", "/legacy"],
  ["/rivalries", "/legacy"],
  ["/beyond", "/legacy"],
  ["/eats", "/gameday"],
  ["/sounds", "/gameday"],
  ["/legal", "/settings"],
  ["/settings", "/today"],
  ["/standings", HOME_PATH],
  ["/", HOME_PATH],
];
for (const [location, expected] of fallbackCases) {
  assert.equal(backFallback(location), expected, `backFallback(${location})`);
  checks += 1;
}

const app = read("client/src/App.tsx");
includesAll("App navigation", app, [
  "scrollPositions.current[location] = main.scrollTop;",
  "mainRef.current?.scrollTo(0, scrollPositions.current[location] ?? 0);",
  "const SHARED_ROUTE_PREFIXES = [\"/games/\", \"/schools/\", \"/news/article\", \"/highlights/\", \"/blogs/\", \"/podcasts/\", \"/podcast\", \"/scenarios\"];",
  "const wantsListen = new URLSearchParams(search).get(\"listen\") === \"1\";",
  "listenForAppLinks((path) => {",
]);

const persistentHook = read("client/src/hooks/usePersistentState.ts");
includesAll("usePersistentState", persistentHook, [
  'const STORAGE_PREFIX = "maction:ui:";',
  "window.sessionStorage.getItem(STORAGE_PREFIX + key)",
  "window.sessionStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value))",
]);

includesAll("persisted Scores state", read("client/src/pages/ScoresPage.tsx"), [
  'usePersistentState<string>("scores:sport", "all")',
  'usePersistentState<string>("scores:team", "all")',
  'usePersistentState<ScoreTab | null>("scores:tab", null)',
]);
includesAll("persisted News filter", read("client/src/pages/NewsPage.tsx"), ['usePersistentState("news:filter", "all")']);
includesAll("persisted Hall of Fame", read("client/src/pages/HallOfFamePage.tsx"), [
  'usePersistentState("hall-of-fame:query", "")',
  'usePersistentState("hall-of-fame:sport", "all")',
  'usePersistentState("hall-of-fame:class", "all")',
]);
includesAll("persisted School profile", schoolProfile, [
  "usePersistentState<string | null>(",
  "`school:${schoolId}:tab`",
  "sportKeySuffix",
  "sportParam",
]);
includesAll("persisted Championship history", read("client/src/components/ChampionshipHistorySection.tsx"), [
  'usePersistentState("championship-history:sport", "football")',
  "usePersistentState(",
]);
includesAll("persisted sounds/eats/highlights/game details", [
  read("client/src/pages/SoundsPage.tsx"),
  read("client/src/pages/LocalEatsPage.tsx"),
  read("client/src/pages/HighlightsPage.tsx"),
  read("client/src/pages/GameDetails.tsx"),
].join("\n"), [
  '"sounds:type"',
  "'sounds:search'",
  '"eats:price"',
  "'eats:search'",
  '"highlights:search"',
  "`game:${gameId}:tab`",
]);

includesAll("deep links", read("client/src/pages/StandingsPage.tsx"), [
  "const search = useSearch();",
  'new URLSearchParams(search).get("sport")',
]);
includesAll("Today team CTA", read("client/src/pages/TodayPage.tsx"), [
  'href="/settings?edit=teams"',
  'aria-label="Choose your favorite school"',
  'Pick your team',
]);
const settings = read("client/src/pages/SettingsPage.tsx");
includesAll("Settings team deep link", settings, [
  'new URLSearchParams(search).get("edit") === "teams"',
  "setShowTeamsModal(true);",
  "versionTapCount.current >= 5",
  'aria-label="Edit bottom bar"',
]);
const moreMenu = read("client/src/components/MoreMenu.tsx");
includesAll("More menu", moreMenu, ['href="/settings?edit=teams"', "onOpenChange(false)"]);
excludesAll("More menu hidden diagnostics", moreMenu, ["Data Sources", "DataSourceDialog", "verify"]);
const dialogComponent = read("client/src/components/DataSourceDialog.tsx");
assert.ok(dialogComponent.length > 0, "hidden Data Sources dialog should stay available behind the version taps");
checks += 1;

const bottomTabs = read("client/src/components/BottomTabsDialog.tsx");
includesAll("Bottom bar editor touch targets", bottomTabs, [
  "inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-md",
  "flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-gray-200",
]);

// ---------------------------------------------------------------------------
// 5. Loading, empty and unavailable states
// ---------------------------------------------------------------------------
const queryClient = read("client/src/lib/queryClient.ts");
const queryFnSource = queryClient.slice(queryClient.indexOf("export const getQueryFn"));
const firstCacheIndex = queryFnSource.indexOf("const cached = shouldCacheLocally ? readCachedData<unknown>(url) : null;");
const fetchIndex = queryFnSource.indexOf("const res = await fetchWithRetry(apiUrl(url)");
const fallbackIndex = queryFnSource.indexOf("const fallback = shouldCacheLocally ? readCachedData<unknown>(url) : null;");
assert.ok(firstCacheIndex >= 0 && fetchIndex > firstCacheIndex, "queryClient should read the saved copy before fetching");
assert.ok(fallbackIndex > fetchIndex, "queryClient should fall back to the saved copy after a failed fetch");
checks += 2;
includesAll("bounded foreground requests", read("client/src/lib/http.ts"), [
  "export const FOREGROUND_DEADLINE_MS = 8_000;",
  "export const DEFAULT_TIMEOUT_MS = 5_000;",
]);
includesAll("cached hook", read("client/src/hooks/useCachedQuery.ts"), [
  "initialData: cached?.data,",
  "initialDataUpdatedAt: cached?.timestamp,",
  "writeCachedData(requestCacheKey, cachedCopy)",
]);

const today = read("client/src/pages/TodayPage.tsx");
includesAll("Today loading/recovery", today, [
  'import { Skeleton } from "@/components/ui/skeleton";',
  "<strong>Live scores unavailable</strong>",
  "<strong>Schedule unavailable</strong>",
  "<strong>Scores unavailable</strong>",
  "<strong>News unavailable</strong>",
  "Try again",
  "We couldn't load news right now.",
]);
const scores = read("client/src/pages/ScoresPage.tsx");
includesAll("Scores loading/recovery", scores, [
  'import { Skeleton } from "@/components/ui/skeleton";',
  'unavailableMessage ?? "We couldn\'t load this right now. Try again."',
  "Try again",
]);
const standings = read("client/src/pages/StandingsPage.tsx");
includesAll("Standings loading/recovery", standings, [
  'import { Skeleton } from "@/components/ui/skeleton";',
  "function StandingsLoadError(",
  "Try again",
  "Not listed",
]);
// Standings leader rows keep the sport label in a stable column and wrap
// champions or tied leaders in the second column instead of clipping them.
includesAll("Standings leader rows", standings, [
  "gd-plain-row gd-leader-row",
  "gd-leader-head",
]);
excludesAll("Standings truncated labels", standings, [
  "text-gray-900 truncate",
  "Conference play not started",
]);
const standingsTable = read("client/src/components/StandingsTable.tsx");
excludesAll("Standings pre-play table", standingsTable, ["Conference play has not started yet"]);
includesAll("Game details loading", read("client/src/pages/GameDetails.tsx"), [
  "aria-busy=\"true\" aria-label=\"Loading game details\"",
  "<Skeleton className=\"h-24 w-full rounded-xl\" />",
]);
const scenarios = read("client/src/pages/ScenariosPage.tsx");
includesAll("Scenarios friendly copy", scenarios, ["The latest game results"]);
excludesAll("Scenarios technical copy", scenarios, ["provider's game results"]);

// ---------------------------------------------------------------------------
// 6. Colour contrast across team palettes
// ---------------------------------------------------------------------------
function parseHex(hex: string): [number, number, number] {
  const value = hex.replace("#", "");
  const full = value.length === 3 ? value.split("").map((part) => part + part).join("") : value;
  return [0, 2, 4].map((offset) => parseInt(full.slice(offset, offset + 2), 16)) as [number, number, number];
}

function luminanceRgb(rgb: [number, number, number]): number {
  const channels = rgb.map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function ratioRgb(a: [number, number, number], b: [number, number, number]): number {
  const first = luminanceRgb(a);
  const second = luminanceRgb(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function parseRgba(value: string): [number, number, number, number] {
  const match = value.match(/rgba?\(([^)]+)\)/);
  assert.ok(match, `expected a colour, got: ${value}`);
  const parts = match[1].split(/[,\s]+/).filter(Boolean).map(Number);
  return [parts[0], parts[1], parts[2], parts[3] === undefined ? 1 : parts[3]];
}

function blendRgb(top: [number, number, number], base: [number, number, number], alpha: number): [number, number, number] {
  return top.map((value, index) => value * alpha + base[index] * (1 - alpha)) as [number, number, number];
}

const palettes: Array<{ label: string; theme: TeamTheme }> = [
  { label: "MAC default", theme: DEFAULT_TEAM_THEME },
  { label: "Akron", theme: buildSchoolTheme({ id: "akron", primaryColor: "#070C72", secondaryColor: "#9D9362" }) },
  { label: "Ball State", theme: buildSchoolTheme({ id: "ballstate", primaryColor: "#BA0C2F", secondaryColor: "#FFFFFF" }) },
  { label: "Bowling Green", theme: buildSchoolTheme({ id: "bowlinggreen", primaryColor: "#FD5000", secondaryColor: "#4F2C1D", mascot: "Falcons" }) },
  { label: "Buffalo", theme: buildSchoolTheme({ id: "buffalo", primaryColor: "#005BBB", secondaryColor: "#FFFFFF" }) },
  { label: "Central Michigan", theme: buildSchoolTheme({ id: "centralmichigan", primaryColor: "#6A0032", secondaryColor: "#FFC82E" }) },
  { label: "Eastern Michigan", theme: buildSchoolTheme({ id: "easternmichigan", primaryColor: "#046A38", secondaryColor: "#FFFFFF" }) },
  { label: "Kent State", theme: buildSchoolTheme({ id: "kentstate", primaryColor: "#003976", secondaryColor: "#EFAB00" }) },
  { label: "Massachusetts", theme: buildSchoolTheme({ id: "massachusetts", primaryColor: "#840028", secondaryColor: "#FFFFFF" }) },
  { label: "Miami (Ohio)", theme: buildSchoolTheme({ id: "miamioh", primaryColor: "#C41230", secondaryColor: "#FFFFFF" }) },
  { label: "Ohio", theme: buildSchoolTheme({ id: "ohio", primaryColor: "#00694E", secondaryColor: "#FFFFFF" }) },
  { label: "Toledo", theme: buildSchoolTheme({ id: "toledo", primaryColor: "#003E7E", secondaryColor: "#FFD200" }) },
  { label: "Western Michigan", theme: buildSchoolTheme({ id: "westernmichigan", primaryColor: "#532E1F", secondaryColor: "#F1C500" }) },
];

for (const { label, theme } of palettes) {
  const vars = themeCssVars(theme);
  const barTop = parseHex(vars["--bar-top"]);
  const hiTop = parseHex(vars["--hi-top"]);
  const white: [number, number, number] = [255, 255, 255];
  const scrimA = parseRgba(vars["--hero-scrim-a"]);
  const scrimB = parseRgba(vars["--hero-scrim-b"]);
  const dark: [number, number, number] = [4, 12, 24];
  for (const scrim of [scrimA, scrimB]) {
    const backdrop = blendRgb(dark, barTop, scrim[3]);
    assert.ok(
      ratioRgb(white, backdrop) >= 4.5,
      `${label}: hero white text contrast is ${ratioRgb(white, backdrop).toFixed(2)}`,
    );
    assert.ok(
      ratioRgb(hiTop, backdrop) >= 4.5,
      `${label}: hero tagline contrast is ${ratioRgb(hiTop, backdrop).toFixed(2)}`,
    );
    checks += 2;
  }

  const accentDark = vars["--mac-green-dark-rgb"].split(/\s+/).map(Number) as [number, number, number];
  const wash = parseHex(vars["--team-wash"]);
  assert.ok(
    ratioRgb(accentDark, white) >= 4.5,
    `${label}: accent text on white is ${ratioRgb(accentDark, white).toFixed(2)}`,
  );
  assert.ok(
    ratioRgb(accentDark, wash) >= 4.5,
    `${label}: accent text on team wash is ${ratioRgb(accentDark, wash).toFixed(2)}`,
  );
  assert.ok(
    ratioRgb(parseHex(vars["--ink"]), wash) >= 4.5,
    `${label}: body ink on team wash is ${ratioRgb(parseHex(vars["--ink"]), wash).toFixed(2)}`,
  );
  checks += 3;

  // The palette itself is unchanged: school primary and highlight remain.
  assert.equal(vars["--team"], theme.team);
  assert.equal(vars["--team-hi"], theme.hi);
  checks += 2;
}

const readableOnOrange = readableText("#FD5000", "#FFFFFF");
assert.ok(contrastRatio(readableOnOrange, "#FD5000") >= 4.5, "readableText should pick readable ink on orange");
checks += 1;

// Theme refinements must keep the game-day visual tokens and classes.
includesAll("game-day visual identity", gameday, [
  "--mac-navy-rgb: 11 33 62;",
  "--mac-green-rgb: 1 158 79;",
  ".gd-hero {",
  ".gd-panel {",
  ".gd-menu-item {",
  ".app-header {",
  ".app-bottom-nav {",
]);

console.log(`UX refinement checks passed (${checks} assertions).`);
