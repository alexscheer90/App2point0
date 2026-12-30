import type { Game } from "@shared/schema";
import { gamesDescribeSameEvent } from "@shared/gameMatching";
import {
  checkNotificationFrequency,
  isWithinQuietHours,
  notificationEventMatches,
  preferencesForSubscription,
  type NotificationEvent,
} from "@shared/notifications";
import { gameScheduleService } from "./gameScheduleService";
import { resolveGameMedia } from "./gameMediaService";
import { getScoreboard } from "./scoreboardService";
import type { ScoreGame } from "./espnScoreboardService";
import {
  getRecentDeliveryHistory,
  listSubscriptions,
  markGameAlertSent,
  recordAlertDelivery,
  recordNotificationDelivery,
  removeSubscriptionById,
  wasAlertDeliveredTo,
  wasGameAlertSent,
  type PushSubscriptionRecord,
} from "./pushStore";
import { sendPushToSubscription, type PushMessage } from "./pushService";

export type GameAlertSendResult = "sent" | "gone" | "failed" | "skipped";
export type GameAlertSender = (
  subscription: PushSubscriptionRecord,
  message: PushMessage,
) => Promise<GameAlertSendResult>;
/**
 * Returns true (or "live") only when a live score feed confirms the game is
 * in progress. "pending" keeps checking for a delayed start; "ended" stops
 * checking a game that is already final or cancelled.
 */
export type GameLiveVerifierResult = boolean | "live" | "pending" | "ended";
export type GameLiveVerifier = (game: Game) => Promise<GameLiveVerifierResult>;

/**
 * Game-start alerts.
 *
 * A timer checks the cached MAC calendar for football, men's and women's
 * basketball, baseball and softball games that are due to start. Before an
 * alert goes out, the score feeds must confirm that the game is in progress, so
 * a delayed game does not send a false start alert. Each alert subscription that
 * follows either school gets one alert. The alert opens /games/:id?listen=1,
 * which starts the radio stream.
 */

const GAME_ALERT_SPORTS = ["football", "mbball", "wbball", "baseball", "softball"] as const;

const SPORT_LABELS: Record<string, string> = {
  football: "Football",
  mbball: "Men's Basketball",
  wbball: "Women's Basketball",
  baseball: "Baseball",
  softball: "Softball",
};

const CHECK_INTERVAL_MS = 60 * 1000;
const FIRST_CHECK_DELAY_MS = 20 * 1000;
// A delayed game is still a candidate for this long after its scheduled start.
// The score feed's live status still decides when (or whether) the alert goes
// out, so a 20-minute weather delay does not miss its start notification.
const GAME_START_WINDOW_MS = 6 * 60 * 60 * 1000;

// A test alert picks a real game near now that has a radio stream. A followed
// school's game comes first. The scan stops after a few tries so the button
// does not wait on every provider.
const TEST_LOOKBACK_MS = 4 * 60 * 60 * 1000;
const TEST_LOOKAHEAD_MS = 7 * 24 * 60 * 60 * 1000;
const TEST_CANDIDATES = 4;
const TEST_TIME_BUDGET_MS = 12_000;

function isGameAlertSport(sportId: string | undefined): boolean {
  return (GAME_ALERT_SPORTS as readonly string[]).includes(sportId ?? "");
}

// ESPN and NCAA ids are copies cached for the details page, not the calendar game.
function isCalendarGame(game: Game): boolean {
  return Boolean(game.id) && !game.id.startsWith("espn-") && !game.id.startsWith("ncaa-");
}

function gamePath(gameId: string): string {
  return `/games/${encodeURIComponent(gameId)}?listen=1`;
}

function teamName(game: Game, side: "home" | "away"): string {
  const name =
    side === "home" ? game.homeTeamName || game.homeTeam : game.awayTeamName || game.awayTeam;
  if (name && name.trim()) return name.trim();
  return side === "home" ? game.homeTeamId : game.awayTeamId;
}

function startTime(game: Game): number {
  return Date.parse(game.startTime || game.scheduledTime || "");
}

