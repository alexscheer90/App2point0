/**
 * In-memory health for each outside data feed.
 *
 * Every feed call records one result. A single failure marks the feed as
 * "degraded"; two failures in a row mark it as "down" until a later call works.
 * The status route and the Data Status card in Settings read this list, so a
 * broken feed is visible without reading server logs.
 */

export type FeedStatus = "unknown" | "ok" | "degraded" | "down";

export interface FeedHealth {
  id: string;
  label: string;
  status: FeedStatus;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  consecutiveFailures: number;
  lastError: string | null;
  lastDurationMs: number | null;
}

interface FeedRecord {
  id: string;
  label: string;
  lastAttemptAt: number | null;
  lastSuccessAt: number | null;
  lastFailureAt: number | null;
  consecutiveFailures: number;
  lastError: string | null;
  lastDurationMs: number | null;
}

const records = new Map<string, FeedRecord>();

function iso(value: number | null): string | null {
  return value ? new Date(value).toISOString() : null;
}

/** Record the result of one feed request. */
export function recordFeedResult(
  id: string,
  label: string,
  ok: boolean,
  options: { startedAt?: number; error?: string } = {},
): void {
  const now = Date.now();
  const existing = records.get(id) ?? {
    id,
    label,
    lastAttemptAt: null,
    lastSuccessAt: null,
    lastFailureAt: null,
    consecutiveFailures: 0,
    lastError: null,
    lastDurationMs: null,
  };

  existing.label = label;
  existing.lastAttemptAt = now;
  if (options.startedAt) existing.lastDurationMs = Math.max(0, now - options.startedAt);

  if (ok) {
    existing.lastSuccessAt = now;
    existing.consecutiveFailures = 0;
    existing.lastError = null;
  } else {
    existing.lastFailureAt = now;
    existing.consecutiveFailures += 1;
    existing.lastError = (options.error || "No data came back").slice(0, 180);
  }

  records.set(id, existing);
}

/** Current state of every feed that has been called since server start. */
export function getFeedHealth(): FeedHealth[] {
  return Array.from(records.values()).map((record) => {
    let status: FeedStatus = "unknown";
    if (record.lastAttemptAt) {
      if (record.consecutiveFailures === 0) status = "ok";
      else if (record.consecutiveFailures === 1) status = "degraded";
      else status = "down";
    }
    return {
      id: record.id,
      label: record.label,
      status,
      lastAttemptAt: iso(record.lastAttemptAt),
      lastSuccessAt: iso(record.lastSuccessAt),
      lastFailureAt: iso(record.lastFailureAt),
      consecutiveFailures: record.consecutiveFailures,
      lastError: record.lastError,
      lastDurationMs: record.lastDurationMs,
    };
  });
}

/**
 * Health for the feeds the app depends on. Feeds that have not been called yet
 * appear as "unknown" so a reader can see the full list rather than a gap.
 */
export function getKnownFeedHealth(): FeedHealth[] {
  const known: Array<[string, string]> = [
    ["mac-calendar", "MAC calendar"],
    ["standings", "MAC standings"],
    ["scores", "Scores (ESPN and NCAA)"],
    ["news", "School news feeds"],
    ["highlights", "MAC highlights"],
    ["school-schedule", "School schedules"],
  ];
  const current = new Map(getFeedHealth().map((feed) => [feed.id, feed]));
  return known.map(
    ([id, label]) =>
      current.get(id) ?? {
        id,
        label,
        status: "unknown",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastFailureAt: null,
        consecutiveFailures: 0,
        lastError: null,
        lastDurationMs: null,
      },
  );
}
