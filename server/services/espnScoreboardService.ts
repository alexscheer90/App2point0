import axios from "axios";
import { dedupeGames, type ScoreConflict } from "@shared/gameMatching";
import { isMacMemberForSport } from "@shared/conferenceMembership";
import { mapEspnGameStatus, mapGameStatus } from "../lib/gameStatus";

/**
 * Public ESPN scoreboard feed.
 *
 * The MAC calendar RSS feed only lists games from today forward, so a game drops
 * out of it as soon as the calendar day changes. This service gives us live and
 * final scores for those games while they are still on a user's local "today".
 */

const ESPN_API_BASE = "https://site.web.api.espn.com/apis/site/v2/sports";

// MAC sport id -> ESPN sport path. Only paths that answer today. ESPN removed
// college softball from the API and never had wrestling, gymnastics, tennis or
// golf, so those are handled by the NCAA service instead (ncaaScoreboardService).
const ESPN_SPORT_PATHS: Record<string, string> = {
  football: "football/college-football",
  mbball: "basketball/mens-college-basketball",
  basketball: "basketball/mens-college-basketball",
  wbball: "basketball/womens-college-basketball",
  baseball: "baseball/college-baseball",
  msoccer: "soccer/mens-college-soccer",
  msoc: "soccer/mens-college-soccer",
  // ESPN uses its league slug for NCAA women's soccer, not the college path
  // used by basketball and baseball.
  wsoccer: "soccer/usa.ncaa.w.1",
  wsoc: "soccer/usa.ncaa.w.1",
  "womens-soccer": "soccer/usa.ncaa.w.1",
  soccer: "soccer/usa.ncaa.w.1",
  volleyball: "volleyball/womens-college-volleyball",
  wvball: "volleyball/womens-college-volleyball",
  lacrosse: "lacrosse/womens-college-lacrosse",
  wlax: "lacrosse/womens-college-lacrosse",
  "womens-lacrosse": "lacrosse/womens-college-lacrosse",
  "field-hockey": "field-hockey/womens-college-field-hockey",
  fhockey: "field-hockey/womens-college-field-hockey",
  "womens-field-hockey": "field-hockey/womens-college-field-hockey",
};

// Ordered so longer names (e.g. "ohio state") win against shorter aliases ("ohio").
// School names only: mascots alone (Broncos, Bulls, Eagles) also belong to many
// non-MAC schools, so they are left out.
const MAC_TEAM_ALIASES: Array<{ id: string; aliases: string[] }> = [
  // Not a MAC school, but listed first so "ohio" does not match Ohio State.
  { id: "ohiostate", aliases: ["ohio state", "ohio st"] },
  { id: "miamioh", aliases: ["miami (oh", "miami oh", "miami university"] },
  { id: "ballstate", aliases: ["ball state", "ball st"] },
  { id: "bowlinggreen", aliases: ["bowling green", "bowling green state", "bgsu"] },
  { id: "centralmichigan", aliases: ["central michigan", "central mich", "cent mich", "cmu"] },
  { id: "easternmichigan", aliases: ["eastern michigan", "eastern mich", "east mich", "emu"] },
  { id: "westernmichigan", aliases: ["western michigan", "western mich", "west mich", "wmu"] },
  { id: "kentstate", aliases: ["kent state", "kent st"] },
  { id: "akron", aliases: ["akron"] },
  { id: "buffalo", aliases: ["buffalo"] },
  { id: "toledo", aliases: ["toledo"] },
  { id: "ohio", aliases: ["ohio"] },
  { id: "massachusetts", aliases: ["massachusetts", "umass amherst"] },
  { id: "sacramentostate", aliases: ["sacramento state", "sacramento st", "sac state"] },
  // Affiliate members. Membership is checked by sport in isMacTeamId.
  { id: "appstate", aliases: ["appalachian state", "app state"] },
  { id: "bellarmine", aliases: ["bellarmine"] },
  { id: "delaware", aliases: ["delaware"] },
  { id: "highpoint", aliases: ["high point"] },
  { id: "jmu", aliases: ["james madison", "jmu"] },
  { id: "longwood", aliases: ["longwood"] },
  { id: "bloomsburg", aliases: ["bloomsburg"] },
  { id: "clarion", aliases: ["clarion"] },
  { id: "edinboro", aliases: ["edinboro"] },
  { id: "georgemason", aliases: ["george mason"] },
  { id: "lockhaven", aliases: ["lock haven"] },
  { id: "rider", aliases: ["rider"] },
  { id: "siuedwardsville", aliases: ["siu edwardsville", "siue"] },
  { id: "detroitmercy", aliases: ["detroit mercy"] },
  { id: "robertmorris", aliases: ["robert morris"] },
  { id: "youngstownstate", aliases: ["youngstown state", "youngstown st", "ysu"] },
  { id: "drake", aliases: ["drake"] },
  { id: "omaha", aliases: ["omaha"] },
  { id: "uic", aliases: ["uic", "illinois chicago"] },
  { id: "temple", aliases: ["temple"] },
];

