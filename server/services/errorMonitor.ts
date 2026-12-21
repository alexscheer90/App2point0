import { getDatabase } from "../lib/sqliteDb";

/**
 * Persistent server error log. Each entry is short and never includes request
 * bodies, so reader data does not leak into the operations table.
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
let tableReady = false;

function ensureTable() {
  const db = getDatabase();
  if (!db) return null;
  if (!tableReady) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS operational_errors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        occurred_at TEXT NOT NULL,
        context TEXT NOT NULL,
        message TEXT NOT NULL,
        detail TEXT
      );
    `);
    tableReady = true;
  }
  return db;
}

export function recordError(
  context: string,
  error: unknown,
  meta?: Record<string, string | number | boolean | null | undefined>,
): void {
  const message =
    error instanceof Error ? error.message : typeof error === "string" ? error : "Unknown error";
  let detail = error instanceof Error ? error.stack : undefined;
  if (meta) {
    const metaText = Object.entries(meta)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => `${key}=${String(value)}`)
      .join(" ");
    if (metaText) detail = [metaText, detail].filter(Boolean).join("\n");
  }

  const entry: OperationalError = {
    at: new Date().toISOString(),
    context: context.slice(0, 80),
    message: message.slice(0, 300),
    detail: detail ? detail.slice(0, 1500) : null,
  };

  try {
    const db = ensureTable();
    if (!db) {
      memoryFallback.push(entry);
      if (memoryFallback.length > 100) memoryFallback.shift();
      return;
    }
    db.prepare(
      "INSERT INTO operational_errors (occurred_at, context, message, detail) VALUES (?, ?, ?, ?)",
    ).run(entry.at, entry.context, entry.message, entry.detail ?? null);
    db.prepare("DELETE FROM operational_errors WHERE id NOT IN (SELECT id FROM operational_errors ORDER BY id DESC LIMIT ?)").run(
      MAX_ROWS,
    );
  } catch (storageError) {
    memoryFallback.push(entry);
    if (memoryFallback.length > 100) memoryFallback.shift();
    console.error(
      "Could not save an operational error:",
      storageError instanceof Error ? storageError.message : storageError,
    );
  }
}

export function getRecentErrors(limit = 20): OperationalError[] {
  try {
    const db = ensureTable();
    if (!db) return memoryFallback.slice(-limit).reverse();
    const rows = db
      .prepare(
        "SELECT id, occurred_at, context, message, detail FROM operational_errors ORDER BY id DESC LIMIT ?",
      )
      .all(Math.max(1, Math.min(limit, 200))) as unknown as ErrorRow[];
    return rows.map((row) => ({
      id: Number(row.id),
      at: row.occurred_at,
      context: row.context,
      message: row.message,
      detail: row.detail,
    }));
  } catch {
    return memoryFallback.slice(-limit).reverse();
  }
}

export function getErrorCount(): number {
  try {
    const db = ensureTable();
    if (!db) return memoryFallback.length;
    const row = db.prepare("SELECT COUNT(*) AS count FROM operational_errors").get();
    return Number(row?.count ?? 0);
  } catch {
    return memoryFallback.length;
  }
}
