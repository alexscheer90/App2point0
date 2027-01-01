import type { Game, NewsItem } from "@shared/schema";
import { isConferenceMatchup } from "@shared/conferenceMembership";
import { gamesDescribeSameEvent } from "@shared/gameMatching";
import {
  checkNotificationFrequency,
  isNotificationEventFresh,
  isWithinQuietHours,
  notificationEventMatches,
  notificationTag,
  notificationUrlFor,
  preferencesForSubscription,
  type NotificationCategory,
  type NotificationEvent,
  type NotificationPreferences,
} from "@shared/notifications";
import { PODCAST_FEEDS, type PodcastFeedId } from "@shared/podcasts";
import { liveActivitySportLabel } from "@shared/liveActivities";
import { gameScheduleService } from "./gameScheduleService";
import { periodLabel, watchScoreboards } from "./liveScoreService";
import { scoreSourcesForSport } from "./scoreboardService";
import { fetchNews } from "./newsService";
import { fetchNationalNews } from "./nationalNewsService";
import { getHighlightsSnapshot } from "./highlightsService";
import { getPodcastFeed } from "./podcastFeedService";
import {
  getRecentDeliveryHistory,
  hasNotificationEvent,
  listSubscriptions,
  markNotificationEventProcessed,
  recordNotificationDelivery,
  removeSubscriptionById,
  wasNotificationHandledFor,
  type PushSubscriptionRecord,
} from "./pushStore";
import {
  sendPushToSubscription,
  type PushMessage,
  type PushSendResult,
} from "./pushService";

/**
 * Notification engine for 2.1.0.
 *
 * One pass runs every minute. Game reminders and schedule changes come from
 * the cached MAC calendar. Live score, period and final alerts come from fresh
 * verified scoreboard updates (and from the periodic transition scan). News,
 * national coverage and media releases are polled only while at least one
 * device has that category on, and the first poll in a process is a baseline
 * so a deployment never sends old stories.
 *
 * Every event passes the same gates: fresh source time, global dedupe,
 * per-device preference match, quiet hours, frequency limits, per-device
 * dedupe, then one shared send path. No score or status is invented.
 */

export type NotificationSender = (
  subscription: PushSubscriptionRecord,
  message: PushMessage,
) => Promise<PushSendResult>;

export interface PodcastRelease {
  feedId: string;
  key: string;
  title: string;
  publishedAt: string;
  url?: string;
}

export interface NotificationEngineOptions {
  sendAlert?: NotificationSender;
  subscriptions?: PushSubscriptionRecord[];
  games?: Game[];
  fetchSchoolNews?: () => Promise<NewsItem[]>;
  fetchNationalNews?: () => Promise<NewsItem[]>;
  fetchHighlights?: () => Promise<Array<{ videoId: string; title: string; publishedAt: string }>>;
  fetchPodcasts?: () => Promise<PodcastRelease[]>;
  forceProviders?: boolean;
  watchBoards?: boolean;
}

export interface NotificationEngineResult {
  events: number;
  sent: number;
  gamesWatched: number;
  reminders: number;
  scheduleChanges: number;
  gameUpdates: number;
  newsItems: number;
  mediaItems: number;
}

const CHECK_INTERVAL_MS = 60 * 1000;
const FIRST_CHECK_DELAY_MS = 25 * 1000;
const GAME_SCAN_HOURS = 48;
const BOARD_LEAD_MS = 30 * 60 * 1000;
const BOARD_TAIL_MS = 6 * 60 * 60 * 1000;
const REMINDER_LEAD_MS = 30 * 60 * 1000;
const PROVIDER_POLL_MS = 15 * 60 * 1000;
const SEND_CONCURRENCY = 4;

const FULL_MEMBER_NAMES: Record<string, string> = {
  akron: "Akron",
  ballstate: "Ball State",
  bowlinggreen: "Bowling Green",
  buffalo: "Buffalo",
  centralmichigan: "Central Michigan",
  easternmichigan: "Eastern Michigan",
  kentstate: "Kent State",
  massachusetts: "Massachusetts",
  miamioh: "Miami (OH)",
  ohio: "Ohio",
  toledo: "Toledo",
  westernmichigan: "Western Michigan",
};

const PODCAST_SCHOOLS: Partial<Record<string, string>> = {
  "ballstate-of-the-union-podcast": "ballstate",
  "this-week-in-ball-state-sports": "ballstate",
  "bgsu-ziggycast": "bowlinggreen",
  bobcattracks: "ohio",
  sportsbeat: "ohio",
  "midnight-blue-gold-launchpad": "toledo",
};

const PODCAST_LABELS: Record<string, string> = {
  "ballstate-of-the-union-podcast": "Ball State of the Union",
  "bgsu-ziggycast": "BGSU ZiggyCast",
  bobcattracks: "Bobcat Tracks",
  "call-to-maction": "Call to MACtion",
  "mac-sports-connection": "MAC Sports Connection",
  "midnight-blue-gold-launchpad": "Midnight Blue & Gold Launchpad",
  sportsbeat: "SportsBeat",
  "this-week-in-ball-state-sports": "This Week in Ball State Sports",
};

