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

/**
 * Unfinished and schedule records are short-lived. Verified finals are kept
 * longer so a shared game link still opens months later, not just after a
 * restart. A row cap keeps the store bounded.
 */
const RECENT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const FINAL_RETENTION_MS = 180 * 24 * 60 * 60 * 1000;
const MAX_RECORDS = 5000;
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

function keepsRecord(status: string, lastSeen: number, now: number): boolean {
  if (!Number.isFinite(lastSeen)) return false;
  if (lastSeen >= now - RECENT_RETENTION_MS) return true;
  return status === "final" && lastSeen >= now - FINAL_RETENTION_MS;
}

function pruneStoredGames(db: ReturnType<typeof openStore>, now: number): void {
  if (!db) return;
  const rows = db.prepare("SELECT game_id, game, last_seen FROM cached_games").all();
  const keep: Array<{ id: string; lastSeen: number }> = [];
  const remove: string[] = [];
  for (const row of rows) {
    const id = String(row.game_id);
    const lastSeen = Number(row.last_seen);
    let status = "";
    try {
      const parsed = JSON.parse(String(row.game ?? "{}"));
      status = typeof parsed?.status === "string" ? parsed.status : "";
    } catch {
      // A damaged row cannot be kept.
    }
    if (!keepsRecord(status, lastSeen, now)) {
      remove.push(id);
      continue;
    }
    keep.push({ id, lastSeen });
  }
  keep.sort((a, b) => b.lastSeen - a.lastSeen);
  for (const extra of keep.slice(MAX_RECORDS)) remove.push(extra.id);
  if (remove.length === 0) return;
  const statement = db.prepare("DELETE FROM cached_games WHERE game_id = ?");
  for (const id of remove) statement.run(id);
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
      .all(now - FINAL_RETENTION_MS);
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
      pruneStoredGames(db, Math.max(newest, Date.now()));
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
