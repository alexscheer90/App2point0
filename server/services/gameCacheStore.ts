import type { Game } from "@shared/schema";
import { getDatabase } from "../lib/sqliteDb";

/**
 * Durable copy of cached games.
 *
 * The game cache backs shared `/games/:id` links and the score detail page.
 * Saving games in the same SQLite store as score snapshots means a link still
 * opens after a server restart, before any new score or calendar request runs.
 */

export interface StoredGameRecord {
  game: Game;
  lastSeen: number;
}

const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
let schemaReady = false;
let warningLogged = false;

function warn(error: unknown): void {
  if (warningLogged) return;
  warningLogged = true;
  console.error(
    "Game cache store unavailable:",
    error instanceof Error ? error.message : String(error),
  );
}

function openStore() {
  const db = getDatabase();
  if (!db) return null;
  if (!schemaReady) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS cached_games (
        game_id TEXT PRIMARY KEY,
        game TEXT NOT NULL,
        last_seen INTEGER NOT NULL
      );
    `);
    schemaReady = true;
  }
  return db;
}

/** Read saved games inside the retention window. Broken rows are skipped. */
export function loadCachedGames(now = Date.now()): StoredGameRecord[] {
  try {
    const db = openStore();
    if (!db) return [];
    const rows = db
      .prepare("SELECT game, last_seen FROM cached_games WHERE last_seen >= ?")
      .all(now - RETENTION_MS);
    const records: StoredGameRecord[] = [];
    for (const row of rows) {
      try {
        const game = JSON.parse(String(row.game ?? "{}")) as Game;
        const lastSeen = Number(row.last_seen);
        if (!game || typeof game.id !== "string" || !game.id || !Number.isFinite(lastSeen)) {
          continue;
        }
        records.push({ game, lastSeen });
      } catch {
        // Ignore one damaged row; a new request replaces it.
      }
    }
    return records;
  } catch (error) {
    warn(error);
    return [];
  }
}

/** Save changed games and drop copies older than the retention window. */
export function saveCachedGames(records: StoredGameRecord[]): void {
  if (records.length === 0) return;
  try {
    const db = openStore();
    if (!db) return;
    const statement = db.prepare(
      `INSERT INTO cached_games (game_id, game, last_seen)
       VALUES (?, ?, ?)
       ON CONFLICT(game_id) DO UPDATE SET
         game = excluded.game,
         last_seen = excluded.last_seen`,
    );
    let newest = 0;
    db.exec("BEGIN");
    try {
      for (const { game, lastSeen } of records) {
        if (!game?.id) continue;
        statement.run(game.id, JSON.stringify(game), lastSeen);
        newest = Math.max(newest, lastSeen);
      }
      if (newest > 0) {
        db.prepare("DELETE FROM cached_games WHERE last_seen < ?").run(newest - RETENTION_MS);
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  } catch (error) {
    warn(error);
  }
}

/** Remove saved games. Used by tests. */
export function clearCachedGames(): void {
  try {
    const db = openStore();
    if (!db) return;
    db.prepare("DELETE FROM cached_games").run();
  } catch (error) {
    warn(error);
  }
}
