import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { SECURITY_FLAG_RETENTION_DAYS } from "@shared/security";

/**
 * Small durable store built on Node's built-in SQLite.
 *
 * Push subscriptions, alert delivery records, feed health and recent server
 * errors live here so they survive a restart. Requires Node 24 or newer.
 */

export interface SqliteRunResult {
  changes: number | bigint;
  lastInsertRowid: number | bigint;
}

export interface SqliteStatement {
  all(...params: unknown[]): Record<string, unknown>[];
  get(...params: unknown[]): Record<string, unknown> | undefined;
  run(...params: unknown[]): SqliteRunResult;
}

export interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
}

type DatabaseSyncCtor = new (filename: string) => SqliteDatabase;

let database: SqliteDatabase | null = null;
let initialized = false;
let unavailableReason = "";

export function getDatabasePath(): string {
  const explicit = process.env.DATA_DB_PATH?.trim();
  if (explicit) return explicit;
  const legacy = process.env.PUSH_STORE_PATH?.trim();
  if (legacy) {
    return /\.json$/i.test(legacy) ? legacy.replace(/\.json$/i, ".sqlite") : `${legacy}.sqlite`;
  }
  return path.join(process.cwd(), "data", "mobile-maction.sqlite");
}

export function getLegacyPushStorePath(): string {
  return (
    process.env.PUSH_STORE_PATH?.trim() || path.join(process.cwd(), "data", "push-store.json")
  );
}

export function getDatabase(): SqliteDatabase | null {
  if (initialized) return database;
  initialized = true;
  try {
    const require = createRequire(import.meta.url);
    const sqlite = require("node:sqlite") as { DatabaseSync?: DatabaseSyncCtor };
    if (!sqlite?.DatabaseSync) {
      unavailableReason = "node:sqlite is not available in this Node version.";
      console.error("Durable store unavailable:", unavailableReason, "Use Node 24 or newer.");
      database = null;
      return null;
    }
    const dbPath = getDatabasePath();
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const db = new sqlite.DatabaseSync(dbPath);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA busy_timeout = 5000;");
    db.exec("PRAGMA foreign_keys = ON;");
    database = db;
    return database;
  } catch (error) {
    unavailableReason = error instanceof Error ? error.message : String(error);
    console.error("Could not open the durable store:", unavailableReason);
    database = null;
    return null;
  }
}

export function isDatabaseAvailable(): boolean {
  return getDatabase() !== null;
}

export function getDatabaseUnavailableReason(): string {
  if (!initialized) getDatabase();
  return unavailableReason;
}

/** Close the open database. Used by tests and the backup script. */
export function closeDatabase(): void {
  if (database) {
    try {
      database.exec("PRAGMA wal_checkpoint(TRUNCATE);");
      database.close();
    } catch {
      // Already closed or failed during shutdown.
    }
  }
  database = null;
  initialized = false;
}

export interface BackupResult {
  path: string;
  createdAt: string;
}

/** Write a consistent copy of the SQLite store and keep the last seven copies. */
export function createDatabaseBackup(directory?: string): BackupResult | null {
  const db = getDatabase();
  if (!db) return null;
  const targetDir = directory || process.env.DATA_BACKUP_DIR || path.join(process.cwd(), "data", "backups");
  fs.mkdirSync(targetDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const target = path.join(targetDir, `mobile-maction-${stamp}.sqlite`);
  const escaped = target.replace(/'/g, "''");
  try {
    // A backup is a full copy of the store, so expired security flags are
    // deleted first and cannot live on in the copy.
    try {
      const cutoff = new Date(
        Date.now() - SECURITY_FLAG_RETENTION_DAYS * 24 * 60 * 60 * 1000,
      ).toISOString();
      const hasFlagsTable = db
        .prepare(
          "SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = 'security_flags' LIMIT 1",
        )
        .get();
      if (hasFlagsTable) {
        db.prepare("DELETE FROM security_flags WHERE received_at < ?").run(cutoff);
      }
    } catch {
      // A cleanup miss must not stop the backup.
    }
    db.exec(`VACUUM INTO '${escaped}'`);
    const backups = fs
      .readdirSync(targetDir)
      .filter((name) => /^mobile-maction-.*\.sqlite$/.test(name))
      .sort();
    for (const old of backups.slice(0, Math.max(0, backups.length - 7))) {
      try {
        fs.unlinkSync(path.join(targetDir, old));
      } catch {
        // Keep going; an old copy is not worth failing a backup.
      }
    }
    return { path: target, createdAt: new Date().toISOString() };
  } catch (error) {
    console.error("Database backup failed:", error instanceof Error ? error.message : error);
    return null;
  }
}

let backupTimer: NodeJS.Timeout | null = null;

/** Run one backup after startup, then once a day. Safe to call more than once. */
export function startBackupScheduler(): void {
  if (backupTimer) return;
  const run = () => {
    const result = createDatabaseBackup();
    if (result) console.log(`Database backup written: ${result.path}`);
  };
  const first = setTimeout(run, 60 * 1000);
  first.unref?.();
  backupTimer = setInterval(run, 24 * 60 * 60 * 1000);
  backupTimer.unref?.();
}
