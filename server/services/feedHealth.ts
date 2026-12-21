import { getDatabase } from "../lib/sqliteDb";
import { recordError } from "./errorMonitor";

/**
 * Health and last-success time for each outside data feed.
 *
 * Every feed call records one result. A single failure marks the feed as
 * "degraded"; two failures in a row mark it as "down" until a later call works.
 * The state is also saved in SQLite so the last success time survives restarts.
 */

export type FeedStatus = "unknown" | "ok" | "degraded" | "down";

export interface FeedHealth {
  id: string;
  label: string;
  status: FeedStatus;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  consecutiveFailures: number;
  lastError: string | null;
  lastDurationMs: number | null;
}

interface FeedRecord {
  id: string;
  label: string;
  lastAttemptAt: number | null;
  lastSuccessAt: number | null;
  lastFailureAt: number | null;
  consecutiveFailures: number;
  lastError: string | null;
  lastDurationMs: number | null;
}

const records = new Map<string, FeedRecord>();
let hydrated = false;
let tableReady = false;

function iso(value: number | null): string | null {
  return value ? new Date(value).toISOString() : null;
}

function ensureTable() {
  const db = getDatabase();
  if (!db) return null;
  if (!tableReady) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS feed_health (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        last_attempt_at INTEGER,
        last_success_at INTEGER,
        last_failure_at INTEGER,
        consecutive_failures INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        last_duration_ms INTEGER
      );
    `);
    tableReady = true;
  }
  return db;
}

function hydrate(): void {
  if (hydrated) return;
  hydrated = true;
  try {
    const db = ensureTable();
    if (!db) return;
    const rows = db.prepare("SELECT * FROM feed_health").all();
    for (const row of rows) {
      const id = String(row.id);
      if (records.has(id)) continue;
      records.set(id, {
        id,
        label: String(row.label || id),
        lastAttemptAt: row.last_attempt_at == null ? null : Number(row.last_attempt_at),
        lastSuccessAt: row.last_success_at == null ? null : Number(row.last_success_at),
        lastFailureAt: row.last_failure_at == null ? null : Number(row.last_failure_at),
        consecutiveFailures: Number(row.consecutive_failures ?? 0),
        lastError: row.last_error == null ? null : String(row.last_error),
        lastDurationMs: row.last_duration_ms == null ? null : Number(row.last_duration_ms),
      });
    }
  } catch (error) {
    console.error("Could not load feed health:", error instanceof Error ? error.message : error);
  }
}

function persist(record: FeedRecord): void {
  try {
    const db = ensureTable();
    if (!db) return;
    db.prepare(
      `INSERT INTO feed_health
       (id, label, last_attempt_at, last_success_at, last_failure_at, consecutive_failures, last_error, last_duration_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         label = excluded.label,
         last_attempt_at = excluded.last_attempt_at,
         last_success_at = excluded.last_success_at,
         last_failure_at = excluded.last_failure_at,
         consecutive_failures = excluded.consecutive_failures,
         last_error = excluded.last_error,
         last_duration_ms = excluded.last_duration_ms`,
    ).run(
      record.id,
      record.label,
      record.lastAttemptAt,
      record.lastSuccessAt,
      record.lastFailureAt,
      record.consecutiveFailures,
      record.lastError,
      record.lastDurationMs,
    );
  } catch (error) {
    console.error("Could not save feed health:", error instanceof Error ? error.message : error);
  }
}

/** Record the result of one feed request. */
export function recordFeedResult(
  id: string,
  label: string,
  ok: boolean,
  options: { startedAt?: number; error?: string } = {},
): void {
  hydrate();
  const now = Date.now();
  const existing = records.get(id) ?? {
    id,
    label,
    lastAttemptAt: null,
    lastSuccessAt: null,
    lastFailureAt: null,
    consecutiveFailures: 0,
    lastError: null,
    lastDurationMs: null,
  };

  existing.label = label;
  existing.lastAttemptAt = now;
  if (options.startedAt) existing.lastDurationMs = Math.max(0, now - options.startedAt);

  if (ok) {
    existing.lastSuccessAt = now;
    existing.consecutiveFailures = 0;
    existing.lastError = null;
  } else {
    existing.lastFailureAt = now;
    existing.consecutiveFailures += 1;
    existing.lastError = (options.error || "No data came back").slice(0, 180);
    recordError(`feed:${id}`, options.error || "No data came back", { feedId: id });
  }

  records.set(id, existing);
  persist(existing);
}

/** Current state of every feed that has been called since server start. */
export function getFeedHealth(): FeedHealth[] {
  hydrate();
  return Array.from(records.values()).map((record) => {
    let status: FeedStatus = "unknown";
    if (record.lastAttemptAt) {
      if (record.consecutiveFailures === 0) status = "ok";
      else if (record.consecutiveFailures === 1) status = "degraded";
      else status = "down";
    }
    return {
      id: record.id,
      label: record.label,
      status,
      lastAttemptAt: iso(record.lastAttemptAt),
      lastSuccessAt: iso(record.lastSuccessAt),
      lastFailureAt: iso(record.lastFailureAt),
      consecutiveFailures: record.consecutiveFailures,
      lastError: record.lastError,
      lastDurationMs: record.lastDurationMs,
    };
  });
}

/**
 * Health for the feeds the app depends on. Feeds that have not been called yet
 * appear as "unknown" so a reader can see the full list rather than a gap.
 */
export function getKnownFeedHealth(): FeedHealth[] {
  hydrate();
  const known: Array<[string, string]> = [
    ["mac-calendar", "MAC calendar"],
    ["standings", "MAC standings"],
    ["scores-espn", "Scores (ESPN)"],
    ["scores-ncaa", "Scores (NCAA)"],
    ["news", "School news feeds"],
    ["highlights", "MAC highlights"],
    ["school-schedule", "School schedules"],
  ];
  const current = new Map(getFeedHealth().map((feed) => [feed.id, feed]));
  return known.map(
    ([id, label]) =>
      current.get(id) ?? {
        id,
        label,
        status: "unknown",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastFailureAt: null,
        consecutiveFailures: 0,
        lastError: null,
        lastDurationMs: null,
      },
  );
}
