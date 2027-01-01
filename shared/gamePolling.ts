import type { Game, GameStatus } from "@shared/schema";

/**
 * One polling rule for Game Details, used by both the server and the app.
 *
 * Only live games, delayed/suspended games and games close to their start time
 * can still change. A final, cancelled or postponed game stops at once.
 * "Refreshing" only makes a still-active game faster; it never wakes a game
 * that has concluded.
 */
const PENDING_BEFORE_START_MS = 3 * 60 * 60 * 1000;
const PENDING_AFTER_START_MS = 6 * 60 * 60 * 1000;

const ACTIVE_STATUSES: ReadonlySet<GameStatus> = new Set<GameStatus>(["live", "delayed", "suspended"]);

type GameTiming = Pick<Game, "status" | "startTime" | "scheduledTime">;

function startMs(game: GameTiming): number {
  return new Date(game.startTime || game.scheduledTime || "").getTime();
}

/** True when a scheduled game is close enough to start to be pending. */
export function isGamePendingWindow(game: GameTiming, now = Date.now()): boolean {
  if (game.status !== "scheduled") return false;
  const start = startMs(game);
  if (!Number.isFinite(start)) return false;
  return now >= start - PENDING_BEFORE_START_MS && now <= start + PENDING_AFTER_START_MS;
}

/** True when Game Details should ask the server to refresh this game. */
export function shouldRefreshGameDetails(game: GameTiming, now = Date.now()): boolean {
  if (ACTIVE_STATUSES.has(game.status)) return true;
  return isGamePendingWindow(game, now);
}

/** Delay before the next Game Details request, or false to stop polling. */
export function gameDetailsPollMs(
  game: (GameTiming & { refreshing?: boolean }) | undefined | null,
  now = Date.now(),
): number | false {
  if (!game) return false;
  if (!ACTIVE_STATUSES.has(game.status) && !isGamePendingWindow(game, now)) return false;
  if (game.refreshing) return 2500;
  if (ACTIVE_STATUSES.has(game.status)) return 15 * 1000;
  return 60 * 1000;
}
