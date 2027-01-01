import {
  dbAll,
  dbExec,
  dbGet,
  dbRun,
  dbTransaction,
  getDatabaseGeneration,
  SqliteUnavailableError,
} from "../lib/sqliteDb";
import {
  SECURITY_DUPLICATE_WINDOW_MS,
  SECURITY_FLAG_RETENTION_DAYS,
  type SecurityCheck,
  type SecurityFlagFinding,
  type SecurityFlagRecord,
  type SecurityFlagRequest,
  type SecurityFlagSummary,
  type SecurityPlatform,
} from "@shared/security";

/**
 * Device security flags in the durable SQLite store (through the database
 * worker). A repeat of the same check from the same device inside a short
 * window is skipped, so a launch loop cannot flood the table. Expired rows are
 * hidden from reads at once and removed by the scheduled maintenance task.
 */

export interface SavedSecurityFlags {
  ids: number[];
  receivedAt: string;
  /** Findings skipped because the same check was saved for that device recently. */
  duplicates: number;
}

const MAX_ROWS = 20_000;
const MAX_MEMORY_ROWS = 500;
const MAINTENANCE_INTERVAL_MS = 6 * 60 * 60 * 1000;
const memoryFallback: SecurityFlagRecord[] = [];
let nextMemoryId = 1;
let schemaPromise: Promise<void> | null = null;
let schemaGeneration = -1;
let maintenanceTimer: NodeJS.Timeout | null = null;

