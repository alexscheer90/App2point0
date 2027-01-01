import { dbAll, dbExec, dbGet, dbRun, getDatabaseGeneration, isDatabaseAvailable } from "../lib/sqliteDb";
import { redactLogText } from "../lib/logRedaction";

/**
 * Persistent server error log. Each entry is short and never includes request
 * bodies, so reader data does not leak into the operations table.
 *
 * Error writes use the worker store with no retry and a short lock timeout, so
 * a busy database cannot turn an error log line into a second long stall.
 */

export interface OperationalError {
  id?: number;
  at: string;
  context: string;
  message: string;
  detail?: string | null;
}

interface ErrorRow {
  id: number;
  occurred_at: string;
  context: string;
  message: string;
  detail: string | null;
}

const memoryFallback: OperationalError[] = [];
const MAX_ROWS = 1000;
const PRUNE_EVERY = 100;
let schemaPromise: Promise<void> | null = null;
let schemaGeneration = -1;
let savedSincePrune = 0;
let warningLogged = false;

function warn(error: unknown): void {
  if (warningLogged) return;
  warningLogged = true;
  console.error(
    "Could not save an operational error:",
    error instanceof Error ? error.message : error,
  );
}

async function ensureSchema(): Promise<void> {
  const currentGeneration = getDatabaseGeneration();
  if (!schemaPromise || schemaGeneration !== currentGeneration) {
    schemaGeneration = currentGeneration;
    schemaPromise = (async () => {
      await dbExec(`
        CREATE TABLE IF NOT EXISTS operational_errors (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          occurred_at TEXT NOT NULL,
          context TEXT NOT NULL,
          message TEXT NOT NULL,
          detail TEXT
        );
      `);
    })().catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  await schemaPromise;
}

function fallback(entry: OperationalError): void {
  memoryFallback.push(entry);
  if (memoryFallback.length > 100) memoryFallback.shift();
}

export async function recordError(
  context: string,
  error: unknown,
  meta?: Record<string, string | number | boolean | null | undefined>,
): Promise<void> {
  const message = redactLogText(
    error instanceof Error ? error.message : typeof error === "string" ? error : "Unknown error",
  );
  let detail = error instanceof Error ? redactLogText(error.stack ?? "") : undefined;
  if (meta) {
    const metaText = Object.entries(meta)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => `${key}=${redactLogText(String(value))}`)
      .join(" ");
    if (metaText) detail = [metaText, detail].filter(Boolean).join("\n");
  }

  const entry: OperationalError = {
    at: new Date().toISOString(),
    context: redactLogText(context).slice(0, 80),
    message: message.slice(0, 300),
    detail: detail ? detail.slice(0, 1500) : null,
  };

  try {
    await ensureSchema();
    await dbRun(
      "INSERT INTO operational_errors (occurred_at, context, message, detail) VALUES (?, ?, ?, ?)",
      [entry.at, entry.context, entry.message, entry.detail ?? null],
      // No retry: a lock must not multiply error-logging waits. The short
      // timeout keeps the write bounded even inside its worker turn.
      { retries: 0, busyTimeoutMs: 20, timeoutMs: 1500 },
    );
    savedSincePrune += 1;
    // Prune in batches instead of deleting on every error insert.
    if (savedSincePrune >= PRUNE_EVERY) {
      savedSincePrune = 0;
      void dbRun(
        "DELETE FROM operational_errors WHERE id NOT IN (SELECT id FROM operational_errors ORDER BY id DESC LIMIT ?)",
        [MAX_ROWS],
        { retries: 0, busyTimeoutMs: 20, timeoutMs: 1500 },
      ).catch(() => {});
    }
  } catch (storageError) {
    fallback(entry);
    warn(storageError);
  }
}

export async function getRecentErrors(limit = 20): Promise<OperationalError[]> {
  const capped = Math.max(1, Math.min(limit, 200));
  try {
    await ensureSchema();
    const rows = await dbAll<ErrorRow>(
      "SELECT id, occurred_at, context, message, detail FROM operational_errors ORDER BY id DESC LIMIT ?",
      [capped],
    );
    const fromDb = rows.map((row) => ({
      id: Number(row.id),
      at: row.occurred_at,
      context: row.context,
      message: row.message,
      detail: row.detail,
    }));
    const combined = [...fromDb, ...memoryFallback]
      .sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0) || (b.id ?? 0) - (a.id ?? 0))
      .slice(0, capped);
    return combined;
  } catch {
    return memoryFallback.slice(-capped).reverse();
  }
}

export async function getErrorCount(): Promise<number> {
  try {
    await ensureSchema();
    const row = await dbGet<{ count: number }>("SELECT COUNT(*) AS count FROM operational_errors");
    return Number(row?.count ?? 0) + memoryFallback.length;
  } catch {
    return memoryFallback.length;
  }
}

export function isErrorStoreDurable(): boolean {
  return isDatabaseAvailable();
}
