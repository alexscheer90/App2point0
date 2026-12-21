/**
 * Shared game matching used by the server score feeds and the app screens.
 *
 * Different feeds spell opponents in different ways and use different ids. A
 * single match rule keeps games from showing twice and helps a MAC calendar
 * game find its ESPN or NCAA copy.
 */

export interface MatchableGame {
  id: string;
  sportId?: string;
  homeTeamId?: string;
  awayTeamId?: string;
  homeTeamName?: string;
  homeTeam?: string;
  awayTeamName?: string;
  awayTeam?: string;
  homeTeamSchoolName?: string;
  awayTeamSchoolName?: string;
  startTime?: string;
  scheduledTime?: string;
  status?: string;
  dataSource?: string;
  lastUpdated?: string;
  stale?: boolean;
  statusDetail?: string;
  clock?: string;
  period?: number | string;
  periodDetail?: string;
  situation?: string;
  possession?: "home" | "away" | null;
  homeTimeouts?: number | null;
  awayTimeouts?: number | null;
  homeTeamScore?: number | null;
  awayTeamScore?: number | null;
  homeScore?: number | null;
  awayScore?: number | null;
  links?: Record<string, string | undefined>;
}

export interface GameMatchOptions {
  /** How far apart two start times may be and still describe the same game. */
  maxHours?: number;
}

const SOURCE_RANK: Record<string, number> = {
  espn: 4,
  ncaa: 3,
  sidearm: 2,
  mac: 1,
};

const STATUS_RANK: Record<string, number> = {
  final: 6,
  live: 5,
  suspended: 4,
  delayed: 3,
  postponed: 3,
  cancelled: 3,
  scheduled: 2,
};

const SPORT_ALIASES: Record<string, string> = {
  football: "football",
  mbball: "mens-basketball",
  mensbasketball: "mens-basketball",
  "mens-basketball": "mens-basketball",
  basketball: "mens-basketball",
  wbball: "womens-basketball",
  womensbasketball: "womens-basketball",
  "womens-basketball": "womens-basketball",
  baseball: "baseball",
  softball: "softball",
  msoccer: "mens-soccer",
  menssoccer: "mens-soccer",
  "mens-soccer": "mens-soccer",
  wsoccer: "womens-soccer",
  womenssoccer: "womens-soccer",
  "womens-soccer": "womens-soccer",
  soccer: "womens-soccer",
  volleyball: "volleyball",
  wvball: "volleyball",
  womensvolleyball: "volleyball",
  "womens-volleyball": "volleyball",
  fhockey: "field-hockey",
  fieldhockey: "field-hockey",
  "field-hockey": "field-hockey",
  wlax: "womens-lacrosse",
  lacrosse: "womens-lacrosse",
  mlacrosse: "mens-lacrosse",
  "mens-lacrosse": "mens-lacrosse",
  "womens-lacrosse": "womens-lacrosse",
  wrestling: "wrestling",
  gym: "gymnastics",
  gymnastics: "gymnastics",
  mswim: "mens-swimming",
  wswim: "womens-swimming",
  swimming: "swimming",
  mten: "mens-tennis",
  wten: "womens-tennis",
  mtennis: "mens-tennis",
  wtennis: "womens-tennis",
  tennis: "tennis",
  mgolf: "mens-golf",
  wgolf: "womens-golf",
  golf: "golf",
  track: "track",
  crosscountry: "cross-country",
  "cross-country": "cross-country",
  xc: "cross-country",
};

const TEAM_ALIASES: Record<string, string> = {
  umass: "massachusetts",
  umassamherst: "massachusettsamherst",
  miaoh: "miami",
  miamioh: "miami",
  miamiuniversity: "miami",
  ballst: "ballstate",
  kentst: "kentstate",
  centmich: "centralmichigan",
  eastmich: "easternmichigan",
  westmich: "westernmichigan",
  bgsu: "bowlinggreen",
  cmu: "centralmichigan",
  emu: "easternmichigan",
  wmu: "westernmichigan",
  niu: "northernillinois",
  ksu: "kentstate",
  sacstate: "sacramentostate",
  iuindy: "iuindianapolis",
  iuindianapolis: "iuindianapolis",
  siue: "siuedwardsville",
  siuedwardsville: "siuedwardsville",
  uic: "illinoischicago",
  illinoischicago: "illinoischicago",
  appstate: "appalachianstate",
  jmu: "jamesmadison",
  indy: "indianapolis",
  usc: "southerncalifornia",
  usctrojans: "southerncalifornia",
};