const STATUS_WORDS: Record<string, string> = {
  postponed: "Postponed",
  cancelled: "Canceled",
  delayed: "Delayed",
  suspended: "Suspended",
};

interface GameTracker {
  status: Game["status"];
  startTime: string;
  scoreKey: string;
  periodKey: string;
}

interface EngineState {
  deployedAt: number;
  lastCheckAt: number;
  checking: boolean;
  gameStates: Map<string, GameTracker>;
  seenNews: Set<string>;
  seenNational: Set<string>;
  seenMedia: Set<string>;
  seedGames: Set<string>;
  newsBaselineDone: boolean;
  nationalBaselineDone: boolean;
  highlightsBaselineDone: boolean;
  podcastsBaselineDone: boolean;
  lastNewsPollAt: number;
  lastNationalPollAt: number;
  lastMediaPollAt: number;
  lastResult: NotificationEngineResult;
  timer: NodeJS.Timeout | null;
  firstTimer: NodeJS.Timeout | null;
}

function newState(): EngineState {
  return {
    deployedAt: Date.now(),
    lastCheckAt: 0,
    checking: false,
    gameStates: new Map(),
    seenNews: new Set(),
    seenNational: new Set(),
    seenMedia: new Set(),
    seedGames: new Set(),
    newsBaselineDone: false,
    nationalBaselineDone: false,
    highlightsBaselineDone: false,
    podcastsBaselineDone: false,
    lastNewsPollAt: 0,
    lastNationalPollAt: 0,
    lastMediaPollAt: 0,
    lastResult: emptyResult(),
    timer: null,
    firstTimer: null,
  };
}

function emptyResult(): NotificationEngineResult {
  return {
    events: 0,
    sent: 0,
    gamesWatched: 0,
    reminders: 0,
    scheduleChanges: 0,
    gameUpdates: 0,
    newsItems: 0,
    mediaItems: 0,
  };
}

let state: EngineState = newState();
// Event keys that are between the dedupe check and the final delivery record.
// A periodic scan and a websocket score update can see the same score change
// at the same time, so the key must be claimed before any await.
const inFlightEventKeys = new Set<string>();

function isoNow(now: number): string {
  return new Date(now).toISOString();
}

function teamName(game: Game, side: "home" | "away"): string {
  const name =
    side === "home" ? game.homeTeamName || game.homeTeam : game.awayTeamName || game.awayTeam;
  if (name && name.trim()) return name.trim();
  return side === "home" ? game.homeTeamId : game.awayTeamId;
}

function gameSchoolIds(game: Game): string[] {
  return Array.from(new Set([game.homeTeamId, game.awayTeamId].filter(Boolean)));
}

function isCalendarGame(game: Game): boolean {
  return Boolean(game.id) && !game.id.startsWith("espn-") && !game.id.startsWith("ncaa-");
}

function gamePath(gameId: string): string {
  return `/games/${encodeURIComponent(gameId)}`;
}

function startMs(game: Game): number {
  return Date.parse(game.startTime || game.scheduledTime || "");
}

function scoreKey(game: Game): string {
  const away = game.awayTeamScore ?? game.awayScore ?? "";
  const home = game.homeTeamScore ?? game.homeScore ?? "";
  return `${away}-${home}`;
}

function periodKey(game: Game): string {
  return `${game.period ?? ""}|${game.periodDetail ?? ""}`;
}

function trackerFor(game: Game): GameTracker {
  return {
    status: game.status,
    startTime: String(game.startTime || game.scheduledTime || ""),
    scoreKey: scoreKey(game),
    periodKey: periodKey(game),
  };
}

/** Add one game to the in-memory baseline without sending an event. */
export function primeNotificationGameState(game: Game): void {
  if (!game?.id) return;
  state.gameStates.set(game.id, trackerFor(game));
}

function seedGameStatesFromCache(): void {
  for (const game of gameScheduleService.getRecentGames(GAME_SCAN_HOURS)) {
    if (!state.gameStates.has(game.id)) state.gameStates.set(game.id, trackerFor(game));
  }
}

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

function formatEasternTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "the scheduled time";
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString();
  }
}

