import { getDatabase, type SqliteDatabase } from "../lib/sqliteDb";
import {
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
 * the check, the time the app ran it and the time the server received it.
 * There are no names, emails or hardware identifiers.
 */

export interface SavedSecurityFlags {
  ids: number[];
  receivedAt: string;
}

const MAX_ROWS = 20_000;
const MAX_MEMORY_ROWS = 500;
const memoryFallback: SecurityFlagRecord[] = [];
let nextMemoryId = 1;
let tableReadyFor: SqliteDatabase | null = null;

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
        detected_at TEXT NOT NULL,
        received_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS security_flags_received_at ON security_flags (received_at);
      CREATE INDEX IF NOT EXISTS security_flags_device_id ON security_flags (device_id);
    `);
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

/** Save one flag for each failed check. Returns null when nothing was saved. */
export function recordSecurityFlags(input: SecurityFlagRequest): SavedSecurityFlags | null {
  // One row per check, even if the request lists a check twice.
  const findings: SecurityFlagFinding[] = [];
  for (const finding of input.findings) {
    if (!findings.some((item) => item.check === finding.check)) findings.push(finding);
  }
  if (findings.length === 0) return null;

  const nowMs = Date.now();
  const receivedAt = new Date(nowMs).toISOString();
  const appVersion = input.appVersion?.trim().slice(0, 32) || null;
  const db = ensureTable();
  const ids: number[] = [];

  if (!db) {
    for (const finding of findings) {
      const record: SecurityFlagRecord = {
        id: nextMemoryId++,
        deviceId: input.deviceId,
        platform: input.platform,
        check: finding.check,
        appVersion,
        detectedAt: normalizeDetectedAt(finding.detectedAt, nowMs, receivedAt),
        receivedAt,
      };
      memoryFallback.push(record);
      if (memoryFallback.length > MAX_MEMORY_ROWS) memoryFallback.shift();
      ids.push(record.id);
    }
    return { ids, receivedAt };
  }

  prune(db, nowMs);
  const insert = db.prepare(
    `INSERT INTO security_flags
     (device_id, platform, check_name, app_version, detected_at, received_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  for (const finding of findings) {
    const result = insert.run(
      input.deviceId,
      input.platform,
      finding.check,
      appVersion,
      normalizeDetectedAt(finding.detectedAt, nowMs, receivedAt),
      receivedAt,
    );
    ids.push(Number(result.lastInsertRowid));
  }
  return { ids, receivedAt };
}

/** Recent flags for the admin list, newest first. */
export function getRecentSecurityFlags(limit = 100): SecurityFlagRecord[] {
  const capped = Math.max(1, Math.min(Math.floor(limit) || 1, 200));
  const db = ensureTable();
  if (!db) {
    pruneMemory(Date.now());
    return memoryFallback
      .slice(-capped)
      .reverse()
      .map((record) => ({ ...record }));
  }
  prune(db, Date.now());
  const rows = db
    .prepare(
      `SELECT id, device_id, platform, check_name, app_version, detected_at, received_at
       FROM security_flags ORDER BY id DESC LIMIT ?`,
    )
    .all(capped);
  return rows.map((row) => ({
    id: Number(row.id),
    deviceId: String(row.device_id),
    platform: String(row.platform) as SecurityPlatform,
    check: String(row.check_name) as SecurityCheck,
    appVersion: typeof row.app_version === "string" ? row.app_version : null,
    detectedAt: String(row.detected_at),
    receivedAt: String(row.received_at),
  }));
}

/** Counts of stored flags for monitoring. It holds no device IDs. */
export function getSecurityFlagSummary(): SecurityFlagSummary {
  const db = ensureTable();
  if (!db) {
    pruneMemory(Date.now());
    const devices = new Set(memoryFallback.map((record) => record.deviceId));
    return {
      total: memoryFallback.length,
      devices: devices.size,
      lastFlagAt: memoryFallback[memoryFallback.length - 1]?.receivedAt ?? null,
    };
  }
  prune(db, Date.now());
  const row = db
    .prepare(
      "SELECT COUNT(*) AS total, COUNT(DISTINCT device_id) AS devices, MAX(received_at) AS last_flag_at FROM security_flags",
    )
    .get();
  return {
    total: Number(row?.total ?? 0),
    devices: Number(row?.devices ?? 0),
    lastFlagAt: typeof row?.last_flag_at === "string" ? row.last_flag_at : null,
  };
}
