/**
 * Small persistent data cache for the last verified API responses.
 *
 * The app uses this so a cold start or a temporary network outage can show
 * the last good calendar, scores, news and standings while fresh data loads.
 * Cache entries are public sports data only. No device IDs or preferences
 * are stored here. Entries expire after 24 hours and very large payloads are
 * skipped so the storage quota stays free.
 */

export const DATA_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRY_CHARS = 450_000;
// v3 drops cached full article bodies from before the preview-only reader.
const PREFIX = "mac-cache:v3:";

export interface CachedData<T> {
  data: T;
  /** Device time when the verified response was saved. */
  timestamp: number;
  /** Server verification time carried in the payload, when one exists. */
  verifiedAt?: number;
  /** Age after which the saved copy should be refreshed in the background. */
  staleAfterMs?: number;
}

function safeStorage(kind: "local" | "session"): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return kind === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * True only for data that is safe to keep as the last good copy.
 * Unavailable or stale fallback payloads from the server, empty objects and
 * missing values must never replace a known good cached response.
 */
export function isPersistableCachedData(data: unknown): boolean {
  if (data === null || data === undefined) return false;
  if (typeof data !== "object") return true;
  if (Array.isArray(data)) return true;
  const record = data as Record<string, unknown>;
  if (record.unavailable === true || record.stale === true) return false;
  if (record.success === false) return false;
  if (typeof record.error === "string" && record.error.trim().length > 0) return false;
  return Object.keys(record).length > 0;
}

/** Read the server's verification time from common response shapes. */
export function verifiedAtFromData(data: unknown): number | undefined {
  if (!data || typeof data !== "object" || Array.isArray(data)) return undefined;
  const record = data as Record<string, unknown>;
  for (const key of ["lastSuccessAt", "updatedAt"]) {
    const value = record[key];
    if (typeof value === "string") {
      const parsed = Date.parse(value);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return undefined;
}

function parseEntry<T>(raw: string | null): CachedData<T> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CachedData<T>> | null;
    if (!parsed || typeof parsed !== "object" || !("data" in parsed)) return null;
    const timestamp = Number(parsed.timestamp);
    if (!Number.isFinite(timestamp)) return null;
    if (Date.now() - timestamp > DATA_CACHE_MAX_AGE_MS) return null;
    // Ignore old entries that were saved from a stale or failed response.
    if (!isPersistableCachedData(parsed.data)) return null;
    const verifiedAt = Number(parsed.verifiedAt);
    const staleAfterMs = Number(parsed.staleAfterMs);
    return {
      data: parsed.data as T,
      timestamp,
      ...(Number.isFinite(verifiedAt) && verifiedAt > 0 ? { verifiedAt } : {}),
      ...(Number.isFinite(staleAfterMs) && staleAfterMs > 0 ? { staleAfterMs } : {}),
    };
  } catch {
    return null;
  }
}

/** Read the newest saved copy, if one exists and is not expired. */
export function readCachedData<T>(key: string): CachedData<T> | null {
  const fullKey = `${PREFIX}${key}`;
  const local = parseEntry<T>(safeStorage("local")?.getItem(fullKey) ?? null);
  const session = parseEntry<T>(safeStorage("session")?.getItem(fullKey) ?? null);
  if (local && session) return session.timestamp > local.timestamp ? session : local;
  return local ?? session;
}

/** Save a successful response. Failures (private mode, quota) are ignored. */
export function writeCachedData<T>(
  key: string,
  data: T,
  options: { staleAfterMs?: number } = {},
): void {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    // Do not overwrite good cached data with anything from an offline flow.
    return;
  }
  if (!isPersistableCachedData(data)) return;
  const verifiedAt = verifiedAtFromData(data);
  const entry: CachedData<T> = {
    data,
    timestamp: Date.now(),
    ...(verifiedAt ? { verifiedAt } : {}),
    ...(options.staleAfterMs ? { staleAfterMs: options.staleAfterMs } : {}),
  };
  try {
    const serialized = JSON.stringify(entry);
    if (serialized.length > MAX_ENTRY_CHARS) return;
    const fullKey = `${PREFIX}${key}`;
    // Keep every allowed reply in localStorage so a cold start or a new tab can
    // show the last conference calendar. If local storage is full or blocked,
    // fall back to sessionStorage instead of losing the cached copy.
    const primary = safeStorage("local");
    const fallback = safeStorage("session");
    try {
      if (primary) primary.setItem(fullKey, serialized);
      else if (fallback) fallback.setItem(fullKey, serialized);
    } catch {
      // Local storage can be full or blocked. Try the session store.
      try {
        fallback?.setItem(fullKey, serialized);
      } catch {
        // The cache is optional.
      }
    }
  } catch {
    // Ignore cache write errors.
  }
}

export function clearCachedData(key: string): void {
  const fullKey = `${PREFIX}${key}`;
  try {
    safeStorage("local")?.removeItem(fullKey);
    safeStorage("session")?.removeItem(fullKey);
  } catch {
    // Ignore.
  }
}