async function ensureSchema(): Promise<void> {
  const currentGeneration = getDatabaseGeneration();
  if (!schemaPromise || schemaGeneration !== currentGeneration) {
    schemaGeneration = currentGeneration;
    schemaPromise = (async () => {
      await dbExec(`
        CREATE TABLE IF NOT EXISTS security_flags (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          device_id TEXT NOT NULL,
          platform TEXT NOT NULL,
          check_name TEXT NOT NULL,
          app_version TEXT,
          debug_build INTEGER NOT NULL DEFAULT 0,
          detected_at TEXT NOT NULL,
          received_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS security_flags_received_at ON security_flags (received_at);
        CREATE INDEX IF NOT EXISTS security_flags_device_id ON security_flags (device_id);
        CREATE INDEX IF NOT EXISTS security_flags_dedupe
          ON security_flags (device_id, platform, check_name, received_at);
      `);
      // Older databases were made before debug_build existed.
      const columns = await dbAll<{ name: string }>("PRAGMA table_info(security_flags)");
      if (!columns.some((column) => column.name === "debug_build")) {
        await dbExec("ALTER TABLE security_flags ADD COLUMN debug_build INTEGER NOT NULL DEFAULT 0");
      }
    })().catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  await schemaPromise;
}

/** Keep a client time only when it is real and not far in the future. */
function normalizeDetectedAt(value: string, receivedAtMs: number, receivedAt: string): string {
  const parsed = Date.parse(value);
  const earliest = Date.UTC(2020, 0, 1);
  const latest = receivedAtMs + 5 * 60 * 1000;
  if (!Number.isFinite(parsed) || parsed < earliest || parsed > latest) return receivedAt;
  return new Date(parsed).toISOString();
}

function retentionCutoff(nowMs: number): string {
  return new Date(
    nowMs - SECURITY_FLAG_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
}

/** Rows are added in time order, so expired ones sit at the front. */
function pruneMemory(nowMs: number): void {
  const cutoff = retentionCutoff(nowMs);
  while (memoryFallback.length > 0 && memoryFallback[0].receivedAt < cutoff) {
    memoryFallback.shift();
  }
}

function memorySummary(nowMs: number): SecurityFlagSummary {
  const cutoff = retentionCutoff(nowMs);
  const active = memoryFallback.filter((record) => record.receivedAt >= cutoff);
  const devices = new Set(active.map((record) => record.deviceId));
  return {
    total: active.length,
    devices: devices.size,
    lastFlagAt: active[active.length - 1]?.receivedAt ?? null,
    production: active.filter((record) => !record.debugBuild).length,
    debug: active.filter((record) => record.debugBuild).length,
  };
}

async function prune(nowMs: number): Promise<void> {
  const cutoff = retentionCutoff(nowMs);
  try {
    await dbRun("DELETE FROM security_flags WHERE received_at < ?", [cutoff], { retries: 2 });
    await dbRun(
      "DELETE FROM security_flags WHERE id NOT IN (SELECT id FROM security_flags ORDER BY id DESC LIMIT ?)",
      [MAX_ROWS],
      { retries: 2 },
    );
  } catch {
    // A failed prune must not block saving or reading a flag.
  }
}

/** Drop expired rows and cap the table. Called by the scheduler and by tests. */
export async function runSecurityFlagMaintenance(nowMs = Date.now()): Promise<void> {
  pruneMemory(nowMs);
  try {
    await ensureSchema();
    await prune(nowMs);
  } catch {
    // The memory copy is still pruned.
  }
}

/**
 * Run maintenance now and every six hours. Timers do not keep the process
 * alive, so a short-lived script or test can still exit.
 */
export function startSecurityFlagMaintenanceScheduler(
  intervalMs = MAINTENANCE_INTERVAL_MS,
): () => void {
  if (maintenanceTimer) return () => {};
  void runSecurityFlagMaintenance();
  maintenanceTimer = setInterval(
    () => void runSecurityFlagMaintenance(),
    Math.max(60_000, intervalMs),
  );
  maintenanceTimer.unref?.();
  return () => {
    if (maintenanceTimer) {
      clearInterval(maintenanceTimer);
      maintenanceTimer = null;
    }
  };
}

function recordMemory(
  input: SecurityFlagRequest,
  findings: SecurityFlagFinding[],
  nowMs: number,
): SavedSecurityFlags {
  const receivedAt = new Date(nowMs).toISOString();
  const duplicateCutoff = new Date(nowMs - SECURITY_DUPLICATE_WINDOW_MS).toISOString();
  const appVersion = input.appVersion?.trim().slice(0, 32) || null;
  const debugBuild = input.debugBuild === true;
  const ids: number[] = [];
  let duplicates = 0;
  for (const finding of findings) {
    const recent = memoryFallback.some(
      (record) =>
        record.deviceId === input.deviceId &&
        record.platform === input.platform &&
        record.check === finding.check &&
        record.receivedAt >= duplicateCutoff,
    );
    if (recent) {
      duplicates += 1;
      continue;
    }
    const record: SecurityFlagRecord = {
      id: nextMemoryId++,
      deviceId: input.deviceId,
      platform: input.platform,
      check: finding.check,
      appVersion,
      debugBuild,
      detectedAt: normalizeDetectedAt(finding.detectedAt, nowMs, receivedAt),
      receivedAt,
    };
    memoryFallback.push(record);
    if (memoryFallback.length > MAX_MEMORY_ROWS) memoryFallback.shift();
    ids.push(record.id);
  }
  return { ids, receivedAt, duplicates };
}

/** Save one flag for each failed check that is not a recent repeat. */
export async function recordSecurityFlags(
  input: SecurityFlagRequest,
  nowMs = Date.now(),
): Promise<SavedSecurityFlags> {
  // One row per check, even if the request lists a check twice.
  const findings: SecurityFlagFinding[] = [];
  for (const finding of input.findings) {
    if (!findings.some((item) => item.check === finding.check)) findings.push(finding);
  }

  const receivedAt = new Date(nowMs).toISOString();
  const duplicateCutoff = new Date(nowMs - SECURITY_DUPLICATE_WINDOW_MS).toISOString();
  const appVersion = input.appVersion?.trim().slice(0, 32) || null;
  const debugBuild = input.debugBuild === true;

  try {
    await ensureSchema();
    if (findings.length === 0) return { ids: [], receivedAt, duplicates: 0 };
    const statements = findings.map((finding) => ({
      method: "run" as const,
      sql: `INSERT INTO security_flags
              (device_id, platform, check_name, app_version, debug_build, detected_at, received_at)
            SELECT ?, ?, ?, ?, ?, ?, ?
            WHERE NOT EXISTS (
              SELECT 1 FROM security_flags
              WHERE device_id = ? AND platform = ? AND check_name = ? AND received_at >= ?
            )`,
      params: [
        input.deviceId,
        input.platform,
        finding.check,
        appVersion,
        debugBuild ? 1 : 0,
        normalizeDetectedAt(finding.detectedAt, nowMs, receivedAt),
        receivedAt,
        input.deviceId,
        input.platform,
        finding.check,
        duplicateCutoff,
      ],
    }));
    const results = await dbTransaction(statements, { retries: 4 });
    const ids: number[] = [];
    let duplicates = 0;
    for (const result of results) {
      if (result && typeof result === "object" && "changes" in result) {
        const run = result as { changes: number; lastInsertRowid: number };
        if (run.changes > 0) ids.push(run.lastInsertRowid);
        else duplicates += 1;
      }
    }
    return { ids, receivedAt, duplicates };
  } catch (error) {
    if (error instanceof SqliteUnavailableError) {
      return recordMemory(input, findings, nowMs);
    }
    throw error;
  }
}

/**
 * Delete every stored flag for one hashed installation identifier. Used by the
 * privacy deletion route. Returns the number of rows removed.
 */
export async function deleteSecurityFlagsForDevice(deviceId: string): Promise<number> {
  let removedMemory = 0;
  for (let index = memoryFallback.length - 1; index >= 0; index -= 1) {
    if (memoryFallback[index].deviceId === deviceId) {
      memoryFallback.splice(index, 1);
      removedMemory += 1;
    }
  }
  try {
    await ensureSchema();
    const result = await dbRun("DELETE FROM security_flags WHERE device_id = ?", [deviceId]);
    return result.changes;
  } catch (error) {
    if (error instanceof SqliteUnavailableError) return removedMemory;
    throw error;
  }
}

/** Recent flags for the admin list, newest first. Expired rows are never listed. */
export async function getRecentSecurityFlags(
  limit = 100,
  nowMs = Date.now(),
): Promise<SecurityFlagRecord[]> {
  const capped = Math.max(1, Math.min(Math.floor(limit) || 1, 200));
  const cutoff = retentionCutoff(nowMs);
  try {
    await ensureSchema();
    const rows = await dbAll<Record<string, unknown>>(
      `SELECT id, device_id, platform, check_name, app_version, debug_build, detected_at, received_at
       FROM security_flags WHERE received_at >= ? ORDER BY id DESC LIMIT ?`,
      [cutoff, capped],
    );
    return rows.map((row) => ({
      id: Number(row.id),
      deviceId: String(row.device_id),
      platform: String(row.platform) as SecurityPlatform,
      check: String(row.check_name) as SecurityCheck,
      appVersion: typeof row.app_version === "string" ? row.app_version : null,
      debugBuild: Number(row.debug_build) === 1,
      detectedAt: String(row.detected_at),
      receivedAt: String(row.received_at),
    }));
  } catch (error) {
    if (error instanceof SqliteUnavailableError) {
      return memoryFallback
        .filter((record) => record.receivedAt >= cutoff)
        .slice(-capped)
        .reverse()
        .map((record) => ({ ...record }));
    }
    throw error;
  }
}

/** Counts of stored flags for monitoring. It holds no device IDs. */
export async function getSecurityFlagSummary(nowMs = Date.now()): Promise<SecurityFlagSummary> {
  const cutoff = retentionCutoff(nowMs);
  try {
    await ensureSchema();
    const row = await dbGet<{
      total: number;
      devices: number;
      last_flag_at: string | null;
      production: number;
      debug: number;
    }>(
      `SELECT COUNT(*) AS total, COUNT(DISTINCT device_id) AS devices,
              MAX(received_at) AS last_flag_at,
              COALESCE(SUM(CASE WHEN debug_build = 1 THEN 0 ELSE 1 END), 0) AS production,
              COALESCE(SUM(CASE WHEN debug_build = 1 THEN 1 ELSE 0 END), 0) AS debug
       FROM security_flags WHERE received_at >= ?`,
      [cutoff],
    );
    return {
      total: Number(row?.total ?? 0),
      devices: Number(row?.devices ?? 0),
      lastFlagAt: typeof row?.last_flag_at === "string" ? row.last_flag_at : null,
      production: Number(row?.production ?? 0),
      debug: Number(row?.debug ?? 0),
    };
  } catch (error) {
    if (error instanceof SqliteUnavailableError) {
      const fallback = memorySummary(nowMs);
      return fallback;
    }
    // Status checks must still answer when the store is temporarily busy.
    return memorySummary(nowMs);
  }
}
