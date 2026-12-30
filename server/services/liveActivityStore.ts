import {
  dbAll,
  dbExec,
  dbGet,
  dbRun,
  getDatabaseGeneration,
  SqliteUnavailableError,
} from "../lib/sqliteDb";
import type { LiveActivityContentState, LiveActivityPlatform } from "@shared/liveActivities";

/**
 * Durable Live Activity registrations.
 *
 * These records are separate from notification subscriptions: an iOS Live
 * Activity has its own APNs token, and an Android live notification is tied to
 * one FCM device token per activity. A row holds only the activity id, game id,
 * platform, push token, last content state and delivery bookkeeping. There are
 * no reader accounts or names.
 */

export type LiveActivityStatus = "active" | "ending" | "ended";
export type LiveActivityPushResult = "sent" | "gone" | "failed" | "skipped" | "no_token";

export interface LiveActivityRecord {
  activityId: string;
  platform: LiveActivityPlatform;
  gameId: string;
  pushToken: string | null;
  state: LiveActivityContentState | null;
  lastSignature: string | null;
  status: LiveActivityStatus;
  endReason: string | null;
  startedAt: string;
  updatedAt: string;
  endedAt: string | null;
  lastPushAt: string | null;
  pushAttempts: number;
  endAttempts: number;
  consecutiveFailures: number;
  lastPushResult: LiveActivityPushResult | null;
}

export interface NewLiveActivityRecord {
  activityId: string;
  platform: LiveActivityPlatform;
  gameId: string;
  state: LiveActivityContentState;
  lastSignature: string;
  startedAt?: string;
}

export type LiveActivityPatch = Partial<
  Pick<
    LiveActivityRecord,
    | "pushToken"
    | "state"
    | "lastSignature"
    | "status"
    | "endReason"
    | "endedAt"
    | "updatedAt"
    | "lastPushAt"
    | "pushAttempts"
    | "endAttempts"
    | "consecutiveFailures"
    | "lastPushResult"
  >
>;

const memory = new Map<string, LiveActivityRecord>();
let schemaPromise: Promise<boolean> | null = null;
let schemaGeneration = -1;
let warningLogged = false;

const TERMINAL_RETENTION_MS = 24 * 60 * 60 * 1000;
const MAX_ACTIVE_ROWS = 25_000;
const MAX_PER_GAME = 5_000;

function warn(error: unknown): void {
  if (warningLogged) return;
  warningLogged = true;
  console.error(
    "Live Activity store unavailable:",
    error instanceof Error ? error.message : String(error),
  );
}

async function initializeStore(): Promise<boolean> {
  try {
    await dbExec(`
      CREATE TABLE IF NOT EXISTS live_activities (
        activity_id TEXT PRIMARY KEY,
        platform TEXT NOT NULL,
        game_id TEXT NOT NULL,
        push_token TEXT,
        state TEXT,
        last_signature TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        end_reason TEXT,
        started_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        ended_at TEXT,
        last_push_at TEXT,
        push_attempts INTEGER NOT NULL DEFAULT 0,
        end_attempts INTEGER NOT NULL DEFAULT 0,
        consecutive_failures INTEGER NOT NULL DEFAULT 0,
        last_push_result TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_live_activities_game
        ON live_activities (game_id, status);
      CREATE INDEX IF NOT EXISTS idx_live_activities_status
        ON live_activities (status, updated_at);
    `);
    return true;
  } catch (error) {
    if (error instanceof SqliteUnavailableError) {
      warn(error);
      return false;
    }
    throw error;
  }
}