const MAC_IDS = new Set(
  MAC_TEAM_ALIASES.map((team) => team.id).filter((id) => id !== "ohiostate"),
);

/**
 * True for a MAC school. Without a sport, any full or affiliate member counts.
 * With a sport, the school must be a member in that sport (so Sacramento State
 * counts for football only, and Delaware counts for field hockey only after its
 * membership date).
 */
export function isMacTeamId(id: string | null | undefined, sportId?: string): boolean {
  const value = (id ?? "").trim().toLowerCase();
  if (!value) return false;
  if (!sportId) return MAC_IDS.has(value);
  return isMacMemberForSport(value, sportId);
}

// Mascots that may follow a single-word school name, so "Ohio Bobcats" matches
// Ohio while "Ohio Dominican" does not.
const MAC_MASCOTS = new Set([
  "bobcats",
  "rockets",
  "zips",
  "bulls",
  "cardinals",
  "falcons",
  "chippewas",
  "eagles",
  "golden flashes",
  "redhawks",
  "broncos",
  "minutemen",
  "minutewomen",
  "hornets",
  "blue hens",
  "flames",
  "bulldogs",
  "mavericks",
  "owls",
  "mountaineers",
  "lancers",
  "knights",
  "bisons",
  "titans",
  "colonials",
  "penguins",
  "huskies",
  "golden eagles",
  "fighting scots",
  "patriots",
  "bald eagles",
  "broncs",
  "cougars",
  "rams",
]);