function clip(value: string | undefined, max: number): string {
  const clean = String(value ?? "").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function sportIdFromLabel(value: string | undefined): string | undefined {
  const raw = (value ?? "").toLowerCase();
  if (!raw) return undefined;
  if (raw.includes("football")) return "football";
  if (raw.includes("women") && raw.includes("basketball")) return "wbball";
  if (raw.includes("men") && raw.includes("basketball")) return "mbball";
  if (raw === "basketball" || raw.includes("basketball")) return "mbball";
  if (raw.includes("baseball")) return "baseball";
  if (raw.includes("softball")) return "softball";
  if (raw.includes("volleyball")) return "wvball";
  if (raw.includes("field hockey")) return "fhockey";
  if (raw.includes("lacrosse")) return "wlax";
  if (raw.includes("soccer")) return "wsoc";
  if (raw.includes("wrestling")) return "wrestling";
  if (raw.includes("gymnastics")) return "gym";
  if (raw.includes("tennis")) return raw.includes("women") ? "wten" : "mten";
  if (raw.includes("golf")) return raw.includes("women") ? "wgolf" : "mgolf";
  if (raw.includes("swim")) return raw.includes("women") ? "wswim" : "mswim";
  if (raw.includes("cross")) return "xc";
  if (raw.includes("track")) return "track";
  return undefined;
}

function schoolsMentionedInTitle(title: string): string[] {
  const lower = title.toLowerCase();
  const found: string[] = [];
  for (const [id, name] of Object.entries(FULL_MEMBER_NAMES)) {
    const needle = name.toLowerCase().replace("(oh)", "").trim();
    if (!needle) continue;
    if (lower.includes(needle) || lower.includes(id)) found.push(id);
  }
  return found;
}

function wantsCategory(subs: PushSubscriptionRecord[], category: NotificationCategory): boolean {
  return subs.some((sub) => {
    const prefs = preferencesForSubscription(sub.preferences, sub.schools);
    return prefs.enabled && prefs.categories[category];
  });
}

function anySubscription(sub: PushSubscriptionRecord, prefs: NotificationPreferences): boolean {
  return (
    prefs.enabled &&
    Object.values(prefs.categories).some(Boolean) &&
    (prefs.scope.conferenceWide ||
      prefs.scope.schools.length > 0 ||
      prefs.scope.events.length > 0 ||
      prefs.categories.conference_news)
  );
}

function addSeen(set: Set<string>, key: string): void {
  set.add(key);
  if (set.size > 6000) {
    const first = set.values().next().value;
    if (typeof first === "string") set.delete(first);
  }
}

function buildGameEvents(game: Game, prev: GameTracker, now: number): NotificationEvent[] {
  if (game.stale) return [];
  const events: NotificationEvent[] = [];
  const sport = game.sportId;
  const home = teamName(game, "home");
  const away = teamName(game, "away");
  const startIso = String(game.startTime || game.scheduledTime || "");
  const schools = gameSchoolIds(game);
  const observed = isoNow(now);
  const abnormal = ["postponed", "cancelled", "delayed", "suspended"].includes(game.status);

  // Schedule changes: a new abnormal status, or a changed start time for a
  // scheduled game. The previous detail is not saved, so only a status or time
  // change starts a new event; repeated scans of the same status stay quiet.
  if (abnormal && game.status !== prev.status) {
    events.push({
      key: `game:${game.id}:schedule:${game.status}:${startIso}`,
      category: "schedule_changes",
      title: `${STATUS_WORDS[game.status] ?? "Schedule change"}: ${away} at ${home}`,
      body: clip(
        [
          liveActivitySportLabel(sport),
          game.statusDetail || "The game status changed. Tap for the latest schedule.",
        ]
          .filter(Boolean)
          .join(" · "),
        180,
      ),
      url: gamePath(game.id),
      tag: notificationTag("schedule_changes", `game-${game.id}`),
      schoolIds: schools,
      sportId: sport,
      gameId: game.id,
      occurredAt: observed,
    });
  } else if (
    !abnormal &&
    game.status === "scheduled" &&
    prev.startTime &&
    startIso &&
    prev.startTime !== startIso
  ) {
    events.push({
      key: `game:${game.id}:schedule:rescheduled:${startIso}`,
      category: "schedule_changes",
      title: `Schedule change: ${away} at ${home}`,
      body: clip(
        `${liveActivitySportLabel(sport)} · Now scheduled for ${formatEasternTime(startIso)}.`,
        180,
      ),
      url: gamePath(game.id),
      tag: notificationTag("schedule_changes", `game-${game.id}`),
      schoolIds: schools,
      sportId: sport,
      gameId: game.id,
      occurredAt: observed,
    });
  }

  // Live score and period changes come only from a fresh verified live record
  // after the engine has already seen this game live.
  if (game.status === "live" && prev.status === "live" && !game.stale) {
    const nextScore = scoreKey(game);
    if (nextScore !== prev.scoreKey && nextScore !== "-") {
      const awayScore = game.awayTeamScore ?? game.awayScore;
      const homeScore = game.homeTeamScore ?? game.homeScore;
      const hasBoth = typeof awayScore === "number" && typeof homeScore === "number";
      const period = periodLabel(game);
      const clock = game.clock && game.clock !== "0:00" ? ` · ${game.clock}` : "";
      events.push({
        key: `game:${game.id}:live:${nextScore}:${periodKey(game)}`,
        category: "live_scores",
        title: hasBoth ? `${away} ${awayScore}, ${home} ${homeScore}` : `Score update: ${away} at ${home}`,
        body: clip(`${liveActivitySportLabel(sport)} · ${period}${clock} · Tap for live details.`, 180),
        url: gamePath(game.id),
        tag: notificationTag("live_scores", `game-${game.id}`),
        schoolIds: schools,
        sportId: sport,
        gameId: game.id,
        occurredAt: observed,
      });
    }

    const nextPeriod = periodKey(game);
    if (nextPeriod !== prev.periodKey && nextPeriod !== "|") {
      const period = periodLabel(game);
      const clock = game.clock && game.clock !== "0:00" ? ` · ${game.clock}` : "";
      events.push({
        key: `game:${game.id}:period:${nextPeriod}`,
        category: "period_updates",
        title: `${away} at ${home}: ${period}`,
        body: clip(`${liveActivitySportLabel(sport)}${clock} · Tap for live details.`, 180),
        url: gamePath(game.id),
        tag: notificationTag("period_updates", `game-${game.id}`),
        schoolIds: schools,
        sportId: sport,
        gameId: game.id,
        occurredAt: observed,
      });
    }
  }

  // Final result: only when a verified fresh copy changes the game to final.
  if (game.status === "final" && prev.status !== "final") {
    const awayScore = game.awayTeamScore ?? game.awayScore;
    const homeScore = game.homeTeamScore ?? game.homeScore;
    const hasBoth = typeof awayScore === "number" && typeof homeScore === "number";
    const line = hasBoth ? `${away} ${awayScore}, ${home} ${homeScore}` : `${away} at ${home}`;
    const finalKey = `game:${game.id}:final:${scoreKey(game)}`;
    events.push({
      key: finalKey,
      category: "final_scores",
      title: `Final: ${line}`,
      body: clip(
        [
          liveActivitySportLabel(sport),
          game.periodDetail ? `Final ${game.periodDetail}` : "",
          "Tap for the game details.",
        ]
          .filter(Boolean)
          .join(" · "),
        180,
      ),
      url: gamePath(game.id),
      tag: notificationTag("final_scores", `game-${game.id}`),
      schoolIds: schools,
      sportId: sport,
      gameId: game.id,
      occurredAt: observed,
    });

    // Championship/standings category stays factual: a verified conference
    // final only. It never claims a team clinched or won a championship.
    if (isConferenceMatchup(game, sport, new Date(now))) {
      events.push({
        key: `game:${game.id}:championship:final:${scoreKey(game)}`,
        category: "championship_updates",
        title: `Conference result: ${line}`,
        body: clip(
          `${liveActivitySportLabel(sport)} · Verified conference result. Check the latest standings.`,
          180,
        ),
        url: gamePath(game.id),
        tag: notificationTag("championship_updates", `game-${game.id}`),
        schoolIds: schools,
        sportId: sport,
        gameId: game.id,
        occurredAt: observed,
      });
    }
  }

  return events;
}

interface BroadcastContext {
  subscriptions: PushSubscriptionRecord[];
  sendAlert: NotificationSender;
  now: number;
  deployedAt: number;
  history: Map<string, Awaited<ReturnType<typeof getRecentDeliveryHistory>>>;
  result: NotificationEngineResult;
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    for (;;) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

async function getHistory(
  ctx: BroadcastContext,
  subscriptionId: string,
): Promise<Awaited<ReturnType<typeof getRecentDeliveryHistory>>> {
  const cached = ctx.history.get(subscriptionId);
  if (cached) return cached;
  const entries = await getRecentDeliveryHistory(subscriptionId, ctx.now - 60 * 60 * 1000);
  ctx.history.set(subscriptionId, entries);
  return entries;
}

/** Broadcast one verified event to every matching device, at most once each. */
export async function broadcastNotificationEvent(
  event: NotificationEvent,
  ctx: BroadcastContext,
): Promise<number> {
  if (inFlightEventKeys.has(event.key)) return 0;
  inFlightEventKeys.add(event.key);
  try {
    return await broadcastNotificationEventInner(event, ctx);
  } finally {
    inFlightEventKeys.delete(event.key);
  }
}

async function broadcastNotificationEventInner(
  event: NotificationEvent,
  ctx: BroadcastContext,
): Promise<number> {
  if (!isNotificationEventFresh(event, ctx.now, ctx.deployedAt)) return 0;
  if (await hasNotificationEvent(event.key)) return 0;

  const url = notificationUrlFor(event);
  const message: PushMessage = {
    title: event.title,
    body: event.body,
    url,
    tag: event.tag || notificationTag(event.category, event.key),
    category: event.category,
    eventKey: event.key,
    gameId: event.gameId,
    schoolId: event.schoolIds.length === 1 ? event.schoolIds[0] : undefined,
  };

  const eligible: Array<{ sub: PushSubscriptionRecord; prefs: NotificationPreferences }> = [];
  for (const sub of ctx.subscriptions) {
    const prefs = preferencesForSubscription(sub.preferences, sub.schools);
    if (!notificationEventMatches(prefs, event)) continue;
    eligible.push({ sub, prefs });
  }

  let delivered = 0;
  await mapLimit(eligible, SEND_CONCURRENCY, async ({ sub, prefs }) => {
    try {
      if (await wasNotificationHandledFor(event.key, sub.id)) return;

      if (isWithinQuietHours(prefs, new Date(ctx.now))) {
        await recordNotificationDelivery(event.key, sub.id, event.category, "suppressed");
        return;
      }

      const history = await getHistory(ctx, sub.id);
      const limit = checkNotificationFrequency(prefs, history, event.category, ctx.now);
      if (!limit.allowed) {
        await recordNotificationDelivery(event.key, sub.id, event.category, "suppressed");
        return;
      }

      const result = await ctx.sendAlert(sub, message);
      if (result === "sent") {
        await recordNotificationDelivery(event.key, sub.id, event.category, "sent");
        history.push({ sentAt: ctx.now, category: event.category });
        ctx.history.set(
          sub.id,
          history.sort((a, b) => a.sentAt - b.sentAt),
        );
        ctx.result.sent += 1;
        delivered += 1;
      } else if (result === "gone") {
        await recordNotificationDelivery(event.key, sub.id, event.category, "gone");
        await removeSubscriptionById(sub.id);
      } else {
        await recordNotificationDelivery(event.key, sub.id, event.category, result);
      }
    } catch (error) {
      console.error(
        "Notification delivery failed:",
        error instanceof Error ? error.message : error,
      );
    }
  });

  // Remember the event even when no device matched, so a reader who turns on
  // notifications later does not receive an old alert after the fact.
  await markNotificationEventProcessed(event.key, event.category, event.occurredAt);
  ctx.result.events += 1;
  return delivered;
}

async function processGameUpdate(
  game: Game,
  ctx: BroadcastContext,
  counters?: { reminders?: number; scheduleChanges?: number; gameUpdates?: number },
): Promise<void> {
  if (!game?.id || game.stale) return;
  const prev = state.gameStates.get(game.id);
  if (!prev) {
    state.gameStates.set(game.id, trackerFor(game));
    return;
  }
  const events = buildGameEvents(game, prev, ctx.now);
  state.gameStates.set(game.id, trackerFor(game));
  for (const event of events) {
    const sent = await broadcastNotificationEvent(event, ctx);
    void sent;
    if (counters) {
      if (event.category === "schedule_changes") {
        counters.scheduleChanges = (counters.scheduleChanges ?? 0) + 1;
      } else {
        counters.gameUpdates = (counters.gameUpdates ?? 0) + 1;
      }
    }
  }
}

/**
 * Called by the server when a watched scoreboard reports a changed game. The
 * engine compares it with the last state it saw and sends only verified changes.
 */
/**
 * Board updates can arrive under an ESPN or NCAA copy id while the calendar
 * game has its own MAC id. Use the calendar game as the canonical record so
 * the same score change can never notify twice under two ids.
 */
function canonicalGameForUpdate(game: Game): Game {
  if (isCalendarGame(game)) return game;
  const twin = gameScheduleService
    .getRecentGames(GAME_SCAN_HOURS)
    .find((candidate) => isCalendarGame(candidate) && gamesDescribeSameEvent(candidate, game));
  if (!twin) return game;
  return {
    ...twin,
    status: game.status,
    statusDetail: game.statusDetail ?? twin.statusDetail,
    homeTeamScore: game.homeTeamScore ?? twin.homeTeamScore,
    awayTeamScore: game.awayTeamScore ?? twin.awayTeamScore,
    homeScore: game.homeScore ?? twin.homeScore,
    awayScore: game.awayScore ?? twin.awayScore,
    clock: game.clock ?? twin.clock,
    period: game.period ?? twin.period,
    periodDetail: game.periodDetail ?? twin.periodDetail,
    situation: game.situation ?? twin.situation,
    stale: game.stale ?? twin.stale,
    lastUpdated: game.lastUpdated ?? twin.lastUpdated,
    dataSource: game.dataSource ?? twin.dataSource,
    possession: game.possession ?? twin.possession,
    homeTimeouts: game.homeTimeouts ?? twin.homeTimeouts,
    awayTimeouts: game.awayTimeouts ?? twin.awayTimeouts,
  };
}

export async function handleNotificationGameUpdate(
  game: Game,
  now: number = Date.now(),
  options: NotificationEngineOptions = {},
): Promise<NotificationEngineResult> {
  const canonical = canonicalGameForUpdate(game);
  if (canonical.id !== game.id && !state.gameStates.has(canonical.id)) {
    // Seed the twin from the calendar copy when the engine has not seen it.
    const twin = gameScheduleService.getGameById(canonical.id);
    if (twin) state.gameStates.set(canonical.id, trackerFor(twin));
  }
  const result = emptyResult();
  const subscriptions = options.subscriptions ?? (await listSubscriptions());
  const ctx: BroadcastContext = {
    subscriptions,
    sendAlert: options.sendAlert ?? sendPushToSubscription,
    now,
    deployedAt: state.deployedAt,
    history: new Map(),
    result,
  };
  await processGameUpdate(canonical, ctx);
  return result;
}

async function runReminders(
  games: Game[],
  ctx: BroadcastContext,
): Promise<number> {
  let events = 0;
  for (const game of games) {
    if (!isCalendarGame(game)) continue;
    if (game.status !== "scheduled") continue;
    if (!game.homeTeamId || !game.awayTeamId) continue;
    const start = startMs(game);
    if (!Number.isFinite(start)) continue;
    const lead = start - ctx.now;
    if (lead <= 0 || lead > REMINDER_LEAD_MS) continue;
    const startIso = game.startTime || game.scheduledTime;
    const event: NotificationEvent = {
      key: `game:${game.id}:reminder:${startIso}`,
      category: "game_reminders",
      title: `Starting soon: ${teamName(game, "away")} at ${teamName(game, "home")}`,
      body: clip(
        `${liveActivitySportLabel(game.sportId)} · Starts at ${formatEasternTime(startIso)}. Tap for game details.`,
        180,
      ),
      url: gamePath(game.id),
      tag: notificationTag("game_reminders", `game-${game.id}`),
      schoolIds: gameSchoolIds(game),
      sportId: game.sportId,
      gameId: game.id,
      occurredAt: isoNow(ctx.now),
    };
    await broadcastNotificationEvent(event, ctx);
    events += 1;
  }
  return events;
}

function ensureBoardsWatched(games: Game[], subs: PushSubscriptionRecord[]): number {
  const wantsGameUpdates =
    wantsCategory(subs, "live_scores") ||
    wantsCategory(subs, "period_updates") ||
    wantsCategory(subs, "final_scores") ||
    wantsCategory(subs, "championship_updates");
  if (!wantsGameUpdates) return 0;

  const now = Date.now();
  let watched = 0;
  for (const game of games) {
    if (!game?.sportId || scoreSourcesForSport(game.sportId).length === 0) continue;
    const start = startMs(game);
    const active =
      game.status === "live" ||
      game.status === "delayed" ||
      game.status === "suspended" ||
      (game.status === "scheduled" &&
        Number.isFinite(start) &&
        start - now <= BOARD_LEAD_MS &&
        now - start <= BOARD_TAIL_MS);
    if (!active) continue;
    const date = Number.isFinite(start) ? easternDateKey(start) : easternDateKey(now);
    watchScoreboards([game as never], date);
    watched += 1;
  }
  return watched;
}

function newsKey(category: NotificationCategory, item: NewsItem): string {
  return `news:${category}:${item.id || item.url || item.title}`;
}

function newsEventFor(
  item: NewsItem,
  category: "team_news" | "conference_news" | "national_news",
): NotificationEvent | null {
  if (!item.title || !item.publishedAt) return null;
  const occurred = Date.parse(item.publishedAt);
  if (!Number.isFinite(occurred)) return null;
  const url = `/news/article?url=${encodeURIComponent(item.url || "")}`;
  const sportId = sportIdFromLabel(item.sport);
  const schools =
    category === "conference_news"
      ? []
      : item.schoolId &&
          !item.schoolId.startsWith("national") &&
          item.schoolId !== "bythebelt" &&
          item.schoolId !== "conference"
        ? [item.schoolId]
        : [];
  const source = item.source || (category === "conference_news" ? "By The Belt" : "School news");
  const base = {
    key: newsKey(category, item),
    category,
    schoolIds: schools,
    sportId,
    url: item.url ? url : category === "conference_news" ? "/news" : "/news",
    tag: notificationTag(category, item.id || item.url || item.title),
    occurredAt: item.publishedAt,
  };
  if (category === "team_news") {
    return {
      ...base,
      title: clip(item.title, 120),
      body: clip(`${source} · ${item.summary || "Read the latest story."}`, 180),
    };
  }
  if (category === "conference_news") {
    return {
      ...base,
      title: clip(`MAC news: ${item.title}`, 120),
      body: clip(`${source} · ${item.summary || "Read the latest conference story."}`, 180),
    };
  }
  return {
    ...base,
    title: clip(`National: ${item.title}`, 120),
    body: clip(`${source} · ${item.summary || "National media coverage."}`, 180),
  };
}

async function pollNews(
  subs: PushSubscriptionRecord[],
  ctx: BroadcastContext,
  options: NotificationEngineOptions,
): Promise<number> {
  const wantsTeam = wantsCategory(subs, "team_news");
  const wantsConference = wantsCategory(subs, "conference_news");
  const wantsNational = wantsCategory(subs, "national_news");
  let events = 0;

  if (wantsTeam || wantsConference) {
    const due = options.forceProviders || ctx.now - state.lastNewsPollAt >= PROVIDER_POLL_MS;
    if (due) {
      state.lastNewsPollAt = ctx.now;
      try {
        const items = await (options.fetchSchoolNews ? options.fetchSchoolNews() : fetchNews());
        const seen = state.seenNews;
        for (const item of items) {
          const category =
            item.schoolId === "bythebelt" || item.schoolId === "conference"
              ? "conference_news"
              : "team_news";
          const event = newsEventFor(item, category);
          if (!event) continue;
          // Baseline every fetched item, including a category that is off now,
          // so turning it on later does not replay stories from before.
          if (!state.newsBaselineDone) {
            addSeen(seen, event.key);
            continue;
          }
          if (category === "team_news" && !wantsTeam) continue;
          if (category === "conference_news" && !wantsConference) continue;
          if (seen.has(event.key)) continue;
          addSeen(seen, event.key);
          await broadcastNotificationEvent(event, ctx);
          events += 1;
          ctx.result.newsItems += 1;
        }
        state.newsBaselineDone = true;
      } catch (error) {
        console.error(
          "Notification news poll failed:",
          error instanceof Error ? error.message : error,
        );
      }
    }
  }

  if (wantsNational) {
    const due = options.forceProviders || ctx.now - state.lastNationalPollAt >= PROVIDER_POLL_MS;
    if (due) {
      state.lastNationalPollAt = ctx.now;
      try {
        const items = await (options.fetchNationalNews ? options.fetchNationalNews() : fetchNationalNews());
        for (const item of items) {
          const event = newsEventFor(item, "national_news");
          if (!event) continue;
          if (!state.nationalBaselineDone) {
            addSeen(state.seenNational, event.key);
            continue;
          }
          if (state.seenNational.has(event.key)) continue;
          addSeen(state.seenNational, event.key);
          await broadcastNotificationEvent(event, ctx);
          events += 1;
          ctx.result.newsItems += 1;
        }
        state.nationalBaselineDone = true;
      } catch (error) {
        console.error(
          "Notification national news poll failed:",
          error instanceof Error ? error.message : error,
        );
      }
    }
  }
  return events;
}

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, "&")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function pickXmlTag(block: string, tag: string): string {
  const open = block.indexOf(`<${tag}`);
  if (open === -1) return "";
  const openEnd = block.indexOf(">", open);
  if (openEnd === -1) return "";
  const close = block.indexOf(`</${tag}>`, openEnd);
  if (close === -1) return "";
  return block.slice(openEnd + 1, close);
}

function parsePodcastXml(feedId: string, xml: string): PodcastRelease[] {
  const releases: PodcastRelease[] = [];
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  for (const block of blocks.slice(0, 25)) {
    const title = decodeXml(pickXmlTag(block, "title"));
    const guid =
      decodeXml(pickXmlTag(block, "guid")) ||
      decodeXml(pickXmlTag(block, "link")) ||
      title;
    const publishedRaw = decodeXml(pickXmlTag(block, "pubDate"));
    const published = new Date(publishedRaw);
    if (!title || !guid || Number.isNaN(published.getTime())) continue;
    releases.push({
      feedId,
      key: `${feedId}:${guid}`,
      title,
      publishedAt: published.toISOString(),
      url: decodeXml(pickXmlTag(block, "link")) || undefined,
    });
  }
  return releases;
}

async function defaultFetchPodcasts(): Promise<PodcastRelease[]> {
  const ids = Object.keys(PODCAST_FEEDS) as PodcastFeedId[];
  const settled = await Promise.allSettled(ids.map((id) => getPodcastFeed(id)));
  const releases: PodcastRelease[] = [];
  settled.forEach((result, index) => {
    if (result.status !== "fulfilled" || result.value.stale) return;
    releases.push(...parsePodcastXml(ids[index], result.value.xml));
  });
  return releases;
}

async function pollMedia(
  subs: PushSubscriptionRecord[],
  ctx: BroadcastContext,
  options: NotificationEngineOptions,
): Promise<number> {
  if (!wantsCategory(subs, "podcasts_videos")) return 0;
  const due = options.forceProviders || ctx.now - state.lastMediaPollAt >= PROVIDER_POLL_MS;
  if (!due) return 0;
  state.lastMediaPollAt = ctx.now;
  let events = 0;

  try {
    const highlights = await (options.fetchHighlights
      ? options.fetchHighlights()
      : getHighlightsSnapshot().then((snapshot) =>
          snapshot.videos.map((video) => ({
            videoId: video.videoId,
            title: video.title,
            publishedAt: video.publishedAt,
          })),
        ));
    if (!state.highlightsBaselineDone) {
      // First successful read is a baseline: never alert on videos that were
      // already there before this process started. A failed read does not set
      // the baseline, so the next good read still cannot replay old videos.
      for (const video of highlights) addSeen(state.seenMedia, `media:highlight:${video.videoId}`);
      state.highlightsBaselineDone = true;
    } else {
      for (const video of highlights) {
        const key = `media:highlight:${video.videoId}`;
        if (state.seenMedia.has(key)) continue;
        addSeen(state.seenMedia, key);
        const event: NotificationEvent = {
          key,
          category: "podcasts_videos",
          title: clip(`New MAC highlights: ${video.title}`, 120),
          body: "A new MAC highlight video is ready to watch.",
          url: `/highlights/${encodeURIComponent(video.videoId)}`,
          tag: notificationTag("podcasts_videos", `highlight-${video.videoId}`),
          schoolIds: schoolsMentionedInTitle(video.title),
          occurredAt: video.publishedAt,
        };
        await broadcastNotificationEvent(event, ctx);
        events += 1;
        ctx.result.mediaItems += 1;
      }
    }
  } catch (error) {
    console.error(
      "Notification highlights poll failed:",
      error instanceof Error ? error.message : error,
    );
  }

  try {
    const releases = await (options.fetchPodcasts ? options.fetchPodcasts() : defaultFetchPodcasts());
    if (!state.podcastsBaselineDone) {
      for (const release of releases) addSeen(state.seenMedia, `media:podcast:${release.key}`);
      state.podcastsBaselineDone = true;
    } else {
      for (const release of releases) {
        const key = `media:podcast:${release.key}`;
        if (state.seenMedia.has(key)) continue;
        addSeen(state.seenMedia, key);
        const label = PODCAST_LABELS[release.feedId] ?? "MAC podcast";
        const event: NotificationEvent = {
          key,
          category: "podcasts_videos",
          title: clip(`New episode: ${label}`, 120),
          body: clip(release.title, 180),
          url: `/podcasts/${encodeURIComponent(release.feedId)}`,
          tag: notificationTag("podcasts_videos", `podcast-${release.feedId}`),
          schoolIds: PODCAST_SCHOOLS[release.feedId] ? [PODCAST_SCHOOLS[release.feedId] as string] : [],
          occurredAt: release.publishedAt,
        };
        await broadcastNotificationEvent(event, ctx);
        events += 1;
        ctx.result.mediaItems += 1;
      }
    }
  } catch (error) {
    console.error(
      "Notification podcast poll failed:",
      error instanceof Error ? error.message : error,
    );
  }

  return events;
}

/**
 * Run one engine pass. Safe to call directly in checks.
 */
export async function runNotificationEngineCheck(
  now: number = Date.now(),
  options: NotificationEngineOptions = {},
): Promise<NotificationEngineResult> {
  if (state.checking) return emptyResult();
  state.checking = true;
  try {
    const subscriptions = options.subscriptions ?? (await listSubscriptions());
    const activeSubscriptions = subscriptions.filter((sub) =>
      anySubscription(sub, preferencesForSubscription(sub.preferences, sub.schools)),
    );
    const games = options.games ?? gameScheduleService.getRecentGames(GAME_SCAN_HOURS);
    const result = emptyResult();
    const ctx: BroadcastContext = {
      subscriptions: activeSubscriptions,
      sendAlert: options.sendAlert ?? sendPushToSubscription,
      now,
      deployedAt: state.deployedAt,
      history: new Map(),
      result,
    };

    // Scan cached games for verified transitions (including final and schedule
    // changes made by a details refresh rather than a board update).
    const counters: { scheduleChanges?: number; gameUpdates?: number } = {};
    for (const game of games) {
      if (!game?.id) continue;
      // Track every cached game, including provider copies, so board updates
      // match the same id later. Only MAC calendar games produce broadcast
      // events, which avoids duplicate alerts for one matchup.
      if (isCalendarGame(game)) {
        await processGameUpdate(game, ctx, counters);
      } else if (!state.gameStates.has(game.id)) {
        state.gameStates.set(game.id, trackerFor(game));
      }
    }
    result.scheduleChanges += counters.scheduleChanges ?? 0;
    result.gameUpdates += counters.gameUpdates ?? 0;

    result.gamesWatched =
      options.watchBoards === false
        ? 0
        : ensureBoardsWatched(games.filter(isCalendarGame), activeSubscriptions);
    result.reminders = await runReminders(games, ctx);
    await pollNews(activeSubscriptions, ctx, options);
    await pollMedia(activeSubscriptions, ctx, options);

    state.lastCheckAt = now;
    state.lastResult = { ...result };
    return result;
  } finally {
    state.checking = false;
  }
}

/** Start the once-a-minute engine. Safe to call more than once. */
export function startNotificationEngineWatcher(): void {
  if (state.timer || state.firstTimer) return;
  seedGameStatesFromCache();
  const tick = () => {
    void runNotificationEngineCheck().catch((error) => {
      console.error(
        "Notification engine check failed:",
        error instanceof Error ? error.message : error,
      );
    });
  };
  state.firstTimer = setTimeout(tick, FIRST_CHECK_DELAY_MS);
  state.firstTimer.unref?.();
  state.timer = setInterval(tick, CHECK_INTERVAL_MS);
  state.timer.unref?.();
}

export function stopNotificationEngineWatcherForTests(): void {
  if (state.timer) clearInterval(state.timer);
  if (state.firstTimer) clearTimeout(state.firstTimer);
  state.timer = null;
  state.firstTimer = null;
}

/** Clear all in-memory baselines and timers. Used by checks. */
export function resetNotificationEngineForTests(deployedAt: number = Date.now()): void {
  stopNotificationEngineWatcherForTests();
  inFlightEventKeys.clear();
  state = newState();
  state.deployedAt = deployedAt;
}

export function getNotificationEngineStatus(): {
  deployedAt: number;
  lastCheckAt: number;
  gameStates: number;
  lastResult: NotificationEngineResult;
} {
  return {
    deployedAt: state.deployedAt,
    lastCheckAt: state.lastCheckAt,
    gameStates: state.gameStates.size,
    lastResult: { ...state.lastResult },
  };
}
