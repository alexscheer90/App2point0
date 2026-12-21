import axios from "axios";
import { dedupeGames } from "@shared/gameMatching";
import { mapNcaaGameStatus } from "../lib/gameStatus";
import { espnSportPath, isMacTeamId, resolveMacTeamId } from "./espnScoreboardService";
import type { ScoreGame } from "./espnScoreboardService";

/**
 * NCAA.com scoreboard feed, reached through the public ncaa-api mirror.
 *
 * ESPN stopped publishing scoreboards for some MAC sports (softball is gone
 * from its API, and it never had wrestling, gymnastics, tennis or golf). The
 * NCAA scoreboard still lists those games with team scores, a game state and a
 * clock, so it fills the gap for the sports it covers.
 *
 * Set NCAA_API_BASE to run your own copy of the mirror.
 */

const NCAA_API_BASE = process.env.NCAA_API_BASE || "https://ncaa-api.henrygd.me";

/** MAC sport id -> NCAA scoreboard slug. Slugs the feed rejects are left out. */
const NCAA_SPORT_SLUGS: Record<string, string> = {
  baseball: "baseball",
  softball: "softball",
  "field-hockey": "fieldhockey",
  fieldhockey: "fieldhockey",
  fhockey: "fieldhockey",
  "womens-field-hockey": "fieldhockey",
  volleyball: "volleyball-women",
  wvball: "volleyball-women",
  msoccer: "soccer-men",
  wsoccer: "soccer-women",
  wsoc: "soccer-women",
  "womens-soccer": "soccer-women",
  soccer: "soccer-women",
  lacrosse: "lacrosse-women",
  wlax: "lacrosse-women",
  "womens-lacrosse": "lacrosse-women",
  mlacrosse: "lacrosse-men",
};

export function ncaaSportSlug(sportId: string): string | undefined {
  return NCAA_SPORT_SLUGS[sportId.toLowerCase()];
}

export function hasNcaaScores(sportId: string): boolean {
  return Boolean(ncaaSportSlug(sportId));
}

/**
 * True when the NCAA feed is the only real score source for a sport, because
 * ESPN has no working scoreboard for it.
 */
export function needsNcaaFallback(sportId: string): boolean {
  return !espnSportPath(sportId) && hasNcaaScores(sportId);
}

