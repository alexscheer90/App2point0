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
  /** SHA-256 hex of the installation-scoped credential; null for legacy rows. */
  activitySecretHash: string | null;
  /** One-way key of the installation that started this activity; null for legacy rows. */
  installKey: string | null;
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
  activitySecretHash?: string | null;
  installKey?: string | null;
}

export interface LiveActivityStats {
  active: number;
  ending: number;
  endedLast24h: number;
  withToken: number;
  pushFailures: number;
  goneTokens: number;
  noToken: number;
  totalPushAttempts: number;
  totalEndAttempts: number;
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
        activity_secret_hash TEXT,
        install_key TEXT,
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
    // Additive migration for databases created before the activity credential.
    const columns = await dbAll<{ name?: string }>("PRAGMA table_info(live_activities)");
    if (!columns.some((column) => column.name === "activity_secret_hash")) {
      await dbExec("ALTER TABLE live_activities ADD COLUMN activity_secret_hash TEXT");
    }
    if (!columns.some((column) => column.name === "install_key")) {
      await dbExec("ALTER TABLE live_activities ADD COLUMN install_key TEXT");
    }
    await dbExec(
      "CREATE INDEX IF NOT EXISTS idx_live_activities_install_key ON live_activities (install_key)",
    );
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
    activitySecretHash:
      typeof row.activity_secret_hash === "string" && row.activity_secret_hash
        ? row.activity_secret_hash
        : null,
    installKey:
      typeof row.install_key === "string" && row.install_key ? row.install_key : null,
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
      (activity_id, platform, game_id, push_token, activity_secret_hash, install_key, state, last_signature, status,
       end_reason, started_at, updated_at, ended_at, last_push_at, push_attempts,
       end_attempts, consecutive_failures, last_push_result)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(activity_id) DO UPDATE SET
       platform = excluded.platform,
       game_id = excluded.game_id,
       push_token = excluded.push_token,
       activity_secret_hash = excluded.activity_secret_hash,
       install_key = COALESCE(excluded.install_key, live_activities.install_key),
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
      record.activitySecretHash,
      record.installKey,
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
    activitySecretHash: input.activitySecretHash ?? null,
    installKey: input.installKey ?? null,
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

/**
 * All rows tied to one installation key plus rows the caller proved with a
 * per-activity credential. Includes ended rows so deletion removes them too.
 */
export async function listLiveActivitiesForInstallation(
  installKey: string,
  verifiedActivityIds: string[] = [],
): Promise<LiveActivityRecord[]> {
  if (!/^[a-f0-9]{64}$/.test(installKey)) return [];
  const verified = Array.from(
    new Set(verifiedActivityIds.filter((id) => typeof id === "string" && id.length > 0)),
  );
  if (await openStore()) {
    const clauses = ["install_key = ?"];
    const params: unknown[] = [installKey];
    if (verified.length > 0) {
      clauses.push(`activity_id IN (${verified.map(() => "?").join(",")})`);
      params.push(...verified);
    }
    const rows = await dbAll<Record<string, unknown>>(
      `SELECT * FROM live_activities
       WHERE (${clauses.join(" OR ")})
       ORDER BY started_at ASC`,
      params,
    );
    return rows.map(rowToRecord).filter((row): row is LiveActivityRecord => row !== null);
  }
  return Array.from(memory.values())
    .filter((record) => record.installKey === installKey || verified.includes(record.activityId))
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((record) => ({ ...record }));
}

/**
 * Delete rows tied to one installation key plus rows whose per-activity
 * credential the caller proved. Ids alone are never accepted.
 */
export async function deleteLiveActivitiesForInstallation(
  installKey: string,
  verifiedActivityIds: string[],
): Promise<number> {
  if (!/^[a-f0-9]{64}$/.test(installKey)) return 0;
  const verified = Array.from(new Set(verifiedActivityIds));
  let removedMemory = 0;
  for (const [id, record] of Array.from(memory.entries())) {
    if (record.installKey === installKey || verified.includes(id)) {
      memory.delete(id);
      removedMemory += 1;
    }
  }
  if (await openStore()) {
    let removed = 0;
    const byKey = await dbRun("DELETE FROM live_activities WHERE install_key = ?", [installKey]);
    removed += byKey.changes;
    for (const id of verified) {
      const byId = await dbRun("DELETE FROM live_activities WHERE activity_id = ?", [id]);
      removed += byId.changes;
    }
    return removed;
  }
  return removedMemory;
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

/** Sanitized aggregate counts for operations diagnostics. No tokens or ids. */
export async function getLiveActivityStats(
  now: number = Date.now(),
): Promise<LiveActivityStats> {
  const cutoff = new Date(now - TERMINAL_RETENTION_MS).toISOString();
  if (await openStore()) {
    const row = await dbGet<Record<string, unknown>>(
      `SELECT
         COALESCE(SUM(CASE WHEN status IN ('active', 'ending') THEN 1 ELSE 0 END), 0) AS active,
         COALESCE(SUM(CASE WHEN status = 'ending' THEN 1 ELSE 0 END), 0) AS ending,
         COALESCE(SUM(CASE WHEN status = 'ended' AND COALESCE(ended_at, updated_at) >= ? THEN 1 ELSE 0 END), 0) AS ended_24h,
         COALESCE(SUM(CASE WHEN status IN ('active', 'ending') AND push_token IS NOT NULL THEN 1 ELSE 0 END), 0) AS with_token,
         COALESCE(SUM(CASE WHEN last_push_result = 'failed' THEN 1 ELSE 0 END), 0) AS push_failures,
         COALESCE(SUM(CASE WHEN last_push_result = 'gone' THEN 1 ELSE 0 END), 0) AS gone_tokens,
         COALESCE(SUM(CASE WHEN last_push_result = 'no_token' THEN 1 ELSE 0 END), 0) AS no_token,
         COALESCE(SUM(push_attempts), 0) AS total_push_attempts,
         COALESCE(SUM(end_attempts), 0) AS total_end_attempts
       FROM live_activities`,
      [cutoff],
    );
    const count = (key: string) => Number(row?.[key] ?? 0) || 0;
    return {
      active: count("active"),
      ending: count("ending"),
      endedLast24h: count("ended_24h"),
      withToken: count("with_token"),
      pushFailures: count("push_failures"),
      goneTokens: count("gone_tokens"),
      noToken: count("no_token"),
      totalPushAttempts: count("total_push_attempts"),
      totalEndAttempts: count("total_end_attempts"),
    };
  }
  const records = Array.from(memory.values());
  return {
    active: records.filter((record) => record.status !== "ended").length,
    ending: records.filter((record) => record.status === "ending").length,
    endedLast24h: records.filter(
      (record) =>
        record.status === "ended" && (record.endedAt ?? record.updatedAt) >= cutoff,
    ).length,
    withToken: records.filter(
      (record) => record.status !== "ended" && Boolean(record.pushToken),
    ).length,
    pushFailures: records.filter((record) => record.lastPushResult === "failed").length,
    goneTokens: records.filter((record) => record.lastPushResult === "gone").length,
    noToken: records.filter((record) => record.lastPushResult === "no_token").length,
    totalPushAttempts: records.reduce((sum, record) => sum + record.pushAttempts, 0),
    totalEndAttempts: records.reduce((sum, record) => sum + record.endAttempts, 0),
  };
}

/** Clear in-memory fallback rows. Used by checks. */
export function clearLiveActivityMemoryForTests(): void {
  memory.clear();
  schemaPromise = null;
  schemaGeneration = -1;
  warningLogged = false;
}
