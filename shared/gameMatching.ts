/**
 * Shared game matching used by the server score feeds and the app screens.
 *
 * Different feeds spell opponents in different ways and use different ids. A
 * single match rule keeps games from showing twice and helps a MAC calendar
 * game find its ESPN or NCAA copy.
 */

export interface ScoreConflict {
  /** The provider whose score was not shown. */
  source?: string;
  status?: string;
  homeScore: number;
  awayScore: number;
}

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
  /** Scores from other providers that disagreed with the chosen score. */
  scoreConflicts?: ScoreConflict[];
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
  postponed: 2,
  cancelled: 2,
  scheduled: 1,
};

// Sports that can play two games between the same teams on one day. Two
// doubleheader games usually start two or more hours apart, so they need a
// tighter time window than a single game reported by two providers.
const DOUBLEHEADER_SPORTS = new Set(["baseball", "softball"]);
const DOUBLEHEADER_MAX_HOURS = 1;
const DEFAULT_MAX_HOURS = 1.5;

const PROVIDER_ID_PREFIXES = ["espn", "ncaa", "mac", "sidearm"];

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
  msoc: "mens-soccer",
  msoccer: "mens-soccer",
  menssoccer: "mens-soccer",
  "mens-soccer": "mens-soccer",
  wsoc: "womens-soccer",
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
  rowing: "rowing",
  wrow: "rowing",
  womensrowing: "rowing",
  "womens-rowing": "rowing",
  crew: "rowing",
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
  if (raw.includes("row")) return "rowing";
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

  // One provider gives each event its own id. Two different ids from the same
  // provider are two events, such as the two games of a doubleheader. Never
  // fold them together, even when the teams and start times look alike.
  const leftProvider = providerIdPrefix(left.id);
  const rightProvider = providerIdPrefix(right.id);
  if (leftProvider && rightProvider && leftProvider === rightProvider && left.id !== right.id) {
    return false;
  }

  const doubleheaderSport = DOUBLEHEADER_SPORTS.has(leftFamily || rightFamily);
  const leftTime = timeValue(left);
  const rightTime = timeValue(right);
  if (leftTime !== null && rightTime !== null) {
    const maxHours = options.maxHours ?? (doubleheaderSport ? DOUBLEHEADER_MAX_HOURS : DEFAULT_MAX_HOURS);
    return Math.abs(leftTime - rightTime) <= maxHours * 60 * 60 * 1000;
  }
  // A missing time on a baseball or softball doubleheader day is not enough to
  // say which game it is. Keep the records apart instead of merging two games.
  if (doubleheaderSport) return false;
  const leftDay = dayKey(left);
  const rightDay = dayKey(right);
  if (leftDay && rightDay) return leftDay === rightDay;
  return true;
}

function providerIdPrefix(id?: string): string {
  const value = (id ?? "").trim().toLowerCase();
  for (const prefix of PROVIDER_ID_PREFIXES) {
    if (value.startsWith(`${prefix}-`)) return prefix;
  }
  return "";
}

function scoreNumbers(game: Partial<MatchableGame>): { home: number; away: number } | null {
  const home = game.homeTeamScore ?? game.homeScore;
  const away = game.awayTeamScore ?? game.awayScore;
  if (typeof home === "number" && Number.isFinite(home) && typeof away === "number" && Number.isFinite(away)) {
    return { home, away };
  }
  return null;
}

export function hasVerifiedScore(game: MatchableGame): boolean {
  return scoreNumbers(game) !== null;
}

/** Positive when `a` is the stronger copy of a game, negative when `b` is. */
function comparePreference(a: MatchableGame, b: MatchableGame): number {
  const staleDiff = Number(Boolean(a.stale)) - Number(Boolean(b.stale));
  if (staleDiff !== 0) return -staleDiff;
  const statusDiff =
    (STATUS_RANK[(a.status || "").toLowerCase()] ?? 0) -
    (STATUS_RANK[(b.status || "").toLowerCase()] ?? 0);
  if (statusDiff !== 0) return statusDiff;
  const sourceDiff =
    (SOURCE_RANK[(a.dataSource || "").toLowerCase()] ?? 0) -
    (SOURCE_RANK[(b.dataSource || "").toLowerCase()] ?? 0);
  if (sourceDiff !== 0) return sourceDiff;
  const scoreDiff = Number(hasVerifiedScore(a)) - Number(hasVerifiedScore(b));
  if (scoreDiff !== 0) return scoreDiff;
  const aTime = Date.parse(a.lastUpdated || "") || 0;
  const bTime = Date.parse(b.lastUpdated || "") || 0;
  return aTime - bTime;
}

