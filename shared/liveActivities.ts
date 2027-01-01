import type { Game } from "./schema";

/**
 * Live Activity payloads shared by the server, the website bridge and the
 * native apps. Every field comes from a verified game record. A missing score
 * stays null; it is never replaced with zero.
 */

export const LIVE_ACTIVITY_PLATFORMS = ["ios", "android"] as const;
export type LiveActivityPlatform = (typeof LIVE_ACTIVITY_PLATFORMS)[number];

/** Sports with a score feed that can drive live updates. */
export const LIVE_ACTIVITY_SPORTS = [
  "football",
  "mbball",
  "wbball",
  "baseball",
  "softball",
  "wsoc",
  "wvball",
  "fhockey",
  "wlax",
] as const;

export type LiveActivitySport = (typeof LIVE_ACTIVITY_SPORTS)[number];

export function isLiveActivitySport(sportId: string | undefined): boolean {
  return (LIVE_ACTIVITY_SPORTS as readonly string[]).includes((sportId ?? "").toLowerCase());
}

const SPORT_LABELS: Record<string, string> = {
  football: "Football",
  mbball: "Men's Basketball",
  wbball: "Women's Basketball",
  baseball: "Baseball",
  softball: "Softball",
  wsoc: "Soccer",
  wvball: "Volleyball",
  fhockey: "Field Hockey",
  wlax: "Lacrosse",
};

export function liveActivitySportLabel(sportId: string | undefined): string {
  const id = (sportId ?? "").toLowerCase();
  return SPORT_LABELS[id] ?? (id ? id.charAt(0).toUpperCase() + id.slice(1) : "MAC Sports");
}

/**
 * The complete state shown on a lock screen or ongoing notification. The field
 * names match the iOS ContentState struct exactly, because APNs sends this
 * object as `aps.content-state`.
 */
export interface LiveActivityContentState {
  gameId: string;
  sportId: string;
  sportLabel: string;
  awayTeam: string;
  homeTeam: string;
  awayLogo?: string;
  homeLogo?: string;
  /** Bundled iOS widget logo asset key for MAC schools (for example "toledo"). */
  awayLogoKey?: string;
  homeLogoKey?: string;
  awayScore?: number;
  homeScore?: number;
  status: Game["status"];
  statusLabel: string;
  periodLabel: string;
  clock?: string;
  overtime: boolean;
  situation?: string;
  stale: boolean;
  /** Epoch milliseconds of the last verified source update. */
  updatedAt: number;
  /** The widget marks the score as delayed after this many ms without a newer push. */
  staleAfterMs: number;
  source?: string;
}

export interface LiveActivityStartRequest {
  platform: LiveActivityPlatform;
  gameId: string;
  /** Client-generated UUID that identifies this activity on the device. */
  activityId: string;
  /**
   * Optional installation-scoped credential (32 random bytes, base64url).
   * 2.1.1+ clients create it and send it on start, token, status and stop
   * requests. Legacy clients omit it; their rows stay accessible by activity
   * id only, so existing beta installs keep working.
   */
  activitySecret?: string;
  /** One-way installation key derived from the device secret (64 hex chars). */
  installationId?: string;
}

export interface LiveActivityStartResponse {
  ok: true;
  activityId: string;
  state: LiveActivityContentState;
  pushConfigured: boolean;
}

export interface LiveActivityTokenRequest {
  token: string;
  activitySecret?: string;
}

/** Header that carries the installation-scoped activity credential. */
export const LIVE_ACTIVITY_SECRET_HEADER = "x-live-activity-secret";

/** Custom URL scheme the iOS Live Activity widget opens in the app. */
export const LIVE_ACTIVITY_LINK_SCHEME = "mobilemaction";

/**
 * Game-specific deep link that the iOS Lock Screen and Dynamic Island open when
 * tapped. The app registers this scheme in Info.plist and LiveActivityPlugin
 * turns it into /games/<id> for the Game Details screen.
 */
export function liveActivityGameLink(gameId: string): string | null {
  const clean = gameId.trim();
  if (!clean || clean.length > 128) return null;
  return `${LIVE_ACTIVITY_LINK_SCHEME}://games/${encodeURIComponent(clean)}`;
}

/** True for a client-generated Live Activity credential. */
export function isValidLiveActivitySecret(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= 24 &&
    value.length <= 128 &&
    /^[A-Za-z0-9_-]+$/.test(value)
  );
}

