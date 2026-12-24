import { dbAll, dbExec, dbRun, dbTransaction, getDatabaseGeneration } from "../lib/sqliteDb";
import type { ScoreGame } from "./espnScoreboardService";

/**
 * Durable copy of verified scoreboard snapshots, stored through the database
 * worker. On a server restart the snapshot is loaded back into memory; if the
 * provider fails, readers get that copy with a stale marker.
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
let schemaPromise: Promise<void> | null = null;
let schemaGeneration = -1;
let warningLogged = false;

function warn(error: unknown): void {
  if (warningLogged) return;
  warningLogged = true;
  console.error(
    "Scoreboard snapshot store unavailable:",
    error instanceof Error ? error.message : String(error),
  );
}

async function ensureSchema(): Promise<void> {
  const currentGeneration = getDatabaseGeneration();
  if (!schemaPromise || schemaGeneration !== currentGeneration) {
    schemaGeneration = currentGeneration;
    schemaPromise = dbExec(`
      CREATE TABLE IF NOT EXISTS scoreboard_snapshots (
        source_key TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        sport_id TEXT NOT NULL,
        date_key TEXT NOT NULL,
        games TEXT NOT NULL,
        fetched_at INTEGER NOT NULL,
        last_success_at INTEGER NOT NULL
      );
    `).catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  await schemaPromise;
}

/** Read every saved snapshot. Broken rows are skipped, not fatal. */
export async function loadScoreboardSnapshots(
  now = Date.now(),
): Promise<StoredScoreboardSnapshot[]> {
  try {
    await ensureSchema();
    const rows = await dbAll<{
      source_key: string;
      source: string;
      sport_id: string;
      date_key: string;
      games: string;
      fetched_at: number;
      last_success_at: number;
    }>(
      `SELECT source_key, source, sport_id, date_key, games, fetched_at, last_success_at
       FROM scoreboard_snapshots
       WHERE last_success_at >= ?`,
      [now - RETENTION_MS],
    );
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
export async function saveScoreboardSnapshot(
  snapshot: StoredScoreboardSnapshot,
): Promise<void> {
  try {
    await ensureSchema();
    await dbTransaction(
      [
        {
          sql: `INSERT INTO scoreboard_snapshots
                  (source_key, source, sport_id, date_key, games, fetched_at, last_success_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(source_key) DO UPDATE SET
                  source = excluded.source,
                  sport_id = excluded.sport_id,
                  date_key = excluded.date_key,
                  games = excluded.games,
                  fetched_at = excluded.fetched_at,
                  last_success_at = excluded.last_success_at`,
          params: [
            snapshot.key,
            snapshot.source,
            snapshot.sportId,
            snapshot.date || "auto",
            JSON.stringify(snapshot.games),
            snapshot.fetchedAt,
            snapshot.lastSuccessAt,
          ],
        },
        {
          sql: "DELETE FROM scoreboard_snapshots WHERE last_success_at < ?",
          params: [snapshot.lastSuccessAt - RETENTION_MS],
        },
      ],
      { retries: 4 },
    );
  } catch (error) {
    warn(error);
  }
}

/** Remove saved snapshots. Used by tests. */
export async function clearScoreboardSnapshots(): Promise<void> {
  try {
    await ensureSchema();
    await dbRun("DELETE FROM scoreboard_snapshots");
  } catch (error) {
    warn(error);
  }
}