/** True when `other` lists home and away the opposite way from `base`. */
function sidesAreSwapped(base: MatchableGame, other: MatchableGame): boolean {
  const a = sideNames(base);
  const b = sideNames(other);
  const straight =
    teamsLikelySame(a.homeId, a.homeName, b.homeId, b.homeName) &&
    teamsLikelySame(a.awayId, a.awayName, b.awayId, b.awayName);
  const swapped =
    teamsLikelySame(a.homeId, a.homeName, b.awayId, b.awayName) &&
    teamsLikelySame(a.awayId, a.awayName, b.homeId, b.homeName);
  return swapped && !straight;
}

const SWAP_FIELDS: Array<[string, string]> = [
  ["homeTeamId", "awayTeamId"],
  ["awayTeamId", "homeTeamId"],
  ["homeTeamName", "awayTeamName"],
  ["awayTeamName", "homeTeamName"],
  ["homeTeam", "awayTeam"],
  ["awayTeam", "homeTeam"],
  ["homeTeamSchoolName", "awayTeamSchoolName"],
  ["awayTeamSchoolName", "homeTeamSchoolName"],
  ["homeTeamLogo", "awayTeamLogo"],
  ["awayTeamLogo", "homeTeamLogo"],
  ["homeTeamScore", "awayTeamScore"],
  ["awayTeamScore", "homeTeamScore"],
  ["homeScore", "awayScore"],
  ["awayScore", "homeScore"],
  ["homeTimeouts", "awayTimeouts"],
  ["awayTimeouts", "homeTimeouts"],
];

/** Copy a record with home and away swapped so it lines up with the kept copy. */
function orientRecord<T extends MatchableGame>(game: T): Partial<T> {
  const copy = { ...game } as Record<string, unknown>;
  for (const [target, source] of SWAP_FIELDS) {
    copy[target] = (game as Record<string, unknown>)[source];
  }
  if (game.possession === "home" || game.possession === "away") {
    copy.possession = game.possession === "home" ? "away" : "home";
  }
  return copy as Partial<T>;
}

const SCORE_FIELDS = new Set([
  "homeTeamScore",
  "awayTeamScore",
  "homeScore",
  "awayScore",
  "scoreConflicts",
]);

