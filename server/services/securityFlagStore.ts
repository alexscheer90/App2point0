import { getDatabase, type SqliteDatabase } from "../lib/sqliteDb";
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
 * Device security flags in the durable SQLite store.
 *
 * A phone app sends one flag for each failed check (jailbreak, root or an
 * attached debugger). Each row keeps the random app device ID, the platform,
 * the check, whether the build was a debug build, the time the app ran the
 * check and the time the server received it. There are no names, emails or
 * hardware identifiers.
 *
 * A repeat of the same check from the same device inside a short window is
 * skipped, so a launch loop cannot flood the table. Expired rows are hidden
 * from reads at once and removed by the scheduled maintenance task.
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
let tableReadyFor: SqliteDatabase | null = null;
let maintenanceTimer: NodeJS.Timeout | null = null;

function ensureTable(): SqliteDatabase | null {
  const db = getDatabase();
  if (!db) return null;
  if (tableReadyFor !== db) {
    db.exec(`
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
    const columns = db.prepare("PRAGMA table_info(security_flags)").all();
    if (!columns.some((column) => column.name === "debug_build")) {
      db.exec("ALTER TABLE security_flags ADD COLUMN debug_build INTEGER NOT NULL DEFAULT 0");
    }
    tableReadyFor = db;
  }
  return db;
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

function prune(db: SqliteDatabase, nowMs: number): void {
  const cutoff = retentionCutoff(nowMs);
  try {
    db.prepare("DELETE FROM security_flags WHERE received_at < ?").run(cutoff);
    db.prepare(
      "DELETE FROM security_flags WHERE id NOT IN (SELECT id FROM security_flags ORDER BY id DESC LIMIT ?)",
    ).run(MAX_ROWS);
  } catch {
    // A failed prune must not block saving or reading a flag.
  }
}

/** Rows are added in time order, so expired ones sit at the front. */
function pruneMemory(nowMs: number): void {
  const cutoff = retentionCutoff(nowMs);
  while (memoryFallback.length > 0 && memoryFallback[0].receivedAt < cutoff) {
    memoryFallback.shift();
  }
}

/** Drop expired rows and cap the table. Called by the scheduler and by tests. */
export function runSecurityFlagMaintenance(nowMs = Date.now()): void {
  pruneMemory(nowMs);
  const db = ensureTable();
  if (db) prune(db, nowMs);
}

/**
 * Run maintenance now and every six hours. Timers do not keep the process
 * alive, so a short-lived script or test can still exit.
 */
export function startSecurityFlagMaintenanceScheduler(
  intervalMs = MAINTENANCE_INTERVAL_MS,
): () => void {
  if (maintenanceTimer) return () => {};
  runSecurityFlagMaintenance();
  maintenanceTimer = setInterval(
    () => runSecurityFlagMaintenance(),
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

/** Save one flag for each failed check that is not a recent repeat. */
export function recordSecurityFlags(
  input: SecurityFlagRequest,
  nowMs = Date.now(),
): SavedSecurityFlags {
  // One row per check, even if the request lists a check twice.
  const findings: SecurityFlagFinding[] = [];
  for (const finding of input.findings) {
    if (!findings.some((item) => item.check === finding.check)) findings.push(finding);
  }

  const receivedAt = new Date(nowMs).toISOString();
  const duplicateCutoff = new Date(nowMs - SECURITY_DUPLICATE_WINDOW_MS).toISOString();
  const appVersion = input.appVersion?.trim().slice(0, 32) || null;
  const debugBuild = input.debugBuild === true;
  const db = ensureTable();
  const ids: number[] = [];
  let duplicates = 0;

  if (!db) {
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

  const findRecent = db.prepare(
    `SELECT 1 AS found FROM security_flags
     WHERE device_id = ? AND platform = ? AND check_name = ? AND received_at >= ?
     LIMIT 1`,
  );
  const insert = db.prepare(
    `INSERT INTO security_flags
     (device_id, platform, check_name, app_version, debug_build, detected_at, received_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const finding of findings) {
    if (findRecent.get(input.deviceId, input.platform, finding.check, duplicateCutoff)) {
      duplicates += 1;
      continue;
    }
    const result = insert.run(
      input.deviceId,
      input.platform,
      finding.check,
      appVersion,
      debugBuild ? 1 : 0,
      normalizeDetectedAt(finding.detectedAt, nowMs, receivedAt),
      receivedAt,
    );
    ids.push(Number(result.lastInsertRowid));
  }
  return { ids, receivedAt, duplicates };
}

/** Recent flags for the admin list, newest first. Expired rows are never listed. */
export function getRecentSecurityFlags(limit = 100, nowMs = Date.now()): SecurityFlagRecord[] {
  const capped = Math.max(1, Math.min(Math.floor(limit) || 1, 200));
  const cutoff = retentionCutoff(nowMs);
  const db = ensureTable();
  if (!db) {
    return memoryFallback
      .filter((record) => record.receivedAt >= cutoff)
      .slice(-capped)
      .reverse()
      .map((record) => ({ ...record }));
  }
  const rows = db
    .prepare(
      `SELECT id, device_id, platform, check_name, app_version, debug_build, detected_at, received_at
       FROM security_flags WHERE received_at >= ? ORDER BY id DESC LIMIT ?`,
    )
    .all(cutoff, capped);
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
}

/** Counts of stored flags for monitoring. It holds no device IDs. */
export function getSecurityFlagSummary(nowMs = Date.now()): SecurityFlagSummary {
  const cutoff = retentionCutoff(nowMs);
  const db = ensureTable();
  if (!db) {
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
  const row = db
    .prepare(
      `SELECT COUNT(*) AS total, COUNT(DISTINCT device_id) AS devices,
              MAX(received_at) AS last_flag_at,
              COALESCE(SUM(CASE WHEN debug_build = 1 THEN 0 ELSE 1 END), 0) AS production,
              COALESCE(SUM(CASE WHEN debug_build = 1 THEN 1 ELSE 0 END), 0) AS debug
       FROM security_flags WHERE received_at >= ?`,
    )
    .get(cutoff);
  return {
    total: Number(row?.total ?? 0),
    devices: Number(row?.devices ?? 0),
    lastFlagAt: typeof row?.last_flag_at === "string" ? row.last_flag_at : null,
    production: Number(row?.production ?? 0),
    debug: Number(row?.debug ?? 0),
  };
}
