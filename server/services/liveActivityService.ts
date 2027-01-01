import crypto from "node:crypto";
import type { Game } from "@shared/schema";
import { gamesDescribeSameEvent } from "@shared/gameMatching";
import {
  buildLiveActivityApnsPayload,
  buildLiveActivityFcmData,
  isLiveActivityFinished,
  isLiveActivitySport,
  isValidLiveActivityId,
  isValidLiveActivitySecret,
  LIVE_ACTIVITY_IDLE_END_MS,
  liveActivitySignature,
  MAX_LIVE_ACTIVITIES_PER_GAME,
  toLiveActivityContentState,
  type LiveActivityContentState,
  type LiveActivityPlatform,
  type LiveActivityStartRequest,
  type LiveActivityStartResponse,
} from "@shared/liveActivities";
import {
  getPushPlatformStatus,
  sendLiveActivityApns,
  sendLiveActivityFcmData,
  type PushSendResult,
} from "./pushService";
import { gameScheduleService } from "./gameScheduleService";
import { onBoardUpdate, refreshGameDetailed, watchScoreboards } from "./liveScoreService";
import { isInstallationDeleted } from "../lib/installationTombstone";
import type { ScoreGame } from "./espnScoreboardService";
import {
  clearLiveActivityMemoryForTests,
  countLiveActivities,
  createLiveActivity,
  getLiveActivity,
  listLiveActivities,
  listLiveActivitiesForGame,
  listLiveActivitiesForInstallation,
  listLiveActivityGameIds,
  liveActivityLimits,
  markLiveActivityEnded,
  pruneLiveActivities,
  updateLiveActivity,
  type LiveActivityRecord,
  type LiveActivityStatus,
} from "./liveActivityStore";

/**
 * Live Activity updates.
 *
 * One server-side watcher covers every game with an active activity. The
 * existing scoreboard watchdog and board cache are reused, so ten thousand
 * followers of one game cost the same provider request as one follower. Each
 * device keeps its own ActivityKit or FCM token in live_activities; these rows
 * never share the ordinary notification subscription table.
 */

export class LiveActivityError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "LiveActivityError";
    this.status = status;
  }
}

export type LiveActivitySendResult = PushSendResult | "no_token";

/** Counters since server start for operations diagnostics. No ids or tokens. */
const operationCounters = {
  starts: 0,
  startFailures: 0,
  tokenRegistrations: 0,
  tokenFailures: 0,
  stops: 0,
  updatesSent: 0,
  updatesFailed: 0,
  endsSent: 0,
  endsFailed: 0,
};

export function getLiveActivityCounters(): Record<keyof typeof operationCounters, number> {
  return { ...operationCounters };
}

function hashActivitySecret(secret: string): string {
  return crypto.createHash("sha256").update(secret).digest("hex");
}

/**
 * Check the installation-scoped credential on an activity.
 * Rows created by 2.1.0 or earlier have no hash and stay accessible by
 * activity id only, so existing beta installs keep working. Any row created
 * with a secret requires the matching secret for status, token and stop calls.
 */
function assertActivityAccess(record: LiveActivityRecord, secret?: string): void {
  if (!record.activitySecretHash) return;
  if (!secret || !isValidLiveActivitySecret(secret)) {
    throw new LiveActivityError(403, "This Live Activity belongs to another installation.");
  }
  const supplied = crypto.createHash("sha256").update(secret).digest();
  let expected: Buffer;
  try {
    expected = Buffer.from(record.activitySecretHash, "hex");
  } catch {
    throw new LiveActivityError(403, "This Live Activity belongs to another installation.");
  }
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
    throw new LiveActivityError(403, "This Live Activity belongs to another installation.");
  }
}

function requireActivitySecret(secret: string | undefined): string | undefined {
  if (secret === undefined) return undefined;
  if (!isValidLiveActivitySecret(secret)) {
    throw new LiveActivityError(400, "Invalid Live Activity credential.");
  }
  return secret;
}

export type LiveActivitySender = (
  activity: LiveActivityRecord,
  state: LiveActivityContentState,
  event: "update" | "end",
) => Promise<PushSendResult>;