const GENERIC_TEAM_WORDS = new Set([
  "the",
  "of",
  "at",
  "and",
  "a",
  "an",
  "university",
  "college",
  "univ",
]);

// Branch and direction words mark a different school when they are extra words
// on one side: Purdue vs Purdue Fort Wayne, Central Michigan vs Michigan, etc.
const BRANCH_WORDS = new Set([
  "state",
  "fort",
  "wayne",
  "central",
  "eastern",
  "western",
  "northern",
  "southern",
  "north",
  "south",
  "east",
  "west",
  "international",
  "tech",
  "polytechnic",
  "campus",
  "extension",
  "online",
  "global",
  "medical",
  "law",
  "school",
  "branch",
  "regional",
  "main",
  "agricultural",
  "mechanical",
  "indianapolis",
  "edwardsville",
  "carbondale",
]);

function rawTeamTokens(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['\u2019.]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .filter((word) => !GENERIC_TEAM_WORDS.has(word));
}

/** Lower-case letters and digits only, with common school aliases unified. */
export function normalizeTeamKey(value: string | null | undefined): string {
  if (!value) return "";
  const tokens = rawTeamTokens(value).map((word) => TEAM_ALIASES[word] ?? word);
  let key = tokens.join("");
  if (!key) key = value.toLowerCase().replace(/[^a-z0-9]/g, "");
  return TEAM_ALIASES[key] ?? key;
}

function teamNamesMatch(leftName?: string, rightName?: string): boolean {
  if (!leftName || !rightName) return false;
  const left = normalizeTeamKey(leftName);
  const right = normalizeTeamKey(rightName);
  if (!left || !right) return false;
  if (left === right) return true;
  // A short name must not fold into a different school (Ohio vs Ohio State,
  // Miami of Ohio vs Miami of Florida, etc.).
  if ((left === "ohio" && right.startsWith("ohiostate")) || (right === "ohio" && left.startsWith("ohiostate"))) {
    return false;
  }
  if (
    (left === "miami" && (right.startsWith("miamifl") || right.startsWith("miamiflorida"))) ||
    (right === "miami" && (left.startsWith("miamifl") || left.startsWith("miamiflorida")))
  ) {
    return false;
  }
  const shorter = Math.min(left.length, right.length);
  if (shorter < 4) return false;
  if (!left.includes(right) && !right.includes(left)) return false;

  // One name can add a mascot ("Purdue Boilermakers", "USC Trojans") and still
  // be the same school. Extra branch or direction words mean a different school.
  const leftIsLonger = left.length >= right.length;
  const longerName = leftIsLonger ? leftName : rightName;
  const shorterName = leftIsLonger ? rightName : leftName;
  const longerTokens = rawTeamTokens(longerName);
  const shorterTokens = rawTeamTokens(shorterName);
  const shorterExpanded = shorterTokens.map((word) => TEAM_ALIASES[word] ?? word);
  const extras = longerTokens.filter((word) => {
    const expanded = TEAM_ALIASES[word] ?? word;
    return (
      !shorterTokens.includes(word) &&
      !shorterExpanded.includes(expanded) &&
      !shorterExpanded.some((shorterWord) => shorterWord.includes(expanded) || expanded.includes(shorterWord))
    );
  });
  if (extras.some((word) => BRANCH_WORDS.has(word))) return false;
  return true;
}

function cleanTeamId(value?: string | null): string {
  const id = (value ?? "").trim().toLowerCase();
  if (!id || id === "non-mac") return "";
  return id.replace(/^unknown-/, "");
}

/**
 * True when two team descriptions are likely the same school.
 * A shared real id is enough. Otherwise the names are compared, because a
 * calendar game and an ESPN game use different ids for non-MAC opponents.
 */
export function teamsLikelySame(
  leftId?: string | null,
  leftName?: string | null,
  rightId?: string | null,
  rightName?: string | null,
): boolean {
  const aId = cleanTeamId(leftId);
  const bId = cleanTeamId(rightId);
  if (aId && bId && aId === bId) return true;
  if (teamNamesMatch(leftName ?? undefined, rightName ?? undefined)) return true;
  if (aId && bId && !leftName && !rightName) {
    return teamNamesMatch(aId, bId);
  }
  return false;
}

export function gameSportFamily(sportId?: string | null): string {
  const raw = (sportId ?? "").toLowerCase().trim();
  if (!raw) return "";
  if (SPORT_ALIASES[raw]) return SPORT_ALIASES[raw];
  if (raw.includes("football")) return "football";
  if (raw.includes("softball")) return "softball";
  if (raw.includes("baseball")) return "baseball";
  if (raw.includes("basketball")) {
    return raw.startsWith("w") || raw.includes("women") ? "womens-basketball" : "mens-basketball";
  }
  if (raw.includes("soccer")) return raw.startsWith("m") || raw.includes("men") ? "mens-soccer" : "womens-soccer";
  if (raw.includes("volleyball")) return "volleyball";
  if (raw.includes("field") && raw.includes("hockey")) return "field-hockey";
  if (raw.includes("lacrosse")) return raw.startsWith("m") || raw.includes("men") ? "mens-lacrosse" : "womens-lacrosse";
  if (raw.includes("wrestling")) return "wrestling";
  if (raw.includes("gym")) return "gymnastics";
  if (raw.includes("swim")) return raw.startsWith("m") || raw.includes("men") ? "mens-swimming" : "womens-swimming";
  if (raw.includes("tennis")) return raw.startsWith("m") || raw.includes("men") ? "mens-tennis" : "womens-tennis";
  if (raw.includes("golf")) return raw.startsWith("m") || raw.includes("men") ? "mens-golf" : "womens-golf";
  if (raw.includes("track")) return "track";
  if (raw.includes("cross") || raw === "xc") return "cross-country";
  return raw;
}

function timeValue(game: MatchableGame): number | null {
  const raw = game.startTime || game.scheduledTime;
  if (!raw) return null;
  const value = Date.parse(raw);
  return Number.isFinite(value) ? value : null;
}

function dayKey(game: MatchableGame): string {
  const raw = game.startTime || game.scheduledTime;
  if (!raw) return "";
  const time = Date.parse(raw);
  if (Number.isFinite(time)) return new Date(time).toISOString().slice(0, 10);
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  return match ? match[1] : "";
}

function sideNames(game: MatchableGame) {
  return {
    homeId: game.homeTeamId,
    homeName: game.homeTeamName ?? game.homeTeam ?? game.homeTeamSchoolName,
    awayId: game.awayTeamId,
    awayName: game.awayTeamName ?? game.awayTeam ?? game.awayTeamSchoolName,
  };
}

/** True when two records describe the same game between the same teams. */
export function gamesDescribeSameEvent(
  left: MatchableGame,
  right: MatchableGame,
  options: GameMatchOptions = {},
): boolean {
  if (left.id && right.id && left.id === right.id) return true;

  const leftFamily = gameSportFamily(left.sportId);
  const rightFamily = gameSportFamily(right.sportId);
  if (leftFamily && rightFamily && leftFamily !== rightFamily) return false;

  const a = sideNames(left);
  const b = sideNames(right);
  const straight =
    teamsLikelySame(a.homeId, a.homeName, b.homeId, b.homeName) &&
    teamsLikelySame(a.awayId, a.awayName, b.awayId, b.awayName);
  const swapped =
    teamsLikelySame(a.homeId, a.homeName, b.awayId, b.awayName) &&
    teamsLikelySame(a.awayId, a.awayName, b.homeId, b.homeName);
  if (!straight && !swapped) return false;

  const leftTime = timeValue(left);
  const rightTime = timeValue(right);
  if (leftTime !== null && rightTime !== null) {
    const maxHours = options.maxHours ?? 1.5;
    return Math.abs(leftTime - rightTime) <= maxHours * 60 * 60 * 1000;
  }
  const leftDay = dayKey(left);
  const rightDay = dayKey(right);
  if (leftDay && rightDay) return leftDay === rightDay;
  return true;
}

export function hasVerifiedScore(game: MatchableGame): boolean {
  const away = game.awayTeamScore ?? game.awayScore;
  const home = game.homeTeamScore ?? game.homeScore;
  return typeof away === "number" && typeof home === "number";
}

function preference(game: MatchableGame): number {
  const source = SOURCE_RANK[(game.dataSource || "").toLowerCase()] ?? 0;
  const status = STATUS_RANK[(game.status || "").toLowerCase()] ?? 0;
  const scores = hasVerifiedScore(game) ? 8 : 0;
  const updated = game.lastUpdated ? 1 : 0;
  const stalePenalty = game.stale === true ? -100_000 : 0;
  return stalePenalty + source * 1000 + status * 100 + scores + updated;
}

/** Keep the stronger values from two copies of the same game. */
export function mergeGameRecords<T extends MatchableGame>(preferred: T, other: Partial<T>): T {
  const merged = { ...preferred } as T;
  const mergedRecord = merged as unknown as Record<string, unknown>;
  const record = other as Record<string, unknown>;
  for (const [key, value] of Object.entries(record)) {
    if (value === undefined || value === null || value === "") continue;
    const current = mergedRecord[key];
    if (current === undefined || current === null || current === "") {
      mergedRecord[key] = value;
    }
  }

  const links: Record<string, string> = {};
  for (const source of [preferred.links, other.links]) {
    for (const [key, value] of Object.entries(source ?? {})) {
      if (typeof value === "string" && value.trim()) links[key] = value;
    }
  }
  if (Object.keys(links).length > 0) mergedRecord.links = links;

  // Keep real scores from either copy when the preferred copy has none.
  for (const [scoreKey, fallbackKey] of [
    ["homeTeamScore", "homeScore"],
    ["awayTeamScore", "awayScore"],
    ["homeScore", "homeTeamScore"],
    ["awayScore", "awayTeamScore"],
  ] as const) {
    if (typeof mergedRecord[scoreKey] !== "number" && typeof record[scoreKey] === "number") {
      mergedRecord[scoreKey] = record[scoreKey];
    }
    if (typeof mergedRecord[scoreKey] !== "number" && typeof mergedRecord[fallbackKey] === "number") {
      mergedRecord[scoreKey] = mergedRecord[fallbackKey];
    }
  }

  return merged;
}

/**
 * Remove duplicate games from a list. The copy with the better source, status
 * and score data wins, but missing values from the other copy fill the gaps.
 */
export function dedupeGames<T extends MatchableGame>(games: T[], options: GameMatchOptions = {}): T[] {
  const unique: T[] = [];
  for (const game of games) {
    if (!game || !game.id) continue;
    const index = unique.findIndex((existing) => gamesDescribeSameEvent(existing, game, options));
    if (index === -1) {
      unique.push(mergeGameRecords(game, {} as Partial<T>));
      continue;
    }
    const existing = unique[index];
    const [preferred, other] =
      preference(game) > preference(existing) ? [game, existing] : [existing, game];
    unique[index] = mergeGameRecords(preferred, other);
  }
  return unique;
}

/**
 * Keep final games that were already verified when a live feed drops them.
 * Fresh data wins for every game it still lists.
 */
export function mergeVerifiedFinals<T extends MatchableGame>(
  fresh: T[],
  previous: T[],
  options: GameMatchOptions = {},
): T[] {
  const dedupedFresh = dedupeGames(fresh, options);
  const retained = previous.filter((old) => {
    if (old.status !== "final") return false;
    return !dedupedFresh.some(
      (game) =>
        game.id === old.id ||
        gamesDescribeSameEvent(game, old, options) ||
        (old.status === "final" && gamesDescribeSameEvent(game, old, { ...options, maxHours: 18 })),
    );
  });
  return [...dedupedFresh, ...retained];
}
