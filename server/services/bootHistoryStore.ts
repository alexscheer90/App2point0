import {
  dbAll,
  dbExec,
  dbGet,
  dbRun,
  getDatabaseGeneration,
} from "../lib/sqliteDb";

/**
 * Boot history in the durable SQLite store.
 *
 * Each process start adds one short row. After a restart the diagnostics
 * endpoint shows whether the count continued from the same database (durable
 * storage) or restarted at 1 (a fresh container filesystem).
 */

export interface CurrentBoot {
  bootCount: number;
  bootedAt: string;
  version: string;
  previousBootAt: string | null;
}

let schemaPromise: Promise<boolean> | null = null;
let schemaGeneration = -1;
let currentBoot: CurrentBoot | null = null;
let warned = false;

async function initializeSchema(): Promise<boolean> {
  try {
    await dbExec(`
      CREATE TABLE IF NOT EXISTS server_boots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        booted_at TEXT NOT NULL,
        version TEXT NOT NULL
      );
    `);
    return true;
  } catch (error) {
    if (!warned) {
      warned = true;
      console.error(
        "Boot history unavailable:",
        error instanceof Error ? error.message : String(error),
      );
    }
    return false;
  }
}

async function ensureSchema(): Promise<boolean> {
  const generation = getDatabaseGeneration();
  if (!schemaPromise || schemaGeneration !== generation) {
    schemaGeneration = generation;
    schemaPromise = initializeSchema().catch(() => {
      schemaPromise = null;
      return false;
    });
  }
  return schemaPromise;
}

/** Add one row for this process start. Safe to call once per boot. */
export async function recordBoot(version: string): Promise<CurrentBoot | null> {
  try {
    if (!(await ensureSchema())) return null;
    const previous = await dbGet<{ booted_at: string }>(
      "SELECT booted_at FROM server_boots ORDER BY id DESC LIMIT 1",
    );
    const bootedAt = new Date().toISOString();
    await dbRun("INSERT INTO server_boots (booted_at, version) VALUES (?, ?)", [
      bootedAt,
      version,
    ]);
    const countRow = await dbGet<{ count: number }>(
      "SELECT COUNT(*) AS count FROM server_boots",
    );
    currentBoot = {
      bootCount: Number(countRow?.count ?? 1),
      bootedAt,
      version,
      previousBootAt: previous?.booted_at ?? null,
    };
    return currentBoot;
  } catch (error) {
    if (!warned) {
      warned = true;
      console.error(
        "Boot history unavailable:",
        error instanceof Error ? error.message : String(error),
      );
    }
    return null;
  }
}

/** The boot row written by this process, if the store was available. */
export function getCurrentBoot(): CurrentBoot | null {
  return currentBoot;
}

export async function getBootHistory(limit = 10): Promise<{
  totalBoots: number;
  recent: Array<{ bootedAt: string; version: string }>;
}> {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  try {
    if (!(await ensureSchema())) return { totalBoots: 0, recent: [] };
    const totalRow = await dbGet<{ count: number }>(
      "SELECT COUNT(*) AS count FROM server_boots",
    );
    const rows = await dbAll<{ booted_at: string; version: string }>(
      "SELECT booted_at, version FROM server_boots ORDER BY id DESC LIMIT ?",
      [safeLimit],
    );
    return {
      totalBoots: Number(totalRow?.count ?? 0),
      recent: rows.map((row) => ({ bootedAt: String(row.booted_at), version: String(row.version) })),
    };
  } catch {
    return { totalBoots: 0, recent: [] };
  }
}

/** Test hook: clear the in-process boot row and cached schema. */
export function resetBootHistoryForTests(): void {
  currentBoot = null;
  schemaPromise = null;
  schemaGeneration = -1;
  warned = false;
}
