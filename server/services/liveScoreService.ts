import axios from "axios";
import { Game } from "@shared/schema";
import { gameSportFamily, gamesDescribeSameEvent, teamsLikelySame } from "@shared/gameMatching";
import { espnSportPath, fetchEspnScores, inningHalf } from "./espnScoreboardService";
import type { ScoreGame } from "./espnScoreboardService";
import { fetchNcaaScores, hasNcaaScores } from "./ncaaScoreboardService";
import { gameScheduleService } from "./gameScheduleService";
import { getScoreboard } from "./scoreboardService";
import { mapEspnGameStatus, statusLabel } from "../lib/gameStatus";
import { recordError } from "./errorMonitor";

/**
 * Live score helpers.
 *
 * The Scores list watches a whole scoreboard (see the board watching section
 * below). The game details page refreshes one game directly and receives board
 * changes over the WebSocket. This file also builds the compact score payload
 * used by /api/live/score/:gameId.
 */

const ESPN_SUMMARY_BASE = "https://site.web.api.espn.com/apis/site/v2/sports";

function parseScore(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function dateKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function mapEspnStatus(
  statusType: any,
  current: Game["status"],
): { status: Game["status"]; statusDetail?: string } {
  return mapEspnGameStatus(statusType, current);
}

function isFootballSport(sportId: string | undefined): boolean {
  return (sportId || "").toLowerCase().includes("football");
}

function flipPossession(side: "home" | "away"): "home" | "away" {
  return side === "home" ? "away" : "home";
}

async function fetchEspnLiveUpdate(game: Game): Promise<Partial<Game> | null> {
  const sportPath = espnSportPath(game.sportId);
  const eventId = game.id.replace(/^espn-/, "");
  if (!sportPath || !eventId) return null;

  const response = await axios.get(`${ESPN_SUMMARY_BASE}/${sportPath}/summary?event=${eventId}`, {
    headers: { "User-Agent": "App2point0 live score poller" },
    timeout: 15000,
  });

  const competition = response.data?.header?.competitions?.[0];
  const competitors: any[] = competition?.competitors ?? [];
  const home = competitors.find((c) => c.homeAway === "home");
  const away = competitors.find((c) => c.homeAway === "away");
  if (!home || !away) return null;

  const statusType = competition?.status?.type;
  const period = Number(competition?.status?.period);
  const mapped = mapEspnStatus(statusType, game.status);
  const status = mapped.status;
  const hasPlayed = status === "live" || status === "final";
  const football = isFootballSport(game.sportId);

  // The summary marks the team with the ball with possession: true. Both are
  // false between drives, so no side is picked when the feed has no clear one.
  let possession: "home" | "away" | null = null;
  if (football && status === "live") {
    const situationPossession =
      competition?.situation?.possession != null ? String(competition.situation.possession) : "";
    const homeEspnId = home.team?.id != null ? String(home.team.id) : String(home.id ?? "");
    const awayEspnId = away.team?.id != null ? String(away.team.id) : String(away.id ?? "");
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

  // The summary feed carries only timeouts used, so read the timeouts left
  // from the live scoreboard entry for the same game.
  let timeouts: { homeTimeouts: number | null; awayTimeouts: number | null } | null = null;
  if (football && status === "live") {
    try {
      timeouts = await fetchEspnTimeouts(game);
    } catch (error: any) {
      console.error(`ESPN timeout lookup failed for ${game.id}:`, error?.message);
    }
  }
  const footballPatch: Partial<Game> = football ? { possession } : {};
  if (football) {
    if (timeouts) {
      footballPatch.homeTimeouts = timeouts.homeTimeouts;
      footballPatch.awayTimeouts = timeouts.awayTimeouts;
    } else if (status !== "live") {
      footballPatch.homeTimeouts = null;
      footballPatch.awayTimeouts = null;
    }
  }

  return {
    status,
    ...(mapped.statusDetail ? { statusDetail: mapped.statusDetail } : {}),
    homeTeamScore: hasPlayed ? parseScore(home.score) ?? game.homeTeamScore : game.homeTeamScore,
    awayTeamScore: hasPlayed ? parseScore(away.score) ?? game.awayTeamScore : game.awayTeamScore,
    clock: status === "live" ? competition?.status?.displayClock || game.clock : undefined,
    period: hasPlayed && Number.isFinite(period) && period > 0 ? period : hasPlayed ? game.period : undefined,
    periodDetail: hasPlayed ? inningHalf(statusType, game.sportId) ?? game.periodDetail : undefined,
    situation: status === "live" ? competition?.situation?.lastPlay?.text || game.situation : undefined,
    lastUpdated: new Date().toISOString(),
    stale: false,
    ...footballPatch,
  };
}

async function fetchNcaaLiveUpdate(game: Game): Promise<Partial<Game> | null> {
  if (!hasNcaaScores(game.sportId)) return null;
  const day = dateKey(game.startTime || game.scheduledTime);
  if (!day) return null;

  const games = await fetchNcaaScores([game.sportId], day, { fresh: true });
  const match = games.find((candidate) => candidate.id === game.id);
  if (!match) return null;

  const hasPlayed = match.status === "live" || match.status === "final";
  return {
    status: match.status,
    ...(match.statusDetail ? { statusDetail: match.statusDetail } : {}),
    homeTeamScore: hasPlayed ? match.homeTeamScore ?? game.homeTeamScore : game.homeTeamScore,
    awayTeamScore: hasPlayed ? match.awayTeamScore ?? game.awayTeamScore : game.awayTeamScore,
    clock: match.status === "live" ? match.clock : undefined,
    period: hasPlayed ? match.period ?? game.period : undefined,
    periodDetail: match.status === "live" ? match.periodDetail ?? game.periodDetail : undefined,
    lastUpdated: match.lastUpdated || new Date().toISOString(),
    stale: false,
  };
}

/**
 * Find a MAC calendar game on the ESPN scoreboard. The calendar feed has its own
 * ids, so the twin game is the one with the same two teams at the same time.
 */

/**
 * How well one team of a MAC game matches one side of an ESPN game.
 * 2 = the MAC school id is the same, 1 = the names agree, 0 = no match.
 * Shared name matching handles aliases and keeps Miami (OH), Miami (FL),
 * Ohio and Ohio State apart.
 */
function teamMatchScore(
  gameTeamId: string | undefined,
  gameTeamName: string | undefined,
  candidateTeamId: string | undefined,
  candidateTeamName: string | undefined,
): number {
  const leftId = gameTeamId && gameTeamId !== "non-mac" ? gameTeamId : "";
  const rightId = candidateTeamId && candidateTeamId !== "non-mac" ? candidateTeamId : "";
  if (leftId && rightId && leftId === rightId) return 2;
  if (teamsLikelySame(leftId, gameTeamName, rightId, candidateTeamName)) {
    return gameTeamName && candidateTeamName ? 1 : 2;
  }
  return 0;
}

export interface TwinIdentity {
  id?: string;
  sportId?: string;
  homeTeamId?: string;
  homeTeamName?: string;
  awayTeamId?: string;
  awayTeamName?: string;
  startTime?: string;
}

/** Start times farther apart than this are different games, not one game. */
function twinWindowMs(sportId?: string): number {
  const family = gameSportFamily(sportId);
  const hours = family === "baseball" || family === "softball" ? 1 : 1.5;
  return hours * 60 * 60 * 1000;
}

/**
 * Find the ESPN game that belongs to a MAC game. Both teams must match. When a
 * start time is known, the ESPN game must be within the sport's matching
 * window, and the nearest start time wins. That keeps the two games of a
 * doubleheader apart.
 */
export function findEspnTwin(
  identity: TwinIdentity,
  candidates: ScoreGame[],
): { game: ScoreGame; swapped: boolean } | null {
  const score = (candidate: ScoreGame, swapped: boolean) =>
    teamMatchScore(
      identity.homeTeamId,
      identity.homeTeamName,
      swapped ? candidate.awayTeamId : candidate.homeTeamId,
      swapped ? candidate.awayTeamName : candidate.homeTeamName,
    ) +
    teamMatchScore(
      identity.awayTeamId,
      identity.awayTeamName,
      swapped ? candidate.homeTeamId : candidate.awayTeamId,
      swapped ? candidate.homeTeamName : candidate.awayTeamName,
    );

  const wantedTime = identity.startTime ? Date.parse(identity.startTime) : Number.NaN;
  const hasWantedTime = Number.isFinite(wantedTime);
  const maxGap = twinWindowMs(identity.sportId);
  const timeGap = (candidate: ScoreGame): number => {
    const candidateTime = Date.parse(candidate.startTime || candidate.scheduledTime || "");
    if (!hasWantedTime || !Number.isFinite(candidateTime)) return Number.POSITIVE_INFINITY;
    return Math.abs(wantedTime - candidateTime);
  };

  let best = 0;
  let bestGap = Number.POSITIVE_INFINITY;
  let found: { game: ScoreGame; swapped: boolean } | null = null;
  const consider = (candidate: ScoreGame, value: number, swapped: boolean) => {
    if (value === 0) return;
    if (identity.id && candidate.id === identity.id) return;
    const gap = timeGap(candidate);
    if (hasWantedTime && Number.isFinite(gap) && gap > maxGap) return;
    if (value > best || (value === best && gap < bestGap)) {
      best = value;
      bestGap = gap;
      found = { game: candidate, swapped };
    }
  };
  for (const candidate of candidates) {
    consider(candidate, score(candidate, false), false);
    consider(candidate, score(candidate, true), true);
  }
  return found && best >= 2 ? found : null;
}

/** The calendar day before a YYYYMMDD key. */
function previousDay(key: string): string {
  const date = new Date(
    Number(key.slice(0, 4)),
    Number(key.slice(4, 6)) - 1,
    Number(key.slice(6, 8)),
  );
  date.setDate(date.getDate() - 1);
  return dateKey(date.toISOString());
}

/**
 * Timeouts left for a live ESPN game, from the scoreboard fields for each team.
 * Returns null when the game has no live scoreboard entry to read.
 */
async function fetchEspnTimeouts(
  game: Game,
): Promise<{ homeTimeouts: number | null; awayTimeouts: number | null } | null> {
  const day = dateKey(game.startTime || game.scheduledTime || "");
  if (!day) return null;
  for (const candidateDay of [day, previousDay(day)]) {
    const games = await fetchEspnScores([game.sportId], candidateDay, { fresh: true });
    const match = games.find((candidate) => candidate.id === game.id);
    if (match) {
      return {
        homeTimeouts: match.homeTimeouts ?? null,
        awayTimeouts: match.awayTimeouts ?? null,
      };
    }
  }
  return null;
}

/**
 * The ESPN copy of a MAC calendar game. A late game is on the next day in UTC
 * but still on the day before in the feed's own time zone, so both days get a
 * look when the first has no match.
 */
async function findTwinForGame(
  game: Game,
  fresh: boolean,
): Promise<{ game: ScoreGame; swapped: boolean } | null> {
  const day = dateKey(game.startTime || game.scheduledTime || "");
  if (!day) return null;

  const identity = {
    id: game.id,
    sportId: game.sportId,
    homeTeamId: game.homeTeamId,
    homeTeamName: game.homeTeamName ?? game.homeTeam,
    awayTeamId: game.awayTeamId,
    awayTeamName: game.awayTeamName ?? game.awayTeam,
    startTime: game.startTime || game.scheduledTime,
  };

  for (const candidateDay of [day, previousDay(day)]) {
    // Use the shared scoreboard path so ESPN and NCAA copies are reconciled
    // the same way as the Scores list and the game-start alert check.
    const result = await getScoreboard([game.sportId], candidateDay, { fresh });
    const twin = findEspnTwin(identity, result.games);
    if (twin) return twin;
  }
  return null;
}

async function fetchEspnTwinUpdate(game: Game, fresh = true): Promise<Partial<Game> | null> {
  const twin = await findTwinForGame(game, fresh);
  if (!twin) return null;

  const match = twin.game;
  // ESPN can list the two teams in the other order. Swap the scores back so the
  // home side of this game keeps the home score.
  const swapped = twin.swapped;

  // The MAC calendar has no logos for either team, so the details page showed a
  // placeholder for the opponent. Take both logos from the ESPN game.
  const homeTeamLogo = (swapped ? match.awayTeamLogo : match.homeTeamLogo) ?? game.homeTeamLogo;
  const awayTeamLogo = (swapped ? match.homeTeamLogo : match.awayTeamLogo) ?? game.awayTeamLogo;

  const links = { ...(game.links ?? {}) };
  if (match.links?.espn) links.espn = match.links.espn;

  // Before the first whistle the ESPN copy says 0-0 and no clock. Only copy
  // scores when the feed says the game is in progress or final.
  const hasScores = match.status === "live" || match.status === "final";
  const football = isFootballSport(game.sportId);
  const matchPossession =
    match.possession === "home" || match.possession === "away" ? match.possession : null;
  const possession =
    football && match.status === "live" && matchPossession
      ? swapped
        ? flipPossession(matchPossession)
        : matchPossession
      : null;
  const liveFootball = football && match.status === "live";
  const matchHomeTimeouts = liveFootball ? (match.homeTimeouts ?? null) : null;
  const matchAwayTimeouts = liveFootball ? (match.awayTimeouts ?? null) : null;

  return {
    // A game first seen on the MAC calendar becomes a verified record once a
    // score feed updates it, so a final stays final after this refresh.
    dataSource: match.dataSource,
    status: match.status,
    ...(match.statusDetail ? { statusDetail: match.statusDetail } : {}),
    stale: Boolean(match.stale),
    lastUpdated: match.lastUpdated || new Date().toISOString(),
    ...(football
      ? {
          possession,
          homeTimeouts: swapped ? matchAwayTimeouts : matchHomeTimeouts,
          awayTimeouts: swapped ? matchHomeTimeouts : matchAwayTimeouts,
        }
      : {}),
    ...(hasScores
      ? {
          homeTeamScore: (swapped ? match.awayTeamScore : match.homeTeamScore) ?? game.homeTeamScore,
          awayTeamScore: (swapped ? match.homeTeamScore : match.awayTeamScore) ?? game.awayTeamScore,
          clock: match.status === "live" ? match.clock ?? game.clock : undefined,
          period: match.period ?? game.period,
          periodDetail: match.periodDetail ?? game.periodDetail,
          situation: match.status === "live" ? match.situation ?? game.situation : undefined,
        }
      : {}),
    ...(homeTeamLogo ? { homeTeamLogo } : {}),
    ...(awayTeamLogo ? { awayTeamLogo } : {}),
    ...(Object.keys(links).length > 0 ? { links } : {}),
  };
}

/**
 * Fill the values the MAC calendar feed does not carry: the two team logos and
 * the ESPN game page. The details page calls this before it shows a game.
 * It stops at once when the game already has all of them.
 */
const enrichInFlight = new Map<string, Promise<Game | null>>();
const lastEnrichAttempt = new Map<string, number>();
const ENRICH_MIN_MS = 10 * 60 * 1000;

export async function enrichGameFromEspn(gameId: string): Promise<Game | null> {
  const game = gameScheduleService.getGameById(gameId);
  if (!game) return null;
  if (game.id.startsWith("espn-") || game.id.startsWith("ncaa-")) return game;
  if (game.homeTeamLogo && game.awayTeamLogo && game.links?.espn) return game;

  const running = enrichInFlight.get(gameId);
  if (running) return running;
  const now = Date.now();
  if (now - (lastEnrichAttempt.get(gameId) ?? 0) < ENRICH_MIN_MS) return game;
  lastEnrichAttempt.set(gameId, now);

  const task = (async () => {
    try {
      // A shared scoreboard cache is enough here: a logo never changes quickly.
      const update = await fetchEspnTwinUpdate(game, false);
      if (update) gameScheduleService.updateGame(gameId, update);
    } catch (error: any) {
      console.error(`ESPN enrichment failed for ${gameId}:`, error?.message);
    }
    return gameScheduleService.getGameById(gameId) ?? game;
  })().finally(() => {
    if (enrichInFlight.get(gameId) === task) enrichInFlight.delete(gameId);
  });
  enrichInFlight.set(gameId, task);
  return task;
}

/** One provider update for any game id shape: ESPN, NCAA or MAC calendar. */
function fetchLiveUpdate(game: Game): Promise<Partial<Game> | null> {
  if (game.id.startsWith("espn-")) return fetchEspnLiveUpdate(game);
  if (game.id.startsWith("ncaa-")) return fetchNcaaLiveUpdate(game);
  return fetchEspnTwinUpdate(game);
}

// A details page can be opened more than once. Keep provider calls to one per
// game per this window, and let readers who ask during a refresh wait for the
// same request instead of getting the old copy.
const REFRESH_MIN_MS = 15_000;
const lastRefresh = new Map<string, number>();
const inFlightRefreshes = new Map<string, Promise<RefreshResult>>();

export interface RefreshResult {
  game: Game | null;
  attempted: boolean;
  refreshed: boolean;
  error?: string;
}

/**
 * Refresh one game from its provider, so the details page shows the live score
 * and the real status instead of the copy cached when the list loaded. A
 * failed refresh keeps the last verified copy and marks it stale.
 */
export async function refreshGameDetailed(gameId: string, force = false): Promise<RefreshResult> {
  const game = gameScheduleService.getGameById(gameId);
  if (!game) return { game: null, attempted: false, refreshed: false };

  const running = inFlightRefreshes.get(gameId);
  if (running) return running;

  const now = Date.now();
  if (!force && now - (lastRefresh.get(gameId) ?? 0) < REFRESH_MIN_MS) {
    return { game, attempted: false, refreshed: false };
  }
  lastRefresh.set(gameId, now);

  const task = (async (): Promise<RefreshResult> => {
    try {
      const update = await fetchLiveUpdate(game);
      if (!update) {
        // The provider has no copy of this game (for example a sport with no
        // score feed). That is not a failed feed, so the game is not marked stale.
        return { game, attempted: true, refreshed: false };
      }
      if (update.stale === true) {
        // The shared scoreboard path failed over to its saved copy, so this
        // refresh did not get fresh provider data. Keep the current verified
        // record and mark an unfinished game stale.
        if (game.status !== "final" && game.status !== "cancelled") {
          gameScheduleService.updateGame(gameId, { stale: true });
        }
        return {
          game: gameScheduleService.getGameById(gameId) ?? game,
          attempted: true,
          refreshed: false,
          error: "The score feed did not answer.",
        };
      }
      gameScheduleService.updateGame(gameId, update);
      return {
        game: gameScheduleService.getGameById(gameId) ?? game,
        attempted: true,
        refreshed: true,
      };
    } catch (error: any) {
      const message = error instanceof Error ? error.message : "Game refresh failed";
      console.error(`Game refresh failed for ${gameId}:`, message);
      recordError("game-refresh", error, { gameId });
      if (game.status !== "final" && game.status !== "cancelled") {
        gameScheduleService.updateGame(gameId, { stale: true });
      }
      return {
        game: gameScheduleService.getGameById(gameId) ?? game,
        attempted: true,
        refreshed: false,
        error: message,
      };
    }
  })();
  inFlightRefreshes.set(gameId, task);
  try {
    return await task;
  } finally {
    if (inFlightRefreshes.get(gameId) === task) inFlightRefreshes.delete(gameId);
  }
}

export async function refreshGame(gameId: string, force = false): Promise<Game | null> {
  return (await refreshGameDetailed(gameId, force)).game;
}

/** Clear the refresh throttle. Used by checks so they can refresh at once. */
export function resetLiveRefreshForTests(): void {
  lastRefresh.clear();
  inFlightRefreshes.clear();
}

function signature(game: Game): string {
  return [
    game.status,
    game.statusDetail ?? "",
    game.stale ? "stale" : "",
    game.homeTeamScore,
    game.awayTeamScore,
    game.clock,
    game.period,
    game.periodDetail,
    game.situation,
    game.possession ?? "",
    game.homeTimeouts ?? "",
    game.awayTimeouts ?? "",
  ].join("|");
}

/**
 * Live board watching.
 *
 * A page load asks for the day's scoreboard once. If that board holds a game in
 * progress, or a game that starts soon, the server keeps watching that whole
 * board. One scoreboard call covers every game on it, so a list of live games
 * costs about two calls a minute, not one call per game. Changed games are sent
 * to every open page over the WebSocket, so the Scores list updates itself.
 */

export const BOARD_POLL_MS = 30_000;
/** Start watching this long before a game starts. */
const BOARD_LEAD_MS = 30 * 60 * 1000;
/** Give up on a board this long after its last game started. */
const BOARD_TAIL_MS = 4 * 60 * 60 * 1000;
/** Stop a board after this many empty or failed polls in a row. */
const BOARD_MAX_MISSES = 3;

interface WatchedBoard {
  sportId: string;
  date: string;
  misses: number;
}

type BoardListener = (game: Game) => void;

const boards = new Map<string, WatchedBoard>();
const boardListeners = new Set<BoardListener>();
let boardTimer: NodeJS.Timeout | null = null;
let boardPolling = false;

/** Called for every game whose score, clock or period changed on a watched board. */
export function onBoardUpdate(listener: BoardListener): () => void {
  boardListeners.add(listener);
  return () => {
    boardListeners.delete(listener);
  };
}

function emitBoard(game: Game): void {
  for (const listener of Array.from(boardListeners)) {
    try {
      listener(game);
    } catch (error) {
      console.error("Board update listener failed:", error);
    }
  }
}

function localDateKey(date = new Date()): string {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function ensureBoardTimer(): void {
  if (boardTimer) return;
  boardTimer = setInterval(() => {
    void pollBoards();
  }, BOARD_POLL_MS);
  boardTimer.unref?.();
}

function stopBoardTimerIfIdle(): void {
  if (boards.size > 0 || !boardTimer) return;
  clearInterval(boardTimer);
  boardTimer = null;
}

function boardWanted(game: Pick<ScoreGame, "status" | "startTime" | "scheduledTime">): boolean {
  if (game.status === "live" || game.status === "delayed" || game.status === "suspended") return true;
  if (game.status !== "scheduled") return false;

  const start = new Date(game.startTime || game.scheduledTime || "").getTime();
  if (!Number.isFinite(start)) return false;
  const now = Date.now();
  return start - now < BOARD_LEAD_MS && now - start < BOARD_TAIL_MS;
}

/**
 * Remember the boards that hold a live or soon-to-start game. Call this with
 * the games a scores request returned, so the list can refresh itself.
 */
export function watchScoreboards(games: ScoreGame[], date?: string): void {
  const day = date && /^\d{8}$/.test(date) ? date : localDateKey();
  for (const game of games) {
    if (!game?.sportId || !boardWanted(game)) continue;
    const key = `${game.sportId}:${day}`;
    if (boards.has(key)) continue;
    boards.set(key, { sportId: game.sportId, date: day, misses: 0 });
    console.log(`Live board watch added: ${game.sportId} ${day}`);
  }
  if (boards.size > 0) ensureBoardTimer();
}

export function getWatchedBoards(): Array<{ sportId: string; date: string }> {
  return Array.from(boards.values()).map(({ sportId, date }) => ({ sportId, date }));
}

function keepBoard(games: ScoreGame[]): boolean {
  const now = Date.now();
  return games.some((game) => {
    if (boardWanted(game)) return true;
    // A game that is late, delayed or suspended can still resume, so keep its
    // board for a while, but only while it is still an active game.
    if (!["scheduled", "live", "delayed", "suspended"].includes(game.status)) return false;
    const start = new Date(game.startTime || game.scheduledTime || "").getTime();
    return Number.isFinite(start) && now - start < BOARD_TAIL_MS;
  });
}

/** Only the values a scoreboard can change, so a null never wipes a real score. */
function boardPatch(game: ScoreGame, existing: Game): Partial<Game> {
  const hasScores = game.status === "live" || game.status === "final";
  return {
    // Keep the provider source on the cached record, so a verified final from
    // the board is protected from later schedule or stale refreshes.
    dataSource: game.dataSource,
    status: game.status,
    ...(game.statusDetail ? { statusDetail: game.statusDetail } : {}),
    stale: Boolean(game.stale),
    lastUpdated: game.lastUpdated || new Date().toISOString(),
    homeTeamScore: hasScores ? game.homeTeamScore ?? existing.homeTeamScore : existing.homeTeamScore,
    awayTeamScore: hasScores ? game.awayTeamScore ?? existing.awayTeamScore : existing.awayTeamScore,
    clock: game.status === "live" ? game.clock ?? existing.clock : undefined,
    period: hasScores ? game.period ?? existing.period : undefined,
    periodDetail: game.status === "live" ? game.periodDetail ?? existing.periodDetail : undefined,
    situation: game.status === "live" ? game.situation ?? existing.situation : undefined,
    ...(isFootballSport(game.sportId)
      ? {
          possession: game.status === "live" ? game.possession ?? null : null,
          homeTimeouts: game.status === "live" ? game.homeTimeouts ?? null : null,
          awayTimeouts: game.status === "live" ? game.awayTimeouts ?? null : null,
        }
      : {}),
  };
}

function markBoardGamesStale(board: WatchedBoard): void {
  // The board date can be the reader's local day, which can differ from the
  // server's day. Every live game of this sport is on the board that failed.
  for (const game of gameScheduleService.getRecentGames(48)) {
    if (game.sportId !== board.sportId || game.status !== "live" || game.stale) continue;
    const before = signature(game);
    gameScheduleService.updateGame(game.id, { stale: true });
    const after = gameScheduleService.getGameById(game.id);
    if (after && signature(after) !== before) emitBoard(after);
  }
}

function findExistingBoardGame(game: ScoreGame): Game | undefined {
  const direct = gameScheduleService.getGameById(game.id);
  if (direct) return direct;
  // A provider change can switch the kept id (for example from an ESPN live
  // copy to an NCAA final copy). Keep the cached record and its shared link,
  // and reconcile the two copies by the same matching rule used everywhere.
  return gameScheduleService
    .getRecentGames(48)
    .find((candidate) => gamesDescribeSameEvent(candidate, game));
}

async function pollBoards(): Promise<void> {
  if (boardPolling || boards.size === 0) return;
  boardPolling = true;
  try {
    for (const [key, board] of Array.from(boards.entries())) {
      try {
        // Use the same scoreboard path as the list and the alert check. It
        // reconciles ESPN and NCAA, merges verified finals and keeps the last
        // verified snapshot when a provider fails.
        const result = await getScoreboard([board.sportId], board.date, { fresh: true });
        const games = result.games;
        const freshGames = games.filter((game) => !game.stale);

        if (result.unavailable || freshGames.length === 0) {
          board.misses += 1;
          if (board.misses >= 2) markBoardGamesStale(board);
          if (board.misses >= BOARD_MAX_MISSES) boards.delete(key);
          continue;
        }
        board.misses = 0;

        for (const game of freshGames) {
          const existing = findExistingBoardGame(game);
          if (!existing) {
            // A game that just appeared on the board. Cache it so its shared
            // game link can open, then update it on a later poll.
            gameScheduleService.cacheGames([
              {
                ...game,
                homeTeamScore: game.homeTeamScore ?? undefined,
                awayTeamScore: game.awayTeamScore ?? undefined,
              },
            ]);
            continue;
          }
          if (existing.status === "final" || existing.status === "cancelled") continue;

          const before = signature(existing);
          gameScheduleService.updateGame(existing.id, boardPatch(game, existing));
          const after = gameScheduleService.getGameById(existing.id);
          if (after && signature(after) !== before) emitBoard(after);
        }

        // One provider may have failed while another answered. Mark only the
        // cached games that came back as stale from the failed feed.
        if (result.stale) {
          for (const staleGame of games.filter((game) => game.stale)) {
            const existing = findExistingBoardGame(staleGame);
            if (!existing || existing.status !== "live" || existing.stale) continue;
            const before = signature(existing);
            gameScheduleService.updateGame(existing.id, { stale: true });
            const after = gameScheduleService.getGameById(existing.id);
            if (after && signature(after) !== before) emitBoard(after);
          }
        }

        if (!keepBoard(games)) boards.delete(key);
      } catch (error: any) {
        console.error(`Scoreboard watch failed for ${board.sportId}:`, error?.message);
        recordError("scoreboard-watch", error, { sportId: board.sportId, date: board.date });
        board.misses += 1;
        if (board.misses >= 2) markBoardGamesStale(board);
        if (board.misses >= BOARD_MAX_MISSES) boards.delete(key);
      }
    }
  } finally {
    boardPolling = false;
    stopBoardTimerIfIdle();
  }
}

/** Run one board poll now. Used by checks instead of waiting for the timer. */
export async function pollBoardsForTests(): Promise<void> {
  await pollBoards();
}

/** Stop watching boards and clear the timer. Used by checks. */
export function resetBoardWatchForTests(): void {
  boards.clear();
  boardListeners.clear();
  if (boardTimer) {
    clearInterval(boardTimer);
    boardTimer = null;
  }
}

/** Short text for a lock screen, e.g. "Inning 7" or "3rd Quarter". */
export function periodLabel(game: Game): string {
  if (game.status === "final") return "Final";
  if (game.status === "scheduled") return "Scheduled";
  if (game.status !== "live") return game.statusDetail || statusLabel(game.status);
  if (!game.period && !game.periodDetail) return "Live";

  const sport = (game.sportId || "").toLowerCase();
  const period = typeof game.period === "number" ? game.period : Number(game.period);

  if (sport.includes("baseball") || sport.includes("softball")) {
    const half = (game.periodDetail || "").toLowerCase();
    const side = half.includes("top") ? "Top " : half.includes("bot") ? "Bottom " : "";
    if (!Number.isFinite(period) || period <= 0) return game.periodDetail || "Live";
    return side ? `${side}${ordinal(period)}` : `${ordinal(period)} Inning`;
  }
  if (sport.includes("football")) {
    return Number.isFinite(period) && period > 0 ? `${ordinal(period)} Quarter` : "Live";
  }
  if (sport.includes("bball") || sport.includes("basketball")) {
    if (!Number.isFinite(period) || period < 1) return game.periodDetail || "Live";
    // Men play halves; the women's game has four quarters, so do not guess
    // "overtime" from the number alone.
    if (period <= 2) return `${ordinal(period)} Half`;
    return `Period ${period}`;
  }
  if (sport.includes("hockey") || sport.includes("soccer") || sport.includes("lacrosse")) {
    return Number.isFinite(period) && period > 0 ? `${ordinal(period)} Half` : game.periodDetail || "Live";
  }
  if (sport.includes("volleyball")) {
    return Number.isFinite(period) && period > 0 ? `Set ${period}` : "Live";
  }
  return game.periodDetail || (Number.isFinite(period) && period > 0 ? `Period ${period}` : "Live");
}

function ordinal(value: number): string {
  const suffix = value % 100 >= 11 && value % 100 <= 13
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

export interface LockScreenScore {
  gameId: string;
  sportId: string;
  awayTeam: string;
  homeTeam: string;
  awayScore: number | null;
  homeScore: number | null;
  status: Game["status"];
  periodLabel: string;
  clock?: string;
  situation?: string;
  dataSource?: string;
  statusDetail?: string;
  stale: boolean;
  updatedAt: string;
}

/** Small payload for a phone notification or an Apple Live Activity. */
export function toLockScreenScore(game: Game): LockScreenScore {
  return {
    gameId: game.id,
    sportId: game.sportId,
    awayTeam: game.awayTeamName ?? game.awayTeam ?? "Away",
    homeTeam: game.homeTeamName ?? game.homeTeam ?? "Home",
    awayScore: game.awayTeamScore ?? game.awayScore ?? null,
    homeScore: game.homeTeamScore ?? game.homeScore ?? null,
    status: game.status,
    periodLabel: periodLabel(game),
    clock: game.clock,
    situation: game.situation,
    dataSource: game.dataSource,
    statusDetail: game.statusDetail,
    stale: Boolean(game.stale),
    updatedAt: game.lastUpdated || new Date().toISOString(),
  };
}
