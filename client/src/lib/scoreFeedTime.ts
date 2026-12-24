/**
 * Score refresh time helpers.
 *
 * The score feed label must show when the server last read the provider
 * successfully. It must never use the device clock or the time of a failed
 * request, because that would make stale or missing scores look new.
 */

export interface ScoreFeedTimes {
  updatedAt?: string | null;
  lastSuccessAt?: string | null;
}

function parseTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

/** Server-side successful read time for one feed answer, or null. */
export function scoreFeedSuccessTime(payload: ScoreFeedTimes | null | undefined): number | null {
  if (!payload) return null;
  return parseTime(payload.lastSuccessAt) ?? parseTime(payload.updatedAt);
}

/**
 * Latest successful provider read across several score feed answers.
 * A missing success time stays null; the caller must not fill it with "now".
 */
export function latestScoreSuccessAt(
  payloads: ReadonlyArray<ScoreFeedTimes | null | undefined>,
): string | null {
  let latest = 0;
  for (const payload of payloads) {
    const time = scoreFeedSuccessTime(payload);
    if (time !== null) latest = Math.max(latest, time);
  }
  return latest > 0 ? new Date(latest).toISOString() : null;
}
