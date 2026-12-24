import { dbAll, dbExec, dbRun, getDatabaseGeneration } from "../lib/sqliteDb";

/**
 * Last good copies of outside feed data, saved in SQLite through the worker.
 *
 * The live services keep their own memory caches. This store is the durable
 * copy for the next server start: if a provider is down on first launch, the
 * service can still show the last verified data marked stale. Only successful
 * provider reads are saved. The data is JSON so each service keeps its own
 * existing shape.
 */

export interface FeedSnapshot<T> {
  data: T;
  /** Time of the successful provider read (ms). Never the time of a failure. */
  fetchedAt: number;
}

const memory = new Map<string, FeedSnapshot<unknown>>();
let schemaPromise: Promise<void> | null = null;
let schemaGeneration = -1;
let hydratePromise: Promise<void> | null = null;
let hydratedGeneration = -1;
let warningLogged = false;

function warn(error: unknown): void {
  if (warningLogged) return;
  warningLogged = true;
  console.error(
    "Could not save feed snapshot:",
    error instanceof Error ? error.message : error,
  );
}

async function ensureSchema(): Promise<void> {
  const currentGeneration = getDatabaseGeneration();
  if (!schemaPromise || schemaGeneration !== currentGeneration) {
    schemaGeneration = currentGeneration;
    schemaPromise = dbExec(`
      CREATE TABLE IF NOT EXISTS feed_snapshots (
        key TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        fetched_at INTEGER NOT NULL,
        saved_at INTEGER NOT NULL
      );
    `).catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  await schemaPromise;
}

async function hydrate(): Promise<void> {
  const currentGeneration = getDatabaseGeneration();
  if (hydratedGeneration === currentGeneration) return;
  if (hydratePromise) return hydratePromise;
  hydratePromise = (async () => {
    try {
      await ensureSchema();
      const rows = await dbAll<Record<string, unknown>>(
        "SELECT key, payload, fetched_at FROM feed_snapshots",
      );
      for (const row of rows) {
        const key = String(row.key ?? "");
        if (!key || memory.has(key)) continue;
        try {
          const data = JSON.parse(String(row.payload ?? "null"));
          const fetchedAt = Number(row.fetched_at);
          if (!Number.isFinite(fetchedAt) || data === null || data === undefined) continue;
          memory.set(key, { data, fetchedAt });
        } catch {
          // A corrupt row is ignored; the provider read will replace it.
        }
      }
      hydratedGeneration = currentGeneration;
    } catch (error) {
      console.error(
        "Could not load feed snapshots:",
        error instanceof Error ? error.message : error,
      );
    } finally {
      hydratePromise = null;
    }
  })();
  return hydratePromise;
}

/** Read the saved copy for a feed key, or null when none is saved. */
export async function getFeedSnapshot<T>(key: string): Promise<FeedSnapshot<T> | null> {
  await hydrate();
  const entry = memory.get(key);
  return entry ? { data: entry.data as T, fetchedAt: entry.fetchedAt } : null;
}

/** Save a successful provider read. Memory updates at once; SQLite saves async. */
export async function saveFeedSnapshot<T>(
  key: string,
  data: T,
  fetchedAt: number = Date.now(),
): Promise<void> {
  memory.set(key, { data, fetchedAt });
  try {
    await ensureSchema();
    await dbRun(
      `INSERT INTO feed_snapshots (key, payload, fetched_at, saved_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         payload = excluded.payload,
         fetched_at = excluded.fetched_at,
         saved_at = excluded.saved_at`,
      [key, JSON.stringify(data), fetchedAt, Date.now()],
      { retries: 2, timeoutMs: 4000 },
    );
  } catch (error) {
    warn(error);
  }
}