async function openStore(): Promise<boolean> {
  const generation = getDatabaseGeneration();
  if (!schemaPromise || schemaGeneration !== generation) {
    schemaGeneration = generation;
    schemaPromise = initializeStore().catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  return schemaPromise;
}

function parseState(raw: unknown): LiveActivityContentState | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const parsed = JSON.parse(raw) as LiveActivityContentState;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function parseStatus(raw: unknown): LiveActivityStatus {
  return raw === "ending" || raw === "ended" ? raw : "active";
}

function parsePushResult(raw: unknown): LiveActivityPushResult | null {
  return raw === "sent" ||
    raw === "gone" ||
    raw === "failed" ||
    raw === "skipped" ||
    raw === "no_token"
    ? raw
    : null;
}

function rowToRecord(row: Record<string, unknown>): LiveActivityRecord | null {
  const activityId = String(row.activity_id ?? "");
  if (!activityId) return null;
  const platform = row.platform === "android" ? "android" : row.platform === "ios" ? "ios" : null;
  if (!platform) return null;
  return {
    activityId,
    platform,
    gameId: String(row.game_id ?? ""),
    pushToken: typeof row.push_token === "string" && row.push_token ? row.push_token : null,
    state: parseState(row.state),
    lastSignature: typeof row.last_signature === "string" ? row.last_signature : null,
    status: parseStatus(row.status),
    endReason: typeof row.end_reason === "string" ? row.end_reason : null,
    startedAt: String(row.started_at ?? ""),
    updatedAt: String(row.updated_at ?? ""),
    endedAt: typeof row.ended_at === "string" ? row.ended_at : null,
    lastPushAt: typeof row.last_push_at === "string" ? row.last_push_at : null,
    pushAttempts: Number(row.push_attempts ?? 0) || 0,
    endAttempts: Number(row.end_attempts ?? 0) || 0,
    consecutiveFailures: Number(row.consecutive_failures ?? 0) || 0,
    lastPushResult: parsePushResult(row.last_push_result),
  };
}

async function writeRecord(record: LiveActivityRecord): Promise<void> {
  memory.set(record.activityId, { ...record });
  if (!(await openStore())) return;
  await dbRun(
    `INSERT INTO live_activities
      (activity_id, platform, game_id, push_token, state, last_signature, status,
       end_reason, started_at, updated_at, ended_at, last_push_at, push_attempts,
       end_attempts, consecutive_failures, last_push_result)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(activity_id) DO UPDATE SET
       platform = excluded.platform,
       game_id = excluded.game_id,
       push_token = excluded.push_token,
       state = excluded.state,
       last_signature = excluded.last_signature,
       status = excluded.status,
       end_reason = excluded.end_reason,
       updated_at = excluded.updated_at,
       ended_at = excluded.ended_at,
       last_push_at = excluded.last_push_at,
       push_attempts = excluded.push_attempts,
       end_attempts = excluded.end_attempts,
       consecutive_failures = excluded.consecutive_failures,
       last_push_result = excluded.last_push_result`,
    [
      record.activityId,
      record.platform,
      record.gameId,
      record.pushToken,
      record.state ? JSON.stringify(record.state) : null,
      record.lastSignature,
      record.status,
      record.endReason,
      record.startedAt,
      record.updatedAt,
      record.endedAt,
      record.lastPushAt,
      record.pushAttempts,
      record.endAttempts,
      record.consecutiveFailures,
      record.lastPushResult,
    ],
    { retries: 3 },
  );
}

export async function createLiveActivity(input: NewLiveActivityRecord): Promise<LiveActivityRecord> {
  const now = new Date().toISOString();
  const record: LiveActivityRecord = {
    activityId: input.activityId,
    platform: input.platform,
    gameId: input.gameId,
    pushToken: null,
    state: input.state,
    lastSignature: input.lastSignature,
    status: "active",
    endReason: null,
    startedAt: input.startedAt ?? now,
    updatedAt: now,
    endedAt: null,
    lastPushAt: null,
    pushAttempts: 0,
    endAttempts: 0,
    consecutiveFailures: 0,
    lastPushResult: null,
  };
  await writeRecord(record);
  return record;
}

export async function getLiveActivity(activityId: string): Promise<LiveActivityRecord | null> {
  if (!activityId) return null;
  if (await openStore()) {
    const row = await dbGet<Record<string, unknown>>(
      "SELECT * FROM live_activities WHERE activity_id = ?",
      [activityId],
    );
    if (row) return rowToRecord(row);
    return null;
  }
  const local = memory.get(activityId);
  return local ? { ...local } : null;
}

export async function listLiveActivitiesForGame(
  gameId: string,
  statuses: LiveActivityStatus[] = ["active", "ending"],
): Promise<LiveActivityRecord[]> {
  if (!gameId) return [];
  const allowed = statuses.filter((status) => ["active", "ending", "ended"].includes(status));
  if (allowed.length === 0) return [];
  if (await openStore()) {
    const placeholders = allowed.map(() => "?").join(",");
    const rows = await dbAll<Record<string, unknown>>(
      `SELECT * FROM live_activities
       WHERE game_id = ? AND status IN (${placeholders})
       ORDER BY started_at ASC`,
      [gameId, ...allowed],
    );
    return rows.map(rowToRecord).filter((row): row is LiveActivityRecord => row !== null);
  }
  return Array.from(memory.values())
    .filter((record) => record.gameId === gameId && allowed.includes(record.status))
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((record) => ({ ...record }));
}

export async function listLiveActivities(
  statuses: LiveActivityStatus[] = ["active", "ending"],
  limit = MAX_ACTIVE_ROWS,
): Promise<LiveActivityRecord[]> {
  const allowed = statuses.filter((status) => ["active", "ending", "ended"].includes(status));
  if (allowed.length === 0) return [];
  const cap = Math.max(1, Math.min(MAX_ACTIVE_ROWS, Math.floor(limit)));
  if (await openStore()) {
    const placeholders = allowed.map(() => "?").join(",");
    const rows = await dbAll<Record<string, unknown>>(
      `SELECT * FROM live_activities
       WHERE status IN (${placeholders})
       ORDER BY started_at ASC
       LIMIT ?`,
      [...allowed, cap],
    );
    return rows.map(rowToRecord).filter((row): row is LiveActivityRecord => row !== null);
  }
  return Array.from(memory.values())
    .filter((record) => allowed.includes(record.status))
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .slice(0, cap)
    .map((record) => ({ ...record }));
}

/** Distinct game ids that have at least one active or ending activity. */
export async function listLiveActivityGameIds(): Promise<string[]> {
  if (await openStore()) {
    const rows = await dbAll<{ game_id: string }>(
      "SELECT DISTINCT game_id FROM live_activities WHERE status IN ('active', 'ending')",
    );
    return rows.map((row) => String(row.game_id)).filter(Boolean);
  }
  return Array.from(
    new Set(
      Array.from(memory.values())
        .filter((record) => record.status !== "ended")
        .map((record) => record.gameId),
    ),
  );
}

export async function countLiveActivities(
  statuses: LiveActivityStatus[] = ["active", "ending"],
): Promise<number> {
  const allowed = statuses.filter((status) => ["active", "ending", "ended"].includes(status));
  if (allowed.length === 0) return 0;
  if (await openStore()) {
    const placeholders = allowed.map(() => "?").join(",");
    const row = await dbGet<{ count: number }>(
      `SELECT COUNT(*) AS count FROM live_activities WHERE status IN (${placeholders})`,
      allowed,
    );
    return Number(row?.count ?? 0);
  }
  return Array.from(memory.values()).filter((record) => allowed.includes(record.status)).length;
}

const PATCH_COLUMNS: Record<keyof LiveActivityPatch, string> = {
  pushToken: "push_token",
  state: "state",
  lastSignature: "last_signature",
  status: "status",
  endReason: "end_reason",
  endedAt: "ended_at",
  updatedAt: "updated_at",
  lastPushAt: "last_push_at",
  pushAttempts: "push_attempts",
  endAttempts: "end_attempts",
  consecutiveFailures: "consecutive_failures",
  lastPushResult: "last_push_result",
};

function patchValue(key: keyof LiveActivityPatch, value: unknown): unknown {
  if (key === "state") return value ? JSON.stringify(value) : null;
  return value;
}

export async function updateLiveActivity(
  activityId: string,
  patch: LiveActivityPatch,
): Promise<LiveActivityRecord | null> {
  const existing = await getLiveActivity(activityId);
  if (!existing) return null;
  const next: LiveActivityRecord = {
    ...existing,
    ...patch,
    updatedAt: patch.updatedAt ?? new Date().toISOString(),
  };
  memory.set(activityId, { ...next });

  if (await openStore()) {
    const keys = Object.keys(patch).filter(
      (key): key is keyof LiveActivityPatch => key in PATCH_COLUMNS,
    );
    const assignments = keys.map((key) => `${PATCH_COLUMNS[key]} = ?`);
    assignments.push("updated_at = ?");
    const params: unknown[] = keys.map((key) => patchValue(key, patch[key]));
    params.push(next.updatedAt, activityId);
    await dbRun(
      `UPDATE live_activities SET ${assignments.join(", ")} WHERE activity_id = ?`,
      params,
      { retries: 3 },
    );
  }
  return next;
}

/** Mark an activity fully ended and drop its push token. */
export async function markLiveActivityEnded(
  activityId: string,
  reason: string,
  extra: LiveActivityPatch = {},
): Promise<LiveActivityRecord | null> {
  const now = new Date().toISOString();
  return await updateLiveActivity(activityId, {
    ...extra,
    status: "ended",
    endReason: reason,
    endedAt: now,
    updatedAt: now,
    pushToken: null,
    lastPushResult: extra.lastPushResult ?? "sent",
  });
}

export async function deleteLiveActivity(activityId: string): Promise<boolean> {
  const had = memory.delete(activityId);
  if (await openStore()) {
    const result = await dbRun("DELETE FROM live_activities WHERE activity_id = ?", [activityId]);
    return result.changes > 0 || had;
  }
  return had;
}

/** Remove old ended rows and return how many were removed. */
export async function pruneLiveActivities(now: number = Date.now()): Promise<number> {
  const cutoff = new Date(now - TERMINAL_RETENTION_MS).toISOString();
  let removed = 0;
  for (const [id, record] of Array.from(memory.entries())) {
    if (record.status === "ended" && (record.endedAt ?? record.updatedAt) < cutoff) {
      memory.delete(id);
      removed += 1;
    }
  }
  if (await openStore()) {
    const result = await dbRun(
      `DELETE FROM live_activities
       WHERE status = 'ended' AND COALESCE(ended_at, updated_at) < ?`,
      [cutoff],
      { retries: 2 },
    );
    removed += result.changes;
  }
  return removed;
}

export function liveActivityLimits(): { maxActive: number; maxPerGame: number } {
  return { maxActive: MAX_ACTIVE_ROWS, maxPerGame: MAX_PER_GAME };
}

/** Clear in-memory fallback rows. Used by checks. */
export function clearLiveActivityMemoryForTests(): void {
  memory.clear();
  schemaPromise = null;
  schemaGeneration = -1;
  warningLogged = false;
}