function mergeConflicts(
  left: ScoreConflict[] | undefined,
  right: ScoreConflict[] | undefined,
): ScoreConflict[] {
  const seen = new Set<string>();
  const result: ScoreConflict[] = [];
  for (const item of [...(left ?? []), ...(right ?? [])]) {
    if (
      !item ||
      typeof item.homeScore !== "number" ||
      typeof item.awayScore !== "number" ||
      !Number.isFinite(item.homeScore) ||
      !Number.isFinite(item.awayScore)
    ) {
      continue;
    }
    const key = `${item.source ?? ""}|${item.status ?? ""}|${item.homeScore}-${item.awayScore}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      ...(item.source ? { source: item.source } : {}),
      ...(item.status ? { status: item.status } : {}),
      homeScore: item.homeScore,
      awayScore: item.awayScore,
    });
  }
  return result;
}

/**
 * Keep the stronger values from two copies of the same game. The preferred
 * copy's score stays when both copies have a score. The other copy only fills
 * missing fields, and real scores fill a missing score.
 */
export function mergeGameRecords<T extends MatchableGame>(preferred: T, other: Partial<T>): T {
  const merged = { ...preferred } as T;
  const mergedRecord = merged as unknown as Record<string, unknown>;
  const record = other as Record<string, unknown>;
  for (const [key, value] of Object.entries(record)) {
    if (SCORE_FIELDS.has(key)) continue;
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

  // Scores move as a pair. Never mix the home score of one copy with the away
  // score of the other, and keep the alias fields equal to the pair.
  const scores = scoreNumbers(preferred) ?? scoreNumbers(other);
  if (scores) {
    mergedRecord.homeTeamScore = scores.home;
    mergedRecord.awayTeamScore = scores.away;
    mergedRecord.homeScore = scores.home;
    mergedRecord.awayScore = scores.away;
  }

  const conflicts = mergeConflicts(
    preferred.scoreConflicts,
    (other as Partial<MatchableGame>).scoreConflicts,
  );
  if (conflicts.length > 0) mergedRecord.scoreConflicts = conflicts;
  else delete mergedRecord.scoreConflicts;

  return merged;
}

function mergePair<T extends MatchableGame>(existing: T, incoming: T): T {
  const swapped = sidesAreSwapped(existing, incoming);
  const aligned = swapped ? (orientRecord(incoming) as T) : incoming;
  const [preferred, other] =
    comparePreference(aligned, existing) > 0 ? [aligned, existing] : [existing, aligned];

  // Two providers showing different scores for the same played game. A final
  // from any provider beats a live or scheduled copy through comparePreference.
  // When both copies are final, the stronger provider's final is kept; the
  // other final is recorded so the disagreement is not hidden.
  const preferredScore = scoreNumbers(preferred);
  const otherScore = scoreNumbers(other);
  let conflicts = mergeConflicts(preferred.scoreConflicts, other.scoreConflicts);
  if (
    preferredScore &&
    otherScore &&
    (preferredScore.home !== otherScore.home || preferredScore.away !== otherScore.away) &&
    (preferred.status || "").toLowerCase() === "final" &&
    (other.status || "").toLowerCase() === "final"
  ) {
    conflicts = mergeConflicts(conflicts, [
      {
        source: other.dataSource,
        status: other.status,
        homeScore: otherScore.home,
        awayScore: otherScore.away,
      },
    ]);
  }
  const merged = mergeGameRecords(preferred, other);
  if (conflicts.length > 0) merged.scoreConflicts = conflicts;
  return merged;
}

/**
 * Remove duplicate games from a list. Status comes first: a verified final
 * beats a live copy, and a live copy beats a scheduled copy. When two copies
 * have the same status and disagree on the score, the stronger provider wins
 * and the other final score is kept in `scoreConflicts`.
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
    unique[index] = mergePair(unique[index], game);
  }
  return unique;
}

/**
 * Keep final games that were already verified when a live feed drops them.
 * A verified final is never downgraded back to live or scheduled by a later
 * feed. A new final for the same game replaces the old final.
 */
export function mergeVerifiedFinals<T extends MatchableGame>(
  fresh: T[],
  previous: T[],
  options: GameMatchOptions = {},
): T[] {
  const dedupedFresh = dedupeGames(fresh, options);
  const previousFinals = previous.filter((old) => old.status === "final");
  const matchedPrevious = new Set<T>();

  const kept = dedupedFresh.map((game) => {
    const oldFinal = previousFinals.find((old) => gamesDescribeSameEvent(game, old, options));
    if (!oldFinal) return game;
    matchedPrevious.add(oldFinal);
    if (game.status === "final") return game;
    // A feed dropped or downgraded a verified final. Keep the final score and
    // fill missing details from the new copy.
    const merged = mergeGameRecords(oldFinal, game);
    merged.status = "final";
    merged.stale = false;
    merged.lastUpdated = oldFinal.lastUpdated || game.lastUpdated;
    return merged;
  });

  const retained = previousFinals.filter((old) => {
    if (matchedPrevious.has(old)) return false;
    return !dedupedFresh.some(
      (game) =>
        game.id === old.id ||
        gamesDescribeSameEvent(game, old, options) ||
        // A previous final with the same teams and score may be the same game
        // with a clock or time difference from an earlier feed.
        (game.status === "final" &&
          gamesDescribeSameEvent(game, old, { ...options, maxHours: 18 }) &&
          scoreNumbers(game)?.home === scoreNumbers(old)?.home &&
          scoreNumbers(game)?.away === scoreNumbers(old)?.away),
    );
  });
  return [...kept, ...retained];
}
