import { getDatabase } from "../lib/sqliteDb";
import type { ScoreGame } from "./espnScoreboardService";

/**
 * Durable copy of verified scoreboard snapshots.
 *
 * Snapshots live in the same SQLite store as push data, so a server restart
 * keeps the last verified scores. On the first score request after a restart
 * the snapshot is loaded back into memory; if the provider fails, readers get
 * that copy with a stale marker instead of an empty scoreboard.
 */

export interface StoredScoreboardSnapshot {
  key: string;
  source: "espn" | "ncaa";
  sportId: string;
  date?: string;
  games: ScoreGame[];
  fetchedAt: number;
  lastSuccessAt: number;
}

const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
let schemaReady = false;
let warningLogged = false;

function warn(error: unknown): void {
  if (warningLogged) return;
  warningLogged = true;
  console.error(
    "Scoreboard snapshot store unavailable:",
    error instanceof Error ? error.message : String(error),
  );
}

function openStore() {
  const db = getDatabase();
  if (!db) return null;
  if (!schemaReady) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS scoreboard_snapshots (
        source_key TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        sport_id TEXT NOT NULL,
        date_key TEXT NOT NULL,
        games TEXT NOT NULL,
        fetched_at INTEGER NOT NULL,
        last_success_at INTEGER NOT NULL
      );
    `);
    schemaReady = true;
  }
  return db;
}

/** Read every saved snapshot. Broken rows are skipped, not fatal. */
export function loadScoreboardSnapshots(now = Date.now()): StoredScoreboardSnapshot[] {
  try {
    const db = openStore();
    if (!db) return [];
    const rows = db
      .prepare(
        `SELECT source_key, source, sport_id, date_key, games, fetched_at, last_success_at
         FROM scoreboard_snapshots
         WHERE last_success_at >= ?`,
      )
      .all(now - RETENTION_MS);
    const snapshots: StoredScoreboardSnapshot[] = [];
    for (const row of rows) {
      try {
        const games = JSON.parse(String(row.games ?? "[]"));
        if (!Array.isArray(games)) continue;
        const fetchedAt = Number(row.fetched_at);
        const lastSuccessAt = Number(row.last_success_at);
        if (!Number.isFinite(fetchedAt) || !Number.isFinite(lastSuccessAt)) continue;
        const source = row.source === "ncaa" ? "ncaa" : "espn";
        const dateKey = String(row.date_key ?? "auto");
        snapshots.push({
          key: String(row.source_key),
          source,
          sportId: String(row.sport_id),
          ...(dateKey && dateKey !== "auto" ? { date: dateKey } : {}),
          games: games as ScoreGame[],
          fetchedAt,
          lastSuccessAt,
        });
      } catch {
        // Ignore one damaged row; the next provider fetch replaces it.
      }
    }
    return snapshots;
  } catch (error) {
    warn(error);
    return [];
  }
}

/** Save one verified snapshot and drop copies older than the retention window. */
export function saveScoreboardSnapshot(snapshot: StoredScoreboardSnapshot): void {
  try {
    const db = openStore();
    if (!db) return;
    db.prepare(
      `INSERT INTO scoreboard_snapshots
         (source_key, source, sport_id, date_key, games, fetched_at, last_success_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(source_key) DO UPDATE SET
         source = excluded.source,
         sport_id = excluded.sport_id,
         date_key = excluded.date_key,
         games = excluded.games,
         fetched_at = excluded.fetched_at,
         last_success_at = excluded.last_success_at`,
    ).run(
      snapshot.key,
      snapshot.source,
      snapshot.sportId,
      snapshot.date || "auto",
      JSON.stringify(snapshot.games),
      snapshot.fetchedAt,
      snapshot.lastSuccessAt,
    );
    db.prepare("DELETE FROM scoreboard_snapshots WHERE last_success_at < ?").run(
      snapshot.lastSuccessAt - RETENTION_MS,
    );
  } catch (error) {
    warn(error);
  }
}

/** Remove saved snapshots. Used by tests. */
export function clearScoreboardSnapshots(): void {
  try {
    const db = openStore();
    if (!db) return;
    db.prepare("DELETE FROM scoreboard_snapshots").run();
  } catch (error) {
    warn(error);
  }
}