export interface LiveActivityClientRecord {
  activityId: string;
  gameId: string;
  platform: LiveActivityPlatform;
  startedAt: string;
  /** Installation-scoped credential for this activity; absent on legacy records. */
  activitySecret?: string;
}

/**
 * Teams with logo images bundled in the iOS Live Activity widget. The list is
 * generated from public/school-logos and includes every MAC school, affiliate
 * and opponent in the local logo library. A team outside this list shows a
 * clean monogram instead.
 */
export const LIVE_ACTIVITY_TEAM_LOGO_KEYS = [
  "airforce",
  "akron",
  "alabama",
  "appstate",
  "aquinas",
  "arizona",
  "arizonastate",
  "arkansas",
  "arkansasstate",
  "army",
  "auburn",
  "augusta",
  "ballstate",
  "baylor",
  "bellarmine",
  "bloomsburg",
  "boisestate",
  "bowlinggreen",
  "bryantstrattonoh",
  "buffalo",
  "byu",
  "california",
  "canisius",
  "centralmichigan",
  "cincinnati",
  "clarion",
  "clemson",
  "clevelandstate",
  "coastalcarolina",
  "colorado",
  "coloradostate",
  "connecticut",
  "davenport",
  "dayton",
  "delaware",
  "detroitmercy",
  "drake",
  "duke",
  "eastcarolina",
  "easternmichigan",
  "eastwest",
  "edinboro",
  "evansville",
  "fau",
  "fiu",
  "florida",
  "floridastate",
  "fresnostate",
  "georgemason",
  "georgia",
  "georgiasouthern",
  "georgiastate",
  "georgiatech",
  "gracechristian",
  "hawaii",
  "highpoint",
  "houston",
  "illinois",
  "indiana",
  "indianawesleyan",
  "iowa",
  "iowastate",
  "jacksonvillestate",
  "jmu",
  "kansas",
  "kansasstate",
  "kentstate",
  "kentucky",
  "liberty",
  "lockhaven",
  "louisiana",
  "louisianamonroe",
  "louisianatech",
  "louisville",
  "lsu",
  "marshall",
  "maryland",
  "maryvillemo",
  "massachusetts",
  "memphis",
  "miami",
  "miamioh",
  "michigan",
  "michiganstate",
  "middletennessee",
  "minnesota",
  "mississippistate",
  "missouri",
  "navy",
  "ncstate",
  "nevada",
  "newmexico",
  "newmexicostate",
  "northcarolina",
  "northerniowa",
  "northernkentucky",
  "northernkentuckyuniversity",
  "northtexas",
  "northwestern",
  "notredame",
  "ohio",
  "ohiostate",
  "oklahoma",
  "oklahomastate",
  "olddominion",
  "olemiss",
  "omaha",
  "oregon",
  "oregonstate",
  "pennstate",
  "pitt",
  "purdue",
  "rice",
  "rider",
  "robertmorris",
  "rutgers",
  "sacramentostate",
  "samhouston",
  "sandiegostate",
  "sanjosestate",
  "siuedwardsville",
  "smu",
  "southalabama",
  "southcarolina",
  "southernillinois",
  "southernmiss",
  "stanford",
  "syracuse",
  "tcu",
  "temple",
  "tennessee",
  "texas",
  "texasam",
  "texasstate",
  "texastech",
  "texaswomans",
  "toledo",
  "tulane",
  "tulsa",
  "uab",
  "ucf",
  "ucla",
  "uic",
  "umdearborn",
  "unlv",
  "usc",
  "usf",
  "utah",
  "utahstate",
  "utep",
  "utsa",
  "valparaiso",
  "valparaisobeacons",
  "vanderbilt",
  "virginia",
  "virginiatech",
  "wakeforest",
  "washington",
  "washingtonstate",
  "waynestate",
  "westernkentucky",
  "westernmichigan",
  "westvirginia",
  "wilberforce",
  "wisconsin",
  "wyoming",
  "xavierla",
  "youngstownstate",
] as const;

export type LiveActivityTeamLogoKey = (typeof LIVE_ACTIVITY_TEAM_LOGO_KEYS)[number];

const TEAM_LOGO_KEY_SET = new Set<string>(LIVE_ACTIVITY_TEAM_LOGO_KEYS);