const MAC_ALIAS_PATTERNS = MAC_TEAM_ALIASES.map((team) => ({
  id: team.id,
  // Word boundaries stop "buffalo" matching "Buffaloes" and "kent state"
  // matching longer words.
  patterns: team.aliases.map((alias) => ({
    alias,
    pattern: new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`),
  })),
}));

export function resolveMacTeamId(name: string | undefined, sportId?: string): string | null {
  if (!name) return null;
  // Feeds write "Ball St." or "Ball St" and the aliases use spaces only, so
  // drop periods and apostrophes before matching.
  const value = name
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[.'\u2019]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  for (const team of MAC_ALIAS_PATTERNS) {
    // Sacramento State is a football-only affiliate, not a MAC team in other sports.
    if (team.id === "sacramentostate" && sportId !== "football") continue;

    for (const { alias, pattern } of team.patterns) {
      if (!pattern.test(value)) continue;

      // A single-word name such as "Ohio" also matches "Ohio Dominican",
      // "Ohio Wesleyan" and "UMass Lowell"-style neighbours. Accept the extra
      // words only when they are the school's mascot.
      if (!alias.includes(" ") && value !== alias) {
        const rest = value.slice(alias.length).trim();
        if (!MAC_MASCOTS.has(rest)) continue;
      }

      return team.id;
    }
  }
  return null;
}

function resolveSportPath(sportId: string): string | undefined {
  return ESPN_SPORT_PATHS[sportId.toLowerCase()];
}

/** ESPN path for a MAC sport id, e.g. "mbball" -> "basketball/mens-college-basketball". */
export function espnSportPath(sportId: string): string | undefined {
  return resolveSportPath(sportId);
}

function formatEspnDate(date: Date): string {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

export interface ScoreGame {
  id: string;
  sportId: string;
  homeTeamId: string;
  awayTeamId: string;
  homeTeamName: string;
  awayTeamName: string;
  homeTeamSchoolName?: string;
  awayTeamSchoolName?: string;
  homeTeamLogo?: string;
  awayTeamLogo?: string;
  homeTeamScore: number | null;
  awayTeamScore: number | null;
  startTime: string;
  scheduledTime: string;
  status: "scheduled" | "live" | "final" | "postponed" | "cancelled" | "delayed" | "suspended";
  statusDetail?: string;
  stale?: boolean;
  lastUpdated?: string;
  clock?: string;
  period?: number;
  periodDetail?: string;
  situation?: string;
  possession?: "home" | "away" | null;
  homeTimeouts?: number | null;
  awayTimeouts?: number | null;
  venue?: string;
  location?: string;
  dataSource: "espn" | "ncaa";
  scoreConflicts?: ScoreConflict[];
  links?: Record<string, string>;
}

function mapStatus(
  statusType: {
    state?: string | null;
    completed?: boolean | null;
    name?: string | null;
    description?: string | null;
    detail?: string | null;
    shortDetail?: string | null;
  },
  fallback: ScoreGame["status"] = "scheduled",
): { status: ScoreGame["status"]; statusDetail?: string } {
  return mapGameStatus(statusType, fallback);
}

/**
 * "Top" or "Bottom" for a baseball or softball game in progress. ESPN sends the
 * half in the status text, e.g. "Top 7th" or "Bot 7th". Other sports, and games
 * that are not being played, have no half, so they get undefined.
 */
export function inningHalf(statusType: any, sportId: string): string | undefined {
  const sport = (sportId || "").toLowerCase();
  if (!sport.includes("baseball") && !sport.includes("softball")) return undefined;
  if (statusType?.state && statusType.state !== "in") return undefined;

  const text = `${statusType?.detail ?? ""} ${statusType?.shortDetail ?? ""}`.toLowerCase();
  if (text.includes("top")) return "Top";
  if (text.includes("bot")) return "Bottom";
  return undefined;
}

function parseScore(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function mapEvent(event: any, sportId: string): ScoreGame | null {
  const competition = event?.competitions?.[0];
  const competitors: any[] = competition?.competitors ?? [];
  const home = competitors.find((c) => c.homeAway === "home");
  const away = competitors.find((c) => c.homeAway === "away");
  if (!home || !away) return null;

  const homeName = home.team?.displayName || home.team?.shortDisplayName || home.team?.name || "";
  const awayName = away.team?.displayName || away.team?.shortDisplayName || away.team?.name || "";
  const homeId =
    resolveMacTeamId(homeName, sportId) || resolveMacTeamId(home.team?.shortDisplayName, sportId);
  const awayId =
    resolveMacTeamId(awayName, sportId) || resolveMacTeamId(away.team?.shortDisplayName, sportId);

  // Keep only games with at least one MAC team.
  if (!homeId && !awayId) return null;

  const statusType = competition?.status?.type ?? event?.status?.type ?? {};
  const mappedStatus = mapEspnGameStatus(statusType);
  const status = mappedStatus.status;
  const hasPlayed = status === "live" || status === "final";

  const startTime = event.date ? new Date(event.date).toISOString() : new Date().toISOString();

  const football = sportId.toLowerCase().includes("football");

  // ESPN's football scoreboard names the team with the ball by team id during
  // live play, and leaves the field out between drives. Keep the side in this
  // game's own home/away order; never guess it from the last play.
  let possession: "home" | "away" | null = null;
  if (status === "live" && football) {
    const situationPossession =
      competition?.situation?.possession != null ? String(competition.situation.possession) : "";
    const homeEspnId = home.team?.id != null ? String(home.team.id) : "";
    const awayEspnId = away.team?.id != null ? String(away.team.id) : "";
    if (situationPossession && homeEspnId && situationPossession === homeEspnId) {
      possession = "home";
    } else if (situationPossession && awayEspnId && situationPossession === awayEspnId) {
      possession = "away";
    } else if (home.possession === true && away.possession !== true) {
      possession = "home";
    } else if (away.possession === true && home.possession !== true) {
      possession = "away";
    }
  }

  // Live football timeouts left come straight from the scoreboard situation.
  let homeTimeouts: number | null = null;
  let awayTimeouts: number | null = null;
  if (status === "live" && football) {
    homeTimeouts = parseScore(competition?.situation?.homeTimeouts);
    awayTimeouts = parseScore(competition?.situation?.awayTimeouts);
  }

  return {
    id: `espn-${event.id}`,
    sportId,
    homeTeamId: homeId || homeName.toLowerCase().replace(/\s+/g, ""),
    awayTeamId: awayId || awayName.toLowerCase().replace(/\s+/g, ""),
    homeTeamName: homeName,
    awayTeamName: awayName,
    // ESPN calls this field "location": the school name without its mascot.
    homeTeamSchoolName: home.team?.location || undefined,
    awayTeamSchoolName: away.team?.location || undefined,
    homeTeamLogo: home.team?.logo || home.team?.logos?.[0]?.href || undefined,
    awayTeamLogo: away.team?.logo || away.team?.logos?.[0]?.href || undefined,
    homeTeamScore: hasPlayed ? parseScore(home.score) : null,
    awayTeamScore: hasPlayed ? parseScore(away.score) : null,
    startTime,
    scheduledTime: startTime,
    status,
    statusDetail: mappedStatus.statusDetail,
    stale: false,
    lastUpdated: new Date().toISOString(),
    clock: status === "live" ? competition?.status?.displayClock || undefined : undefined,
    period: hasPlayed ? competition?.status?.period || undefined : undefined,
    periodDetail: inningHalf(statusType, sportId),
    situation: status === "live" ? competition?.situation?.lastPlay?.text || undefined : undefined,
    possession,
    ...(football ? { homeTimeouts, awayTimeouts } : {}),
    venue: competition?.venue?.fullName || undefined,
    location: competition?.venue?.address?.city || undefined,
    dataSource: "espn",
    links: event.links?.[0]?.href ? { espn: event.links[0].href } : undefined,
  };
}

async function fetchOneDate(sportPath: string, date: Date, sportId: string): Promise<ScoreGame[]> {
  // "groups" widens the basketball, baseball and volleyball feeds to every
  // Division I team. Football uses its own group. Soccer, field hockey and
  // lacrosse reject or empty the feed when a group is added, so they use the
  // plain scoreboard request.
  const group = sportPath.startsWith("football")
    ? "80"
    : sportPath.startsWith("soccer") ||
        sportPath.startsWith("field-hockey") ||
        sportPath.startsWith("lacrosse")
      ? null
      : "50";
  const groupQuery = group ? `&groups=${group}` : "";
  const url = `${ESPN_API_BASE}/${sportPath}/scoreboard?dates=${formatEspnDate(date)}${groupQuery}&limit=1000`;
  const response = await axios.get(url, {
    headers: { "User-Agent": "App2point0 ESPN proxy" },
    timeout: 12000,
    signal: AbortSignal.timeout(12000),
  });
  const events: any[] = Array.isArray(response.data?.events) ? response.data.events : [];
  return events
    .map((event) => mapEvent(event, sportId))
    .filter((game): game is ScoreGame => Boolean(game));
}

/**
 * Get scoreboard games for a sport. By default we look at yesterday and today so
 * a user whose local date has not flipped yet still gets their games.
 */
export async function fetchEspnScoreboard(
  sportId: string,
  date?: string,
): Promise<ScoreGame[]> {
  const sportPath = resolveSportPath(sportId);
  if (!sportPath) {
    return [];
  }

  let dates: Date[];
  if (date && /^\d{8}$/.test(date)) {
    dates = [new Date(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8)))];
  } else {
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    dates = [yesterday, today];
  }

  const settled = await Promise.allSettled(
    dates.map((day) => fetchOneDate(sportPath, day, sportId)),
  );
  const results = settled
    .filter((entry): entry is PromiseFulfilledResult<ScoreGame[]> => entry.status === "fulfilled")
    .map((entry) => entry.value);
  if (results.length === 0) {
    const reason = settled.find((entry): entry is PromiseRejectedResult => entry.status === "rejected")?.reason;
    throw reason instanceof Error ? reason : new Error(`ESPN scoreboard failed for ${sportId}`);
  }
  settled.forEach((entry, index) => {
    if (entry.status === "rejected") {
      const message = entry.reason instanceof Error ? entry.reason.message : String(entry.reason);
      console.error(`ESPN scoreboard failed for ${sportId} on ${formatEspnDate(dates[index])}:`, message);
    }
  });

  const byId = new Map<string, ScoreGame>();
  for (const game of results.flat()) {
    if (isMacTeamId(game.homeTeamId, sportId) || isMacTeamId(game.awayTeamId, sportId)) {
      byId.set(game.id, game);
    }
  }
  return dedupeGames(Array.from(byId.values()));
}

/** One sport from the network, strict: an error throws instead of looking empty. */
export async function fetchEspnSportScores(sportId: string, date?: string): Promise<ScoreGame[]> {
  return fetchEspnScoreboard(sportId, date);
}

const scoresCache = new Map<string, { at: number; games: ScoreGame[] }>();
const SCORES_CACHE_MS = 60 * 1000;

/**
 * Scores for one local calendar day, for the sports the caller names. The route
 * picks a short list from the MAC calendar instead of asking every sport.
 *
 * `fresh` skips the 60 second cache. The live board watcher needs it while a
 * game is in progress, so a normal page load still shares one cached call.
 */
export async function fetchEspnScores(
  sports: string[],
  date?: string,
  options: { fresh?: boolean } = {},
): Promise<ScoreGame[]> {
  const uniqueSports = Array.from(new Set(sports));
  const key = `${uniqueSports.slice().sort().join(",")}:${date || "auto"}`;
  const cached = scoresCache.get(key);
  if (!options.fresh && cached && Date.now() - cached.at < SCORES_CACHE_MS) {
    return cached.games;
  }

  const settled = await Promise.allSettled(
    uniqueSports.map((sport) => fetchEspnScoreboard(sport, date)),
  );
  const successful = settled.filter(
    (entry): entry is PromiseFulfilledResult<ScoreGame[]> => entry.status === "fulfilled",
  );
  if (successful.length === 0 && settled.length > 0) {
    const reason = settled.find(
      (entry): entry is PromiseRejectedResult => entry.status === "rejected",
    )?.reason;
    throw reason instanceof Error ? reason : new Error("ESPN scores failed");
  }
  settled.forEach((entry, index) => {
    if (entry.status === "rejected") {
      const message = entry.reason instanceof Error ? entry.reason.message : String(entry.reason);
      console.error(`ESPN scores failed for ${uniqueSports[index]}:`, message);
    }
  });

  const byId = new Map<string, ScoreGame>();
  for (const game of successful.flatMap((entry) => entry.value)) byId.set(game.id, game);
  const games = dedupeGames(Array.from(byId.values()));
  scoresCache.set(key, { at: Date.now(), games });
  return games;
}