let senderOverride: LiveActivitySender | null = null;

/** Replace the platform sender in checks. Pass null to restore APNs/FCM. */
export function setLiveActivitySenderForTests(sender: LiveActivitySender | null): void {
  senderOverride = sender;
}

async function sendToPlatform(
  activity: LiveActivityRecord,
  state: LiveActivityContentState,
  event: "update" | "end",
): Promise<LiveActivitySendResult> {
  if (!activity.pushToken) return "no_token";
  let result: LiveActivitySendResult;
  if (senderOverride) {
    result = await senderOverride(activity, state, event);
  } else {
    try {
      if (activity.platform === "ios") {
        result = await sendLiveActivityApns(
          activity.pushToken,
          buildLiveActivityApnsPayload(state, event),
        );
      } else {
        result = await sendLiveActivityFcmData(
          activity.pushToken,
          buildLiveActivityFcmData(state, event, activity.activityId),
        );
      }
    } catch (error) {
      console.warn(
        "Live Activity push failed:",
        error instanceof Error ? error.message : "unknown error",
      );
      result = "failed";
    }
  }
  if (event === "update") {
    if (result === "sent") operationCounters.updatesSent += 1;
    else if (result === "failed") operationCounters.updatesFailed += 1;
  } else {
    if (result === "sent") operationCounters.endsSent += 1;
    else if (result === "failed") operationCounters.endsFailed += 1;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Per-game work queue
// ---------------------------------------------------------------------------

const gameLocks = new Map<string, Promise<void>>();

async function withGameLock<T>(gameId: string, work: () => Promise<T>): Promise<T> {
  const previous = gameLocks.get(gameId) ?? Promise.resolve();
  const run = previous.catch(() => {}).then(work);
  const settled = run.then(
    () => {},
    () => {},
  );
  gameLocks.set(gameId, settled);
  try {
    return await run;
  } finally {
    if (gameLocks.get(gameId) === settled) gameLocks.delete(gameId);
  }
}

const ORPHANED_TOKENLESS_MS = 30 * 60 * 1000;

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function stateFromGame(game: Game, now: number): LiveActivityContentState {
  const state = toLiveActivityContentState(game, now);
  if (!Number.isFinite(state.updatedAt) || state.updatedAt <= 0) {
    state.updatedAt = now;
  }
  // A scheduled game shows the schedule as it is known right now. Its saved
  // calendar row can be older than the moment the reader taps Follow Live.
  if (game.status === "scheduled") state.updatedAt = now;
  return state;
}

function easternDateKey(isoDate?: string): string {
  const date = isoDate ? new Date(isoDate) : new Date();
  if (Number.isNaN(date.getTime())) return easternDateKey();
  // The MAC scoreboards use the conference's Eastern calendar day. A late
  // game can be on the next UTC day, so the server's own time zone is wrong.
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}${part("month")}${part("day")}`;
}

function watchGame(game: Game): void {
  try {
    watchScoreboards(
      [
        {
          ...game,
          dataSource: game.dataSource === "espn" || game.dataSource === "ncaa" ? game.dataSource : "espn",
        } as unknown as ScoreGame,
      ],
      easternDateKey(game.startTime || game.scheduledTime),
    );
  } catch (error) {
    console.warn(
      "Could not watch the scoreboard for a Live Activity:",
      error instanceof Error ? error.message : "unknown error",
    );
  }
}

function updateStateForRecord(
  record: LiveActivityRecord,
  game: Game,
  now: number,
): LiveActivityContentState {
  const state = stateFromGame(game, now);
  // Keep logos from the state saved at start when the refreshed record has
  // lost them (for example after a provider switch).
  if (!state.awayLogo && record.state?.awayLogo) state.awayLogo = record.state.awayLogo;
  if (!state.homeLogo && record.state?.homeLogo) state.homeLogo = record.state.homeLogo;
  if (!state.awayLogoKey && record.state?.awayLogoKey) state.awayLogoKey = record.state.awayLogoKey;
  if (!state.homeLogoKey && record.state?.homeLogoKey) state.homeLogoKey = record.state.homeLogoKey;
  return state;
}

// ---------------------------------------------------------------------------
// Update and end delivery
// ---------------------------------------------------------------------------

async function sendUpdateToActivity(
  record: LiveActivityRecord,
  state: LiveActivityContentState,
  now: number,
): Promise<LiveActivitySendResult> {
  const nowIso = iso(now);
  const signature = liveActivitySignature(state);
  const result = await sendToPlatform(record, state, "update");

  if (result === "no_token") {
    await updateLiveActivity(record.activityId, {
      state,
      lastSignature: signature,
      updatedAt: nowIso,
    });
    return result;
  }

  if (result === "sent" || result === "skipped" || result === "gone") {
    await updateLiveActivity(record.activityId, {
      state,
      lastSignature: signature,
      lastPushAt: nowIso,
      pushAttempts: record.pushAttempts + 1,
      lastPushResult: result,
      consecutiveFailures: 0,
      ...(result === "gone" ? { pushToken: null } : {}),
      updatedAt: nowIso,
    });
    return result;
  }

  // A temporary delivery failure keeps the old signature, so the maintenance
  // pass tries the same verified state again instead of dropping the update.
  await updateLiveActivity(record.activityId, {
    state,
    pushAttempts: record.pushAttempts + 1,
    lastPushAt: nowIso,
    lastPushResult: "failed",
    consecutiveFailures: record.consecutiveFailures + 1,
    updatedAt: nowIso,
  });
  return result;
}

const MAX_END_ATTEMPTS = 6;
const MAX_UPDATE_FAILURES = 6;
const RETRY_DELAY_MS = 45 * 1000;

interface EndOutcome {
  ended: boolean;
  result: LiveActivitySendResult;
}

async function finalizeActivity(
  record: LiveActivityRecord,
  state: LiveActivityContentState,
  reason: string,
  now: number,
): Promise<EndOutcome> {
  if (record.status === "ended") return { ended: true, result: "skipped" };
  const nowIso = iso(now);
  const signature = liveActivitySignature(state);

  if (!record.pushToken) {
    await markLiveActivityEnded(record.activityId, reason, {
      state,
      lastSignature: signature,
      updatedAt: nowIso,
      lastPushResult: "no_token",
    });
    return { ended: true, result: "no_token" };
  }

  const result = await sendToPlatform(record, state, "end");
  const attempts = record.endAttempts + 1;

  if (result === "failed" && attempts < MAX_END_ATTEMPTS) {
    // Keep the token and retry on the next maintenance pass. The server has
    // already stopped sending score updates for this contest.
    await updateLiveActivity(record.activityId, {
      status: "ending",
      endReason: reason,
      state,
      lastSignature: signature,
      endAttempts: attempts,
      lastPushAt: nowIso,
      lastPushResult: "failed",
      consecutiveFailures: record.consecutiveFailures + 1,
      updatedAt: nowIso,
    });
    return { ended: false, result };
  }

  // A skipped send means this server has no APNs/FCM credentials. Mark it
  // ended so it cannot keep updating forever; the app ends the local activity
  // the next time it launches and reconciles with GET /:activityId.
  await markLiveActivityEnded(record.activityId, reason, {
    state,
    lastSignature: signature,
    endAttempts: attempts,
    lastPushAt: nowIso,
    lastPushResult: result,
    consecutiveFailures: result === "failed" ? record.consecutiveFailures + 1 : 0,
    updatedAt: nowIso,
  });
  return { ended: true, result };
}

// ---------------------------------------------------------------------------
// Public service API
// ---------------------------------------------------------------------------

export async function startLiveActivity(
  input: LiveActivityStartRequest,
): Promise<LiveActivityStartResponse> {
  operationCounters.starts += 1;
  try {
    return await startLiveActivityInternal(input);
  } catch (error) {
    operationCounters.startFailures += 1;
    throw error;
  }
}

async function startLiveActivityInternal(
  input: LiveActivityStartRequest,
): Promise<LiveActivityStartResponse> {
  if (!isValidLiveActivityId(input.activityId)) {
    throw new LiveActivityError(400, "Invalid activity id.");
  }
  if (input.platform !== "ios" && input.platform !== "android") {
    throw new LiveActivityError(400, "Live tracking is not supported on this platform.");
  }
  const activitySecret = requireActivitySecret(input.activitySecret);

  return await withGameLock(input.gameId, async () => {
    const now = Date.now();
    const existing = await getLiveActivity(input.activityId);
    if (existing) {
      assertActivityAccess(existing, activitySecret);
      if (
        existing.platform === input.platform &&
        existing.gameId === input.gameId &&
        existing.status !== "ended"
      ) {
        const pushConfigured = await platformReady(input.platform);
        return {
          ok: true as const,
          activityId: existing.activityId,
          state: existing.state ?? stateFromGame(requireGame(input.gameId), now),
          pushConfigured,
        };
      }
      throw new LiveActivityError(409, "This Live Activity has already ended. Start a new one.");
    }

    let game = requireGame(input.gameId);
    // A calendar copy can carry an old final marker before a score feed has
    // verified the result. Ask the score provider once when a calendar-only
    // record looks final, so a live game is not refused at kickoff.
    if (game.status === "final" && game.dataSource !== "espn" && game.dataSource !== "ncaa") {
      try {
        const refreshed = await refreshGameDetailed(game.id, true);
        if (refreshed.game) game = refreshed.game;
      } catch {
        // If the refresh fails, the remaining checks give the safe answer.
      }
    }
    if (!isLiveActivitySport(game.sportId)) {
      throw new LiveActivityError(422, "Live tracking is not available for this sport yet.");
    }
    if (isLiveActivityFinished(game.status)) {
      throw new LiveActivityError(409, "This game is over or inactive. Follow Live is no longer available.");
    }
    if (game.status === "scheduled") {
      const start = Date.parse(game.startTime || game.scheduledTime || "");
      if (!Number.isFinite(start)) {
        throw new LiveActivityError(409, "This game has no confirmed start time yet.");
      }
      if (start - now > 24 * 60 * 60 * 1000) {
        throw new LiveActivityError(409, "Follow Live opens on game day.");
      }
      if (now - start > 12 * 60 * 60 * 1000) {
        throw new LiveActivityError(409, "This game is not active right now.");
      }
    }

    const limits = liveActivityLimits();
    const gameCount = (await listLiveActivitiesForGame(game.id, ["active", "ending"])).length;
    if (gameCount >= Math.min(MAX_LIVE_ACTIVITIES_PER_GAME, limits.maxPerGame)) {
      throw new LiveActivityError(503, "Live tracking is busy for this game. Try again later.");
    }
    const activeTotal = await countLiveActivities(["active", "ending"]);
    if (activeTotal >= limits.maxActive) {
      throw new LiveActivityError(503, "Live tracking is busy right now. Try again later.");
    }

    const state = stateFromGame(game, now);
    const installKey =
      typeof input.installationId === "string" && /^[a-f0-9]{64}$/.test(input.installationId)
        ? input.installationId
        : null;
    if (installKey && (await isInstallationDeleted(installKey))) {
      throw new LiveActivityError(409, "This installation was deleted. Start again from the game page.");
    }
    const record = await createLiveActivity({
      activityId: input.activityId,
      platform: input.platform,
      gameId: game.id,
      state,
      lastSignature: liveActivitySignature(state),
      startedAt: iso(now),
      activitySecretHash: activitySecret ? hashActivitySecret(activitySecret) : null,
      installKey,
    });
    watchGame(game);
    const pushConfigured = await platformReady(input.platform);
    return {
      ok: true as const,
      activityId: record.activityId,
      state,
      pushConfigured,
    };
  });
}

function requireGame(gameId: string): Game {
  const game = gameScheduleService.getGameById(gameId);
  if (!game) throw new LiveActivityError(404, "Game not found.");
  return game;
}

async function platformReady(platform: LiveActivityPlatform): Promise<boolean> {
  try {
    const status = await getPushPlatformStatus();
    return Boolean(status[platform]);
  } catch {
    return false;
  }
}

export async function registerLiveActivityToken(
  activityId: string,
  token: string,
  activitySecret?: string,
): Promise<{ result: LiveActivitySendResult; tokenSaved: boolean }> {
  operationCounters.tokenRegistrations += 1;
  try {
    return await registerLiveActivityTokenInternal(activityId, token, activitySecret);
  } catch (error) {
    operationCounters.tokenFailures += 1;
    throw error;
  }
}

async function registerLiveActivityTokenInternal(
  activityId: string,
  token: string,
  activitySecret?: string,
): Promise<{ result: LiveActivitySendResult; tokenSaved: boolean }> {
  const secret = requireActivitySecret(activitySecret);
  const existing = await getLiveActivity(activityId);
  if (!existing) throw new LiveActivityError(404, "Live Activity not found.");
  assertActivityAccess(existing, secret);
  if (existing.status === "ended") {
    throw new LiveActivityError(409, "This Live Activity has ended.");
  }
  const clean = token.trim();
  if (!/^[A-Za-z0-9:_.-]{20,4096}$/.test(clean)) {
    throw new LiveActivityError(400, "Invalid push token.");
  }

  return await withGameLock(existing.gameId, async () => {
    const now = Date.now();
    const current = await getLiveActivity(activityId);
    if (!current) throw new LiveActivityError(404, "Live Activity not found.");
    assertActivityAccess(current, secret);
    if (current.status === "ended") {
      throw new LiveActivityError(409, "This Live Activity has ended.");
    }
    const updated = await updateLiveActivity(activityId, {
      pushToken: clean,
      consecutiveFailures: 0,
      updatedAt: iso(now),
    });
    if (!updated) throw new LiveActivityError(404, "Live Activity not found.");

    if (current.status === "ending") {
      // A token rotated while the final push is waiting for retry: try the end
      // again as well as saving the new token.
      const state = current.state ?? stateFromGame(requireGame(current.gameId), now);
      await finalizeActivity(updated, state, current.endReason ?? "finished", now);
      const after = await getLiveActivity(activityId);
      return {
        result: after?.lastPushResult ?? "sent",
        tokenSaved: Boolean(after?.pushToken),
      };
    }

    if (updated.state) {
      const result = await sendUpdateToActivity(updated, updated.state, now);
      const after = await getLiveActivity(activityId);
      return { result, tokenSaved: Boolean(after?.pushToken) };
    }
    return { result: "no_token", tokenSaved: true };
  });
}

/**
 * End every Live Activity that belongs to an installation before its rows are
 * deleted. A device with a push token receives an end update; without a token
 * or push configuration the row is still marked ended. The deletion then
 * removes the rows, and the device ends any local card on its next reconcile
 * when the status lookup returns 404.
 */
export async function terminateLiveActivitiesForInstallation(
  installKey: string,
  verifiedActivityIds: string[] = [],
): Promise<number> {
  const records = await listLiveActivitiesForInstallation(installKey, verifiedActivityIds);
  let terminated = 0;
  for (const record of records) {
    if (record.status === "ended") continue;
    const now = Date.now();
    let state = record.state;
    if (!state) {
      const game = gameScheduleService.getGameById(record.gameId);
      if (game) state = stateFromGame(game, now);
    }
    let result: LiveActivitySendResult = "skipped";
    if (state && record.pushToken) {
      try {
        result = await sendToPlatform(record, state, "end");
      } catch {
        result = "failed";
      }
    } else if (!record.pushToken) {
      result = "no_token";
    }
    await markLiveActivityEnded(record.activityId, "deleted", {
      ...(state ? { state, lastSignature: liveActivitySignature(state) } : {}),
      ...(record.pushToken
        ? {
            lastPushAt: iso(now),
            endAttempts: record.endAttempts + 1,
            lastPushResult: result,
          }
        : { lastPushResult: "no_token" }),
    });
    terminated += 1;
  }
  return terminated;
}

export async function stopLiveActivity(
  activityId: string,
  activitySecret?: string,
): Promise<{ activityId: string; alreadyEnded: boolean }> {
  const secret = requireActivitySecret(activitySecret);
  const existing = await getLiveActivity(activityId);
  if (!existing) throw new LiveActivityError(404, "Live Activity not found.");
  assertActivityAccess(existing, secret);
  if (existing.status === "ended") {
    return { activityId, alreadyEnded: true };
  }
  operationCounters.stops += 1;
  return await withGameLock(existing.gameId, async () => {
    await markLiveActivityEnded(activityId, "user", {
      lastPushResult: "skipped",
    });
    return { activityId, alreadyEnded: false };
  });
}

export interface LiveActivityPublicStatus {
  activityId: string;
  gameId: string;
  platform: LiveActivityPlatform;
  status: LiveActivityStatus;
  state: LiveActivityContentState | null;
  updatedAt: string;
  endedAt: string | null;
  endReason: string | null;
}

export async function getLiveActivityStatus(
  activityId: string,
  activitySecret?: string,
): Promise<LiveActivityPublicStatus | null> {
  const secret = requireActivitySecret(activitySecret);
  const record = await getLiveActivity(activityId);
  if (!record) return null;
  assertActivityAccess(record, secret);
  return {
    activityId: record.activityId,
    gameId: record.gameId,
    platform: record.platform,
    status: record.status,
    state: record.state,
    updatedAt: record.updatedAt,
    endedAt: record.endedAt,
    endReason: record.endReason,
  };
}

// ---------------------------------------------------------------------------
// Score updates and automatic ending
// ---------------------------------------------------------------------------

async function processGameActivities(
  gameId: string,
  incoming: Game | null,
  now: number,
  options: { maintenance?: boolean } = {},
): Promise<{ sent: number; ended: number }> {
  const activities = await listLiveActivitiesForGame(gameId, ["active", "ending"]);
  if (activities.length === 0) return { sent: 0, ended: 0 };

  const cached = gameScheduleService.getGameById(gameId);
  let current: Game | null = null;
  if (cached) {
    if (!incoming || incoming.id !== gameId) {
      // pollBoards already wrote the provider change into the cached record
      // and emitted that canonical record. For a twin id, use the cached copy.
      current = cached;
    } else {
      const cachedTime = Date.parse(cached.lastUpdated ?? "") || 0;
      const incomingTime = Date.parse(incoming.lastUpdated ?? "") || 0;
      current = incomingTime >= cachedTime ? incoming : cached;
    }
  } else if (incoming && incoming.id === gameId) {
    current = incoming;
  } else if (incoming && cached) {
    current = gamesDescribeSameEvent(cached, incoming) ? cached : null;
  }

  let ended = 0;
  let sent = 0;

  if (!current) {
    // Nothing to show. If this was only a maintenance pass, leave the row
    // alone unless it has been around long enough to be clearly stale.
    if (!options.maintenance) return { sent: 0, ended: 0 };
    for (const activity of activities) {
      if (activity.status === "ending") {
        const state = activity.state;
        if (state) {
          const outcome = await finalizeActivity(activity, state, activity.endReason ?? "inactive", now);
          if (outcome.ended) ended += 1;
        } else {
          await markLiveActivityEnded(activity.activityId, "inactive", {
            lastPushResult: "skipped",
          });
          ended += 1;
        }
      } else if (now - (Date.parse(activity.startedAt) || now) > 10 * 60 * 1000) {
        const state = activity.state ?? undefined;
        if (state) {
          const outcome = await finalizeActivity(activity, state, "inactive", now);
          if (outcome.ended) ended += 1;
        } else {
          await markLiveActivityEnded(activity.activityId, "inactive", {
            lastPushResult: "skipped",
          });
          ended += 1;
        }
      }
    }
    return { sent, ended };
  }

  if (isLiveActivityFinished(current.status)) {
    // Final/cancelled fan-out uses the same bounded concurrency as live
    // updates, so a popular game does not send end pushes one at a time.
    await mapLimit(activities, 8, async (activity) => {
      const state = updateStateForRecord(activity, current!, now);
      const outcome = await finalizeActivity(activity, state, current!.status, now);
      if (outcome.ended) ended += 1;
    });
    return { sent, ended };
  }

  // A scheduled game that never started, or a game with no changes for half a
  // day, has become inactive. End it rather than leaving an old score on screen.
  const start = Date.parse(current.startTime || current.scheduledTime || "");
  const startedLongAgo =
    current.status === "scheduled" &&
    Number.isFinite(start) &&
    now - start > 6 * 60 * 60 * 1000;
  if (startedLongAgo) {
    await mapLimit(activities, 8, async (activity) => {
      const state = updateStateForRecord(activity, current!, now);
      const outcome = await finalizeActivity(activity, state, "inactive", now);
      if (outcome.ended) ended += 1;
    });
    return { sent, ended };
  }

  watchGame(current);

  await mapLimit(activities, 8, async (activity) => {
    const startedAt = Date.parse(activity.startedAt) || now;
    const tokenlessOrphan =
      !activity.pushToken &&
      activity.status === "active" &&
      now - startedAt > ORPHANED_TOKENLESS_MS;
    if (tokenlessOrphan) {
      // A local start that failed before ActivityKit/FCM returned a token, or
      // a client that never reached the token route (for example a network
      // timeout after start), must not leave an active server row forever.
      const state = updateStateForRecord(activity, current!, now);
      const outcome = await finalizeActivity(activity, state, "orphaned", now);
      if (outcome.ended) ended += 1;
      return;
    }

    const updatedAt = Date.parse(activity.updatedAt) || now;
    const idleTooLong =
      now - updatedAt > LIVE_ACTIVITY_IDLE_END_MS &&
      current!.status !== "scheduled";
    if (idleTooLong) {
      const state = updateStateForRecord(activity, current!, now);
      const outcome = await finalizeActivity(activity, state, "inactive", now);
      if (outcome.ended) ended += 1;
      return;
    }

    if (activity.status === "ending") {
      const state = activity.state ?? updateStateForRecord(activity, current!, now);
      const lastAt = Date.parse(activity.lastPushAt ?? "") || 0;
      if (now - lastAt < RETRY_DELAY_MS) return;
      const outcome = await finalizeActivity(activity, state, activity.endReason ?? "finished", now);
      if (outcome.ended) ended += 1;
      return;
    }

    const state = updateStateForRecord(activity, current!, now);
    const signature = liveActivitySignature(state);
    const lastFailedState = activity.state ? liveActivitySignature(activity.state) : null;

    // Stop retrying a state that has already failed repeatedly. A later score
    // or status change has a new signature and starts a fresh attempt.
    if (
      signature !== activity.lastSignature &&
      activity.lastPushResult === "failed" &&
      activity.consecutiveFailures >= MAX_UPDATE_FAILURES &&
      lastFailedState === signature
    ) {
      await updateLiveActivity(activity.activityId, {
        lastSignature: signature,
        updatedAt: iso(now),
      });
      return;
    }

    let shouldSend = signature !== activity.lastSignature;

    if (
      !shouldSend &&
      activity.lastPushResult === "failed" &&
      activity.consecutiveFailures < MAX_UPDATE_FAILURES &&
      activity.pushToken
    ) {
      const lastAt = Date.parse(activity.lastPushAt ?? "") || 0;
      if (now - lastAt >= RETRY_DELAY_MS) shouldSend = true;
    }

    if (!shouldSend) {
      // Keep the saved state current without sending a redundant push. The
      // signature is unchanged, so the lock screen still shows the same data.
      // Preserve updatedAt: it tracks the last meaningful change for the
      // inactivity timeout, not the last provider poll.
      if (state.updatedAt !== activity.state?.updatedAt && !activity.state?.stale) {
        await updateLiveActivity(activity.activityId, {
          state,
          updatedAt: activity.updatedAt,
        });
      }
      return;
    }

    const result = await sendUpdateToActivity(activity, state, now);
    if (result === "sent") sent += 1;
  });

  return { sent, ended };
}

/**
 * Handle one changed game from the existing scoreboard watchdog. Safe to call
 * for provider ids that map to a cached MAC game; the active activity's game
 * id is always the canonical key.
 */
export async function handleGameUpdate(game: Game): Promise<{ sent: number; ended: number }> {
  if (!game?.id) return { sent: 0, ended: 0 };
  const now = Date.now();
  const direct = await processGameActivities(game.id, game, now);
  if (direct.sent > 0 || direct.ended > 0) return direct;

  // The board change may carry an ESPN/NCAA id while the activity follows the
  // cached MAC calendar twin. Match active games against the incoming copy.
  const gameIds = await listLiveActivityGameIds();
  for (const gameId of gameIds) {
    if (gameId === game.id) continue;
    const cached = gameScheduleService.getGameById(gameId);
    if (!cached || !gamesDescribeSameEvent(cached, game)) continue;
    return await withGameLock(gameId, async () =>
      processGameActivities(gameId, game, now),
    );
  }
  return direct;
}

/** Alias used by callers that name the service explicitly. */
export const handleLiveActivityGameUpdate = handleGameUpdate;

let maintenanceRunning = false;

export async function runLiveActivityMaintenance(
  now: number = Date.now(),
): Promise<{ checked: number; sent: number; ended: number }> {
  if (maintenanceRunning) return { checked: 0, sent: 0, ended: 0 };
  maintenanceRunning = true;
  try {
    const activities = await listLiveActivities(["active", "ending"]);
    const byGame = new Map<string, LiveActivityRecord[]>();
    for (const activity of activities) {
      const list = byGame.get(activity.gameId) ?? [];
      list.push(activity);
      byGame.set(activity.gameId, list);
    }

    let sent = 0;
    let ended = 0;
    let checked = 0;

    await mapLimit(Array.from(byGame.keys()), 4, async (gameId) => {
      await withGameLock(gameId, async () => {
        // Re-read inside the lock so a stop or a token registration is not lost.
        const current = await listLiveActivitiesForGame(gameId, ["active", "ending"]);
        if (current.length === 0) return;
        checked += current.length;
        const result = await processGameActivities(gameId, null, now, { maintenance: true });
        sent += result.sent;
        ended += result.ended;
      });
    });

    await pruneLiveActivities(now);
    return { checked, sent, ended };
  } finally {
    maintenanceRunning = false;
  }
}

// ---------------------------------------------------------------------------
// Watcher lifecycle
// ---------------------------------------------------------------------------

const MAINTENANCE_INTERVAL_MS = 60 * 1000;
const FIRST_MAINTENANCE_DELAY_MS = 15 * 1000;

let stopBoardListener: (() => void) | null = null;
let maintenanceTimer: NodeJS.Timeout | null = null;
let firstMaintenanceTimer: NodeJS.Timeout | null = null;

/** Start board listeners and the once-a-minute Live Activity maintenance pass. */
export function startLiveActivityService(): void {
  if (stopBoardListener) return;
  stopBoardListener = onBoardUpdate((game) => {
    void handleGameUpdate(game).catch((error) => {
      console.error(
        "Live Activity board update failed:",
        error instanceof Error ? error.message : "unknown error",
      );
    });
  });
  const tick = () => {
    void runLiveActivityMaintenance().catch((error) => {
      console.error(
        "Live Activity maintenance failed:",
        error instanceof Error ? error.message : "unknown error",
      );
    });
  };
  firstMaintenanceTimer = setTimeout(tick, FIRST_MAINTENANCE_DELAY_MS);
  firstMaintenanceTimer.unref?.();
  maintenanceTimer = setInterval(tick, MAINTENANCE_INTERVAL_MS);
  maintenanceTimer.unref?.();
  console.log("Live Activity service started.");
}

export function stopLiveActivityServiceForTests(): void {
  if (stopBoardListener) {
    stopBoardListener();
    stopBoardListener = null;
  }
  if (maintenanceTimer) {
    clearInterval(maintenanceTimer);
    maintenanceTimer = null;
  }
  if (firstMaintenanceTimer) {
    clearTimeout(firstMaintenanceTimer);
    firstMaintenanceTimer = null;
  }
}

export function resetLiveActivityServiceForTests(): void {
  stopLiveActivityServiceForTests();
  senderOverride = null;
  gameLocks.clear();
  maintenanceRunning = false;
  for (const key of Object.keys(operationCounters) as Array<keyof typeof operationCounters>) {
    operationCounters[key] = 0;
  }
  clearLiveActivityMemoryForTests();
}

/** Run one maintenance pass now. Used by checks. */
export const runLiveActivityMaintenanceForTests = runLiveActivityMaintenance;