// Normalized school name or id forms that map to one of the bundled logos.
// Mascots alone are left out because many schools share them.
const TEAM_LOGO_KEY_ALIASES: Record<string, LiveActivityTeamLogoKey> = {
  appalachianstate: "appstate",
  bgsu: "bowlinggreen",
  bowlinggreenstate: "bowlinggreen",
  centralflorida: "ucf",
  centralmich: "centralmichigan",
  cmu: "centralmichigan",
  easternmich: "easternmichigan",
  emu: "easternmichigan",
  illinoischicago: "uic",
  jamesmadison: "jmu",
  miamiuniversity: "miamioh",
  miamiohio: "miamioh",
  miamiredhawks: "miamioh",
  miamiflorida: "miami",
  miamihurricanes: "miami",
  michiganstateuniversity: "michiganstate",
  pittsburgh: "pitt",
  siue: "siuedwardsville",
  southernmethodist: "smu",
  southflorida: "usf",
  texaschristian: "tcu",
  umass: "massachusetts",
  umassamherst: "massachusetts",
  westernmich: "westernmichigan",
  wmu: "westernmichigan",
  youngstown: "youngstownstate",
};

export function normalizeLiveActivityTeam(value: string | undefined): string {
  return (value ?? "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "");
}

/**
 * The bundled widget logo key for a team, using the school id first and then
 * its name forms. Returns undefined for schools without a bundled logo.
 */
export function liveActivityTeamLogoKey(
  teamId?: string,
  ...teamNames: Array<string | undefined>
): LiveActivityTeamLogoKey | undefined {
  for (const value of [teamId, ...teamNames]) {
    const normalized = normalizeLiveActivityTeam(value);
    if (!normalized) continue;
    const candidates = [normalized];
    // "Ball St" and "Kent St" match the same school as "Ball State".
    if (normalized.length > 3 && normalized.endsWith("st")) {
      candidates.push(`${normalized}ate`);
    }
    for (const candidate of candidates) {
      if (TEAM_LOGO_KEY_SET.has(candidate)) return candidate as LiveActivityTeamLogoKey;
      const alias = TEAM_LOGO_KEY_ALIASES[candidate];
      if (alias) return alias;
    }
  }
  return undefined;
}

const OVERTIME_LABELS: Record<string, { normal: number; overtimeUnit: string }> = {
  football: { normal: 4, overtimeUnit: "OT" },
  mbball: { normal: 2, overtimeUnit: "OT" },
  wbball: { normal: 4, overtimeUnit: "OT" },
  baseball: { normal: 7, overtimeUnit: "Extra innings" },
  softball: { normal: 7, overtimeUnit: "Extra innings" },
  wsoc: { normal: 2, overtimeUnit: "OT" },
  fhockey: { normal: 2, overtimeUnit: "OT" },
  wlax: { normal: 4, overtimeUnit: "OT" },
  wvball: { normal: 5, overtimeUnit: "Set" },
};

function ordinal(value: number): string {
  const suffix =
    value % 100 >= 11 && value % 100 <= 13
      ? "th"
      : value % 10 === 1
        ? "st"
        : value % 10 === 2
          ? "nd"
          : value % 10 === 3
            ? "rd"
            : "th";
  return `${value}${suffix}`;
}

export interface PeriodInfo {
  label: string;
  overtime: boolean;
  clock?: string;
}

/**
 * Sport-aware period label with overtime indicators. A game's own detail
 * string wins when it is present (for example "Top 7th").
 */
export function liveActivityPeriodInfo(game: Game): PeriodInfo {
  const sport = (game.sportId || "").toLowerCase();
  const detail = (game.periodDetail || "").trim();
  const clock = game.status === "live" && game.clock && game.clock !== "0:00" ? game.clock : undefined;
  if (game.status === "final") {
    const period = Number(game.period);
    const rules = OVERTIME_LABELS[sport];
    const overtime = Boolean(rules && Number.isFinite(period) && period > rules.normal);
    return { label: "Final", overtime, clock: undefined };
  }
  if (game.status !== "live") {
    return { label: game.statusDetail || statusText(game.status), overtime: false, clock: undefined };
  }
  const period = Number(game.period);
  const hasPeriod = Number.isFinite(period) && period > 0;
  const rules = OVERTIME_LABELS[sport];
  const overtime = Boolean(rules && hasPeriod && period > rules.normal);

  if (sport === "baseball" || sport === "softball") {
    if (!hasPeriod) return { label: detail || "Live", overtime: false, clock };
    const half = detail.toLowerCase();
    const side = half.includes("top") ? "Top " : half.includes("bot") ? "Bottom " : "";
    const label = overtime
      ? `${side || ""}${ordinal(period)} (Extra innings)`
      : side
        ? `${side}${ordinal(period)}`
        : `${ordinal(period)} Inning`;
    return { label, overtime, clock };
  }
  if (sport === "football") {
    if (!hasPeriod) return { label: detail || "Live", overtime: false, clock };
    if (overtime) {
      const count = period - (rules?.normal ?? 4);
      return { label: count <= 1 ? "OT" : `${count}OT`, overtime: true, clock };
    }
    return { label: `${ordinal(period)} Quarter`, overtime: false, clock };
  }
  if (sport === "mbball") {
    if (!hasPeriod) return { label: detail || "Live", overtime: false, clock };
    if (period <= 2) return { label: `${ordinal(period)} Half`, overtime: false, clock };
    const count = period - 2;
    return { label: count <= 1 ? "OT" : `${count}OT`, overtime: true, clock };
  }
  if (sport === "wbball" || sport === "wlax") {
    if (!hasPeriod) return { label: detail || "Live", overtime: false, clock };
    const normal = rules?.normal ?? 4;
    if (period > normal) {
      const count = period - normal;
      return { label: count <= 1 ? "OT" : `${count}OT`, overtime: true, clock };
    }
    return { label: `${ordinal(period)} Quarter`, overtime: false, clock };
  }
  if (sport === "wsoc" || sport === "fhockey") {
    if (!hasPeriod) return { label: detail || "Live", overtime: false, clock };
    if (period <= 2) return { label: `${ordinal(period)} Half`, overtime: false, clock };
    return { label: "OT", overtime: true, clock };
  }
  if (sport === "wvball") {
    if (!hasPeriod) return { label: detail || "Live", overtime: false, clock };
    return { label: `Set ${period}`, overtime: false, clock };
  }
  return {
    label: detail || (hasPeriod ? `Period ${period}` : "Live"),
    overtime,
    clock,
  };
}

function statusText(status: Game["status"]): string {
  switch (status) {
    case "scheduled":
      return "Scheduled";
    case "live":
      return "Live";
    case "final":
      return "Final";
    case "postponed":
      return "Postponed";
    case "cancelled":
      return "Canceled";
    case "delayed":
      return "Delayed";
    case "suspended":
      return "Suspended";
    default:
      return String(status);
  }
}

export function liveActivityStatusLabel(game: Game): string {
  if (game.status === "live") return "Live";
  if (game.status === "final") return "Final";
  if (game.statusDetail && ["postponed", "cancelled", "delayed", "suspended"].includes(game.status)) {
    return game.statusDetail;
  }
  return statusText(game.status);
}

export function isLiveActivityFinished(status: Game["status"]): boolean {
  return status === "final" || status === "cancelled" || status === "postponed";
}

/** True while a game can still produce a meaningful live update. */
export function isLiveActivityActive(game: Game): boolean {
  return !isLiveActivityFinished(game.status);
}

/**
 * Build the compact content state from a verified game record. Scores are
 * shown only for live or final games; before play, missing scores stay null.
 */
export function toLiveActivityContentState(
  game: Game,
  now: number = Date.now(),
): LiveActivityContentState {
  const period = liveActivityPeriodInfo(game);
  const hasScores = game.status === "live" || game.status === "final";
  const awayScore = hasScores ? (game.awayTeamScore ?? game.awayScore ?? undefined) : undefined;
  const homeScore = hasScores ? (game.homeTeamScore ?? game.homeScore ?? undefined) : undefined;
  const state: LiveActivityContentState = {
    gameId: game.id,
    sportId: game.sportId,
    sportLabel: liveActivitySportLabel(game.sportId),
    awayTeam:
      (game.awayTeamName ?? game.awayTeam ?? game.awayTeamSchoolName ?? "Away").trim() || "Away",
    homeTeam:
      (game.homeTeamName ?? game.homeTeam ?? game.homeTeamSchoolName ?? "Home").trim() || "Home",
    status: game.status,
    statusLabel: liveActivityStatusLabel(game),
    periodLabel: period.label,
    overtime: period.overtime,
    stale: Boolean(game.stale),
    updatedAt: parseUpdatedAt(game.lastUpdated, now),
    staleAfterMs: game.status === "live" ? 2 * 60 * 1000 : 60 * 60 * 1000,
  };
  if (game.awayTeamLogo) state.awayLogo = game.awayTeamLogo;
  if (game.homeTeamLogo) state.homeLogo = game.homeTeamLogo;
  const awayLogoKey = liveActivityTeamLogoKey(
    game.awayTeamId,
    game.awayTeamName,
    game.awayTeam,
    game.awayTeamSchoolName,
  );
  if (awayLogoKey) state.awayLogoKey = awayLogoKey;
  const homeLogoKey = liveActivityTeamLogoKey(
    game.homeTeamId,
    game.homeTeamName,
    game.homeTeam,
    game.homeTeamSchoolName,
  );
  if (homeLogoKey) state.homeLogoKey = homeLogoKey;
  if (typeof awayScore === "number" && Number.isFinite(awayScore)) state.awayScore = awayScore;
  if (typeof homeScore === "number" && Number.isFinite(homeScore)) state.homeScore = homeScore;
  if (period.clock) state.clock = period.clock;
  if (game.situation) state.situation = game.situation;
  if (game.dataSource) state.source = game.dataSource;
  return state;
}

function parseUpdatedAt(value: string | undefined, fallback: number): number {
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Values that matter to a viewer. Used to skip pushes for changes that do not
 * alter the lock screen (for example a provider timestamp bump alone).
 */
export function liveActivitySignature(state: LiveActivityContentState): string {
  return JSON.stringify([
    state.awayScore ?? null,
    state.homeScore ?? null,
    state.status,
    state.statusLabel,
    state.periodLabel,
    state.clock ?? null,
    state.overtime,
    state.situation ?? null,
    state.stale,
    state.awayTeam,
    state.homeTeam,
    state.awayLogo ?? null,
    state.homeLogo ?? null,
    state.awayLogoKey ?? null,
    state.homeLogoKey ?? null,
  ]);
}

export const LIVE_ACTIVITY_UPDATE_EVENT = "update";
export const LIVE_ACTIVITY_END_EVENT = "end";
export type LiveActivityPushEvent = typeof LIVE_ACTIVITY_UPDATE_EVENT | typeof LIVE_ACTIVITY_END_EVENT;

/**
 * APNs payload for a Live Activity update or end. The topic and push type are
 * set by the APNs sender, not in the JSON body.
 */
export function buildLiveActivityApnsPayload(
  state: LiveActivityContentState,
  event: LiveActivityPushEvent,
  now: number = Date.now(),
): Record<string, unknown> {
  const aps: Record<string, unknown> = {
    timestamp: Math.floor(now / 1000),
    event,
    "content-state": state,
    "stale-date": Math.floor((now + (event === LIVE_ACTIVITY_END_EVENT ? 60_000 : state.staleAfterMs)) / 1000),
  };
  if (event === LIVE_ACTIVITY_END_EVENT) {
    aps["dismissal-date"] = Math.floor((now + 4 * 60 * 60 * 1000) / 1000);
    // The Lock Screen shows the final state before the activity is dismissed.
    aps.alert = {
      title: `${state.awayTeam} at ${state.homeTeam} — ${state.statusLabel}`,
      body:
        state.awayScore != null && state.homeScore != null
          ? `${state.awayTeam} ${state.awayScore}, ${state.homeTeam} ${state.homeScore}`
          : "Live tracking has ended.",
    };
  }
  return { aps };
}

/** FCM data message for the Android ongoing live notification. */
export function buildLiveActivityFcmData(
  state: LiveActivityContentState,
  event: LiveActivityPushEvent,
  activityId: string,
): Record<string, string> {
  return {
    mobileMactionType: "live_activity",
    event,
    activityId,
    state: JSON.stringify(state),
  };
}

/** A client can track a bounded number of games at once. */
export const MAX_LIVE_ACTIVITIES_PER_DEVICE = 5;
export const MAX_LIVE_ACTIVITIES_PER_GAME = 5000;
export const LIVE_ACTIVITY_IDLE_END_MS = 12 * 60 * 60 * 1000;

export function isValidLiveActivityId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= 8 &&
    value.length <= 128 &&
    /^[A-Za-z0-9._:-]+$/.test(value)
  );
}