function dateKeyToParts(dateKey: string): [number, number, number] | null {
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(dateKey);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
    now.getDate(),
  ).padStart(2, "0")}`;
}

/** NCAA sends "FINAL", "LIVE", "POSTPONED" and similar. Never infer final from a clock. */
function mapStatus(gameState: string | undefined): { status: ScoreGame["status"]; statusDetail?: string } {
  return mapNcaaGameStatus(gameState, "scheduled");
}

function parseScore(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** The feed sends the SEO slug ("ball-st", "miami-oh"), which is the safest name to match. */
function resolveTeamId(side: any, sportId: string): string | null {
  const seo = typeof side?.names?.seo === "string" ? side.names.seo.replace(/-/g, " ") : "";
  return (
    resolveMacTeamId(seo, sportId) ||
    resolveMacTeamId(side?.names?.short, sportId) ||
    resolveMacTeamId(side?.names?.full, sportId)
  );
}

function teamName(side: any): string {
  return side?.names?.short || side?.names?.full || side?.names?.seo || "";
}

function mapGame(entry: any, sportId: string): ScoreGame | null {
  const game = entry?.game;
  if (!game?.gameID) return null;

  const home = game.home;
  const away = game.away;
  if (!home || !away) return null;

  const homeTeamId = resolveTeamId(home, sportId);
  const awayTeamId = resolveTeamId(away, sportId);
  // Only games with at least one MAC team.
  if (!homeTeamId && !awayTeamId) return null;

  const homeName = teamName(home);
  const awayName = teamName(away);
  if (!homeName || !awayName) return null;

  const epoch = Number(game.startTimeEpoch);
  const startTime = Number.isFinite(epoch) && epoch > 0
    ? new Date(epoch * 1000).toISOString()
    : new Date().toISOString();

  const mappedStatus = mapStatus(game.gameState);
  const status = mappedStatus.status;
  const hasPlayed = status === "live" || status === "final";
  const periodText = typeof game.currentPeriod === "string" ? game.currentPeriod : "";
  const period = /^\d+$/.test(periodText) ? Number(periodText) : undefined;

  return {
    id: `ncaa-${game.gameID}`,
    sportId,
    homeTeamId: homeTeamId || homeName.toLowerCase().replace(/\s+/g, ""),
    awayTeamId: awayTeamId || awayName.toLowerCase().replace(/\s+/g, ""),
    homeTeamName: homeName,
    awayTeamName: awayName,
    homeTeamScore: hasPlayed ? parseScore(home.score) : null,
    awayTeamScore: hasPlayed ? parseScore(away.score) : null,
    startTime,
    scheduledTime: startTime,
    status,
    statusDetail: mappedStatus.statusDetail,
    stale: false,
    lastUpdated: new Date().toISOString(),
    clock: status === "live" ? game.contestClock || undefined : undefined,
    period: hasPlayed ? period : undefined,
    periodDetail: status === "live" && periodText && !period ? periodText : undefined,
    situation: undefined,
    venue: undefined,
    location: undefined,
    dataSource: "ncaa",
    links: { ncaa: `${NCAA_API_BASE}/game/${game.gameID}` },
  };
}

const cache = new Map<string, { at: number; games: ScoreGame[] }>();
const CACHE_MS = 60 * 1000;

async function fetchOneDate(
  slug: string,
  sportId: string,
  dateKey: string,
  fresh: boolean,
): Promise<ScoreGame[]> {
  const key = `${sportId}:${dateKey}`;
  const cached = cache.get(key);
  if (!fresh && cached && Date.now() - cached.at < CACHE_MS) {
    return cached.games;
  }

  const parts = dateKeyToParts(dateKey);
  if (!parts) return [];
  const [year, month, day] = parts;
  const url = `${NCAA_API_BASE}/scoreboard/${slug}/d1/${year}/${String(month).padStart(2, "0")}/${String(
    day,
  ).padStart(2, "0")}`;

  const response = await axios.get(url, {
    headers: { "User-Agent": "App2point0 NCAA proxy" },
    timeout: 20000,
  });
  const entries: any[] = Array.isArray(response.data?.games) ? response.data.games : [];
  const games = entries
    .map((entry) => mapGame(entry, sportId))
    .filter((game): game is ScoreGame => Boolean(game))
    // A name can resolve to a non-member (Ohio State, for example), so keep
    // only games with a MAC member for this sport on at least one side.
    .filter((game) => isMacTeamId(game.homeTeamId, sportId) || isMacTeamId(game.awayTeamId, sportId));

  cache.set(key, { at: Date.now(), games });
  return games;
}

/** One sport from the network, strict: an error throws instead of looking empty. */
export async function fetchNcaaSportScores(sportId: string, date?: string): Promise<ScoreGame[]> {
  const slug = ncaaSportSlug(sportId);
  if (!slug) return [];
  const dateKey = date && /^\d{8}$/.test(date) ? date : todayKey();
  return fetchOneDate(slug, sportId, dateKey, true);
}

/**
 * NCAA scores for one calendar day. `fresh` skips the 60 second cache, which
 * the live poller needs while a game is in progress. A feed failure throws
 * when every requested sport failed; an empty list then means no games.
 */
export async function fetchNcaaScores(
  sports: string[],
  date?: string,
  options: { fresh?: boolean } = {},
): Promise<ScoreGame[]> {
  const dateKey = date && /^\d{8}$/.test(date) ? date : todayKey();
  const uniqueSports = Array.from(new Set(sports)).filter((sport) => hasNcaaScores(sport));

  const settled = await Promise.allSettled(
    uniqueSports.map((sport) => {
      const slug = ncaaSportSlug(sport);
      if (!slug) return Promise.resolve([] as ScoreGame[]);
      return fetchOneDate(slug, sport, dateKey, Boolean(options.fresh));
    }),
  );
  const successful = settled.filter(
    (entry): entry is PromiseFulfilledResult<ScoreGame[]> => entry.status === "fulfilled",
  );
  if (successful.length === 0 && settled.length > 0) {
    const reason = settled.find(
      (entry): entry is PromiseRejectedResult => entry.status === "rejected",
    )?.reason;
    throw reason instanceof Error ? reason : new Error("NCAA scores failed");
  }
  settled.forEach((entry, index) => {
    if (entry.status === "rejected") {
      const message = entry.reason instanceof Error ? entry.reason.message : String(entry.reason);
      console.error(`NCAA scores failed for ${uniqueSports[index]} on ${dateKey}:`, message);
    }
  });

  const byId = new Map<string, ScoreGame>();
  for (const game of successful.flatMap((entry) => entry.value)) byId.set(game.id, game);
  return dedupeGames(Array.from(byId.values()));
}