/** YYYYMMDD in the conference's Eastern time zone. */
function easternDateKey(ms: number): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(ms));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}${part("month")}${part("day")}`;
}

function previousDateKey(key: string): string {
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(4, 6));
  const day = Number(key.slice(6, 8));
  const previous = new Date(Date.UTC(year, month - 1, day - 1));
  return `${previous.getUTCFullYear()}${String(previous.getUTCMonth() + 1).padStart(2, "0")}${String(
    previous.getUTCDate(),
  ).padStart(2, "0")}`;
}

/**
 * Build a verifier for one alert pass. It reads each needed sport board once,
 * and only accepts a fresh game whose provider status is live. A delayed,
 * scheduled, final or stale copy is not enough to say the game is underway.
 */
export function createLiveGameVerifier(): GameLiveVerifier {
  const boardCache = new Map<string, Promise<ScoreGame[]>>();
  const getBoard = (sportId: string, date: string) => {
    const key = `${sportId}:${date}`;
    let board = boardCache.get(key);
    if (!board) {
      board = getScoreboard([sportId], date, { fresh: true })
        .then((result) => result.games)
        .catch(() => [] as ScoreGame[]);
      boardCache.set(key, board);
    }
    return board;
  };

  return async (game: Game) => {
    if (!isGameAlertSport(game.sportId)) return false;
    const start = startTime(game);
    if (!Number.isFinite(start)) return false;
    const day = easternDateKey(start);
    for (const date of [day, previousDateKey(day)]) {
      const games = await getBoard(game.sportId, date);
      const match = games.find((candidate) => gamesDescribeSameEvent(game, candidate));
      if (!match) continue;
      if (match.status === "live" && !match.stale) return "live";
      if (match.status === "final" || match.status === "cancelled") return "ended";
      return "pending";
    }
    return "pending";
  };
}

async function canPlayRadio(game: Game): Promise<boolean> {
  try {
    const media = await resolveGameMedia(game);
    return Boolean(media.audio?.available && media.audio.streamUrl);
  } catch {
    return false;
  }
}

function buildMessage(
  game: Game,
  hasRadio: boolean,
  options: { test?: boolean } = {},
): PushMessage {
  const away = teamName(game, "away");
  const home = teamName(game, "home");
  const sport = SPORT_LABELS[game.sportId] ?? "Game";

  return {
    title: options.test ? `Test alert: ${away} at ${home}` : `${away} at ${home} is underway`,
    body: hasRadio
      ? `${sport} · Tap to listen to the radio call and see the live score.`
      : `${sport} · Tap for the live score.`,
    url: gamePath(game.id),
    gameId: game.id,
    tag: options.test ? `test-${game.id}` : `game-${game.id}`,
    category: options.test ? "test" : "game_start",
    eventKey: options.test ? undefined : `game:${game.id}:start`,
  };
}

function gameStartEvent(game: Game): Pick<NotificationEvent, "category" | "schoolIds" | "sportId" | "gameId"> {
  return {
    category: "game_start",
    schoolIds: Array.from(new Set([game.homeTeamId, game.awayTeamId].filter(Boolean))),
    sportId: game.sportId,
    gameId: game.id,
  };
}

/**
 * Games that have just started. The MAC calendar marks a game "final" as soon
 * as its start time passes (it carries no live state), so "final" is not a
 * reason to skip a game here. Only games with a start time inside the window
 * are returned.
 */
function selectGamesStarting(games: Game[], now: number): Game[] {
  return games.filter((game) => {
    if (!isCalendarGame(game) || !isGameAlertSport(game.sportId)) return false;
    if (game.status === "cancelled" || game.status === "postponed") return false;
    if (!game.homeTeamId || !game.awayTeamId) return false;
    const start = startTime(game);
    return Number.isFinite(start) && start <= now && now - start <= GAME_START_WINDOW_MS;
  });
}

let checking = false;

/**
 * One pass of the alert check. Runs on the timer, and can be called directly
 * to test the rules. Returns how many games were eligible and how many alerts
 * were delivered.
 */
export async function runGameStartAlertCheck(
  now = Date.now(),
  sendAlert: GameAlertSender = sendPushToSubscription,
  verifyLive: GameLiveVerifier = createLiveGameVerifier(),
): Promise<{ games: number; sent: number }> {
  if (checking) return { games: 0, sent: 0 };
  checking = true;
  try {
    const subscriptions = await listSubscriptions();
    const candidates = selectGamesStarting(gameScheduleService.getRecentGames(6), now);
    const games = [];
    for (const game of candidates) {
      if (!(await wasGameAlertSent(game.id))) games.push(game);
    }
    let sent = 0;
    let liveGames = 0;

    for (const game of games) {
      const event = gameStartEvent(game);
      const targets = subscriptions.filter((sub) =>
        notificationEventMatches(preferencesForSubscription(sub.preferences, sub.schools), event),
      );

      if (targets.length === 0) {
        // Nobody follows either school. Remember the game so a reader who turns
        // alerts on later does not get a late alert for it.
        await markGameAlertSent(game.id);
        continue;
      }

      // Wait for a verified live status. A delayed game stays open so a later
      // check can alert when it truly starts inside the window. A game the feed
      // already marks final or cancelled is closed without an alert.
      let state: GameLiveVerifierResult = "pending";
      try {
        state = await verifyLive(game);
      } catch {
        state = "pending";
      }
      if (state === "ended") {
        await markGameAlertSent(game.id);
        continue;
      }
      if (state !== true && state !== "live") continue;
      liveGames += 1;

      const message = buildMessage(game, await canPlayRadio(game));
      let pending = 0;
      for (const target of targets) {
        // A device that already got this alert, or whose token is gone, is
        // skipped. A failed device is retried on its own on the next tick.
        if (await wasAlertDeliveredTo(game.id, target.id)) continue;

        const prefs = preferencesForSubscription(target.preferences, target.schools);
        // Quiet hours suppress non-urgent alerts. A suppressed game start is
        // closed for this device so a later tick cannot flood it after quiet hours.
        if (isWithinQuietHours(prefs, new Date(now))) {
          await recordNotificationDelivery(game.id, target.id, "game_start", "suppressed");
          continue;
        }
        // Frequency limits apply to the new preference object. Legacy 2.0.x
        // subscriptions kept their existing one-alert-per-game behavior.
        if (target.preferences) {
          const history = await getRecentDeliveryHistory(target.id, now - 60 * 60 * 1000);
          const limit = checkNotificationFrequency(prefs, history, "game_start", now);
          if (!limit.allowed) {
            await recordNotificationDelivery(game.id, target.id, "game_start", "suppressed");
            continue;
          }
        }

        const result = await sendAlert(target, message);
        if (result === "sent") {
          await recordAlertDelivery(game.id, target.id, "sent");
          await recordNotificationDelivery(game.id, target.id, "game_start", "sent");
          sent += 1;
        } else if (result === "gone") {
          await recordAlertDelivery(game.id, target.id, "gone");
          await recordNotificationDelivery(game.id, target.id, "game_start", "gone");
          await removeSubscriptionById(target.id);
        } else if (result === "failed") {
          await recordAlertDelivery(game.id, target.id, "failed");
          await recordNotificationDelivery(game.id, target.id, "game_start", "failed");
          pending += 1;
        } else {
          // Skipped because this server has no key for that platform yet. It
          // stays open so a later tick can try that device again.
          await recordAlertDelivery(game.id, target.id, "skipped");
          await recordNotificationDelivery(game.id, target.id, "game_start", "skipped");
          pending += 1;
        }
      }
      // Mark the game complete only when no target still needs a retry. A
      // partial failure stays open, and the next minute retries just the
      // devices that did not receive it.
      if (pending === 0) await markGameAlertSent(game.id);
    }

    return { games: liveGames, sent };
  } finally {
    checking = false;
  }
}

export interface TestAlert {
  gameId: string;
  message: PushMessage;
}

/**
 * Build a test alert for one reader. It picks a real game near now that has a
 * playable radio stream, preferring a game with a school the reader follows.
 * Returns null when no such game is ready.
 */
export async function buildTestAlert(schools: string[]): Promise<TestAlert | null> {
  const now = Date.now();
  const deadline = now + TEST_TIME_BUDGET_MS;

  const candidates = gameScheduleService
    .getRecentGames(7 * 24)
    .filter((game) => {
      if (!isCalendarGame(game) || !isGameAlertSport(game.sportId)) return false;
      if (!game.homeTeamId || !game.awayTeamId || !game.links?.s_audio) return false;
      const start = startTime(game);
      return (
        Number.isFinite(start) &&
        start >= now - TEST_LOOKBACK_MS &&
        start <= now + TEST_LOOKAHEAD_MS
      );
    })
    .map((game) => {
      const start = startTime(game);
      return {
        game,
        followed: schools.includes(game.homeTeamId) || schools.includes(game.awayTeamId),
        live: start <= now,
        distance: Math.abs(start - now),
      };
    })
    .sort(
      (a, b) =>
        Number(b.followed) - Number(a.followed) ||
        Number(b.live) - Number(a.live) ||
        a.distance - b.distance,
    )
    .slice(0, TEST_CANDIDATES);

  for (const { game } of candidates) {
    if (Date.now() > deadline) break;
    if (!(await canPlayRadio(game))) continue;
    return { gameId: game.id, message: buildMessage(game, true, { test: true }) };
  }
  return null;
}

let timer: NodeJS.Timeout | null = null;

/** Start the once-a-minute check. Safe to call more than once. */
export function startGameStartAlertsWatcher(): void {
  if (timer) return;
  const tick = () => {
    void runGameStartAlertCheck().catch((error) => {
      console.error(
        "Game-start alert check failed:",
        error instanceof Error ? error.message : error,
      );
    });
  };
  const first = setTimeout(tick, FIRST_CHECK_DELAY_MS);
  first.unref?.();
  timer = setInterval(tick, CHECK_INTERVAL_MS);
  timer.unref?.();
}
