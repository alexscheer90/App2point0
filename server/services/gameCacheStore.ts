import type { Game } from "@shared/schema";
import { dbAll, dbExec, dbRun, dbTransaction, getDatabaseGeneration } from "../lib/sqliteDb";

/**
 * Durable copy of cached games, stored through the database worker.
 *
 * The game cache backs shared `/games/:id` links and the score detail page.
 * Saving games in the same SQLite store as score snapshots means a link still
 * opens after a server restart, before any new score or calendar request runs.
 */

export interface StoredGameRecord {
  game: Game;
  lastSeen: number;
}

const RECENT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const FINAL_RETENTION_MS = 180 * 24 * 60 * 60 * 1000;
const MAX_RECORDS = 5000;
let schemaPromise: Promise<void> | null = null;
let schemaGeneration = -1;
let warningLogged = false;

function warn(error: unknown): void {
  if (warningLogged) return;
  warningLogged = true;
  console.error(
    "Game cache store unavailable:",
    error instanceof Error ? error.message : String(error),
  );
}

function keepsRecord(status: string, lastSeen: number, now: number): boolean {
  if (!Number.isFinite(lastSeen)) return false;
  if (lastSeen >= now - RECENT_RETENTION_MS) return true;
  return status === "final" && lastSeen >= now - FINAL_RETENTION_MS;
}

async function ensureSchema(): Promise<void> {
  const currentGeneration = getDatabaseGeneration();
  if (!schemaPromise || schemaGeneration !== currentGeneration) {
    schemaGeneration = currentGeneration;
    schemaPromise = dbExec(`
      CREATE TABLE IF NOT EXISTS cached_games (
        game_id TEXT PRIMARY KEY,
        game TEXT NOT NULL,
        last_seen INTEGER NOT NULL
      );
    `).catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  await schemaPromise;
}

/** Read saved games inside the retention window. Broken rows are skipped. */
export async function loadCachedGames(now = Date.now()): Promise<StoredGameRecord[]> {
  try {
    await ensureSchema();
    const rows = await dbAll<{ game: string; last_seen: number }>(
      "SELECT game, last_seen FROM cached_games WHERE last_seen >= ?",
      [now - FINAL_RETENTION_MS],
    );
    const records: StoredGameRecord[] = [];
    for (const row of rows) {
      try {
        const game = JSON.parse(String(row.game ?? "{}")) as Game;
        const lastSeen = Number(row.last_seen);
        if (!game || typeof game.id !== "string" || !game.id || !Number.isFinite(lastSeen)) {
          continue;
        }
        if (!keepsRecord(String(game.status ?? ""), lastSeen, now)) continue;
        records.push({ game, lastSeen });
      } catch {
        // Ignore one damaged row; a new request replaces it.
      }
    }
    records.sort((a, b) => b.lastSeen - a.lastSeen);
    return records.slice(0, MAX_RECORDS);
  } catch (error) {
    warn(error);
    return [];
  }
}

/** Save changed games and drop copies older than the retention window. */
export async function saveCachedGames(records: StoredGameRecord[]): Promise<void> {
  if (records.length === 0) return;
  try {
    await ensureSchema();
    const statements: Array<{ sql: string; params?: unknown[] }> = [];
    let newest = 0;
    for (const { game, lastSeen } of records) {
      if (!game?.id) continue;
      statements.push({
        sql: `INSERT INTO cached_games (game_id, game, last_seen)
              VALUES (?, ?, ?)
              ON CONFLICT(game_id) DO UPDATE SET
                game = excluded.game,
                last_seen = excluded.last_seen`,
        params: [game.id, JSON.stringify(game), lastSeen],
      });
      newest = Math.max(newest, lastSeen);
    }
    if (statements.length === 0) return;
    const now = Math.max(newest, Date.now());
    statements.push({
      sql: `DELETE FROM cached_games
            WHERE last_seen < ?
               OR (last_seen < ? AND COALESCE(json_extract(game, '$.status'), '') != 'final')`,
      params: [now - FINAL_RETENTION_MS, now - RECENT_RETENTION_MS],
    });
    statements.push({
      sql: `DELETE FROM cached_games
            WHERE game_id NOT IN (SELECT game_id FROM cached_games ORDER BY last_seen DESC LIMIT ?)`,
      params: [MAX_RECORDS],
    });
    await dbTransaction(statements, { retries: 4 });
  } catch (error) {
    warn(error);
  }
}

/** Remove saved games. Used by tests. */
export async function clearCachedGames(): Promise<void> {
  try {
    await ensureSchema();
    await dbRun("DELETE FROM cached_games");
  } catch (error) {
    warn(error);
  }
}
