import { Router, Request, Response } from "express";
import { googleSheetsService } from "../services/googleSheetsService";
import { recordFeedResult } from "../services/feedHealth";
import { getFeedSnapshot, saveFeedSnapshot } from "../services/feedSnapshotStore";
import { StandingsEntry } from "@shared/schema";

const router = Router();

// Sports whose MAC page has a standings table. Golf, cross country, track and
// rowing are championship-only, so the MAC site has no table for them.
const STANDINGS_SPORTS = [
  "baseball", "mbball", "wbball", "fhockey", "football", "gym", "wlax",
  "wsoc", "softball", "wswim", "mten", "wten", "wvball", "wrestling",
];

const STANDINGS_SPORT_SET = new Set(STANDINGS_SPORTS);

const MAC_STANDINGS_PATH: Record<string, string> = {
  golf: "mgolf",
  swimming: "mswim",
};

// The standings table changes slowly. One copy serves every page for 5 minutes.
const ALL_STANDINGS_TTL_MS = 5 * 60 * 1000;
// A failed provider is not asked again until this backoff ends. Repeated
// failures double the wait, up to five minutes.
const FAILURE_BASE_MS = 15 * 1000;
const FAILURE_MAX_MS = 5 * 60 * 1000;

interface StandingsCacheState {
  /** Last time at least one sport was verified from the MAC site (ms). */
  at: number;
  /** Last time a refresh round started or finished (ms), for throttling. */
  lastAttemptAt: number;
  /** Verified tables by sport. Only sports with rows are kept. */
  data: Record<string, StandingsEntry[]>;
  /** Last verified time for each sport (ISO string). */
  sportUpdatedAt: Record<string, string>;
  /** Sports whose latest refresh failed and that still show saved rows. */
  staleSports: string[];
  /** Sports whose latest refresh failed and that have no saved rows. */
  unavailableSports: string[];
}

interface SportFetch {
  sportId: string;
  entries: StandingsEntry[] | null;
  error?: string;
  /** Time the provider call finished successfully (ms). */
  fetchedAt?: number;
  /** True when this answer came from a failure memo, with no provider call. */
  fromBackoff?: boolean;
  retryAfterMs?: number;
  reported?: boolean;
}

interface SportFailure {
  attempts: number;
  retryAfter: number;
  message: string;
}

interface PersistedStandings {
  at: number;
  data: Record<string, StandingsEntry[]>;
  sportUpdatedAt: Record<string, string>;
}

let state: StandingsCacheState | null = null;
let standingsRefresh: Promise<void> | null = null;
let hydratePromise: Promise<void> | null = null;
let skipSnapshotHydration = false;
let nextAllRefreshAt = 0;
let failedRounds = 0;
const sportFailures = new Map<string, SportFailure>();
const sportInFlight = new Map<string, Promise<SportFetch>>();

function uniqueSorted(values: string[]): string[] {
  return Array.from(new Set(values)).sort();
}

/** Load the last saved tables after a restart, marked stale until verified. */
async function hydrateStandingsState(): Promise<void> {
  if (skipSnapshotHydration || hasVerifiedData(state)) return;
  if (hydratePromise) return hydratePromise;
  hydratePromise = (async () => {
    try {
      const saved = await getFeedSnapshot<PersistedStandings>("standings");
      if (!saved || state || !saved.data || typeof saved.data !== "object") return;
      const data = saved.data.data ?? {};
      const sports = Object.keys(data).filter(
        (sportId) => Array.isArray(data[sportId]) && data[sportId].length > 0,
      );
      if (sports.length === 0) return;
      const savedAt = Number.isFinite(saved.data.at) && saved.data.at > 0 ? saved.data.at : saved.fetchedAt;
      const sportUpdatedAt: Record<string, string> = {};
      for (const sportId of sports) {
        sportUpdatedAt[sportId] =
          saved.data.sportUpdatedAt?.[sportId] ?? new Date(saved.fetchedAt).toISOString();
      }
      state = {
        at: savedAt,
        lastAttemptAt: 0,
        data,
        sportUpdatedAt,
        // Saved tables are the last verified copy, not fresh data.
        staleSports: uniqueSorted(sports),
        unavailableSports: [],
      };
    } catch (error) {
      console.error(
        "Could not load standings snapshot:",
        error instanceof Error ? error.message : error,
      );
    }
  })().finally(() => {
    hydratePromise = null;
  });
  return hydratePromise;
}

function persistStandingsState(current: StandingsCacheState): void {
  if (!hasVerifiedData(current)) return;
  void saveFeedSnapshot<PersistedStandings>(
    "standings",
    { at: current.at, data: current.data, sportUpdatedAt: current.sportUpdatedAt },
    current.at || Date.now(),
  );
}

function ensureState(): StandingsCacheState {
  if (!state) {
    state = {
      at: 0,
      lastAttemptAt: 0,
      data: {},
      sportUpdatedAt: {},
      staleSports: [],
      unavailableSports: [],
    };
  }
  return state;
}

function backoffFor(attempts: number): number {
  return Math.min(FAILURE_BASE_MS * Math.pow(2, Math.max(0, attempts - 1)), FAILURE_MAX_MS);
}

async function fetchSportFromProvider(sportId: string): Promise<SportFetch> {
  const lookupPath = MAC_STANDINGS_PATH[sportId] ?? sportId;
  try {
    const entries = await googleSheetsService.fetchStandings(lookupPath);
    const fetchedAt = Date.now();
    sportFailures.delete(sportId);
    return { sportId, entries, fetchedAt };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Standings fetch failed for ${sportId}:`, message);
    const attempts = (sportFailures.get(sportId)?.attempts ?? 0) + 1;
    const delay = backoffFor(attempts);
    sportFailures.set(sportId, {
      attempts,
      retryAfter: Date.now() + delay,
      message,
    });
    return { sportId, entries: null, error: message, retryAfterMs: delay };
  }
}

/**
 * One provider request per sport at a time. A failed sport is answered from
 * its short failure memo until the backoff ends, unless the caller forces a
 * fresh attempt.
 */
function fetchSportShared(sportId: string, force = false): Promise<SportFetch> {
  const running = sportInFlight.get(sportId);
  if (running) return running;

  const failure = sportFailures.get(sportId);
  if (!force && failure && Date.now() < failure.retryAfter) {
    return Promise.resolve({
      sportId,
      entries: null,
      error: failure.message,
      fromBackoff: true,
      retryAfterMs: Math.max(0, failure.retryAfter - Date.now()),
    });
  }

  let task: Promise<SportFetch>;
  task = fetchSportFromProvider(sportId).finally(() => {
    if (sportInFlight.get(sportId) === task) sportInFlight.delete(sportId);
  });
  sportInFlight.set(sportId, task);
  return task;
}

function reportSportFetch(result: SportFetch): void {
  if (result.reported) return;
  result.reported = true;
  if (result.fromBackoff) return;
  const ok = Boolean(result.entries && result.entries.length > 0);
  recordFeedResult("standings", "MAC standings", ok, {
    error: ok ? undefined : result.error || `No standings table came back for ${result.sportId}.`,
  });
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

async function loadAllStandings(force = true): Promise<void> {
  const startedAt = Date.now();
  // Bounded provider concurrency keeps the single Render CPU and the MAC site
  // from being hit by all 14 tables at the same instant.
  const results = await mapLimit(STANDINGS_SPORTS, 4, (sportId) =>
    fetchSportShared(sportId, force),
  );
  const current = ensureState();
  const data = { ...current.data };
  const sportUpdatedAt = { ...current.sportUpdatedAt };
  const staleSports: string[] = [];
  const unavailableSports: string[] = [];
  let fetched = 0;
  let attempted = 0;
  let latestSuccess = 0;

  for (const result of results) {
    if (!result.fromBackoff) attempted += 1;
    if (result.entries && result.entries.length > 0) {
      data[result.sportId] = result.entries;
      const finishedAt = result.fetchedAt ?? Date.now();
      sportUpdatedAt[result.sportId] = new Date(finishedAt).toISOString();
      latestSuccess = Math.max(latestSuccess, finishedAt);
      fetched += 1;
    } else if (data[result.sportId]?.length) {
      // Keep the last verified table; mark it stale until a refresh works.
      staleSports.push(result.sportId);
    } else {
      unavailableSports.push(result.sportId);
    }
  }

  const now = Date.now();
  state = {
    // A failed round keeps the time of the last verified data.
    at: fetched > 0 ? latestSuccess : current.at,
    lastAttemptAt: now,
    data,
    sportUpdatedAt,
    staleSports: uniqueSorted(staleSports),
    unavailableSports: uniqueSorted(unavailableSports),
  };

  if (fetched === results.length) {
    failedRounds = 0;
    nextAllRefreshAt = 0;
  } else if (fetched > 0) {
    failedRounds = 0;
    nextAllRefreshAt = 0;
  } else if (attempted > 0) {
    failedRounds += 1;
    nextAllRefreshAt = now + backoffFor(failedRounds);
  } else {
    const waits = results
      .map((result) => result.retryAfterMs ?? 0)
      .filter((value) => value > 0);
    nextAllRefreshAt = now + (waits.length > 0 ? Math.min(...waits) : FAILURE_BASE_MS);
  }

  if (fetched > 0) persistStandingsState(state);

  const allOk = fetched === results.length;
  if (attempted > 0) {
    recordFeedResult("standings", "MAC standings", allOk, {
      startedAt,
      error: allOk
        ? undefined
        : `${results.length - fetched} of ${results.length} standings tables did not load.`,
    });
  }
  // Callers waiting on a shared sport request must not log the same attempt again.
  for (const result of results) result.reported = true;
}

/** The current cached tables, so other routes reuse the same MAC data. */
export function getStandingsCache(): StandingsCacheState | null {
  return state;
}

/**
 * Fill the cache. Direct callers force one refresh round; the HTTP route checks
 * its own backoff before calling this, so a broken provider is not hammered.
 */
export async function warmStandingsCache(options: { force?: boolean } = {}): Promise<void> {
  if (standingsRefresh) return standingsRefresh;
  standingsRefresh = (async () => {
    await hydrateStandingsState();
    await loadAllStandings(options.force !== false);
  })()
    .catch((error) => console.error("Could not warm the standings cache:", error))
    .finally(() => {
      standingsRefresh = null;
    });
  return standingsRefresh;
}

function hasVerifiedData(snapshot: StandingsCacheState | null): boolean {
  return Boolean(snapshot && Object.keys(snapshot.data).length > 0);
}

function retryAfterSeconds(until: number): number | undefined {
  const ms = until - Date.now();
  return ms > 0 ? Math.max(1, Math.ceil(ms / 1000)) : undefined;
}

/**
 * Every standings table in one response, so the standings page makes one
 * request instead of one per sport. A feed outage never turns into an empty
 * success: saved tables come back marked stale, and with no saved data at all
 * the route answers 503.
 * GET /api/sheets/standings
 */
router.get("/standings", async (_req: Request, res: Response) => {
  try {
    await hydrateStandingsState();
    if (!hasVerifiedData(state)) {
      if (state && Date.now() < nextAllRefreshAt) {
        const retryAfter = retryAfterSeconds(nextAllRefreshAt);
        if (retryAfter) res.setHeader("Retry-After", String(retryAfter));
        return res.status(503).json({
          success: false,
          error: "MAC standings are not available right now.",
          data: {},
          updatedAt: null,
          sportUpdatedAt: {},
          stale: false,
          staleSports: [],
          unavailableSports: state
            ? state.unavailableSports
            : [...STANDINGS_SPORTS].sort(),
          ...(retryAfter ? { retryAfterSeconds: retryAfter } : {}),
        });
      }
      // No verified tables yet. Give the provider at most 4.5 seconds on this
      // foreground request; the refresh continues in the background so a
      // later request can serve the result.
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([
        warmStandingsCache({ force: true }),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, 4500);
        }),
      ]).finally(() => {
        if (timer) clearTimeout(timer);
      });
    } else if (
      Date.now() - (state?.lastAttemptAt ?? 0) > ALL_STANDINGS_TTL_MS &&
      Date.now() >= nextAllRefreshAt
    ) {
      // Serve the verified copy we have and refresh it in the background.
      void warmStandingsCache({ force: true });
    }

    const snapshot = state;
    if (!hasVerifiedData(snapshot)) {
      const retryAfter = retryAfterSeconds(nextAllRefreshAt);
      if (retryAfter) res.setHeader("Retry-After", String(retryAfter));
      return res.status(503).json({
        success: false,
        error: "MAC standings are not available right now.",
        data: {},
        updatedAt: null,
        sportUpdatedAt: {},
        stale: false,
        staleSports: [],
        unavailableSports: snapshot
          ? snapshot.unavailableSports
          : [...STANDINGS_SPORTS].sort(),
        ...(retryAfter ? { retryAfterSeconds: retryAfter } : {}),
      });
    }

    const verified = snapshot as StandingsCacheState;
    return res.json({
      success: true,
      data: verified.data,
      updatedAt: verified.at > 0 ? new Date(verified.at).toISOString() : null,
      sportUpdatedAt: verified.sportUpdatedAt,
      stale: verified.staleSports.length > 0,
      staleSports: verified.staleSports,
      unavailableSports: verified.unavailableSports,
      refreshing: Boolean(standingsRefresh),
    });
  } catch (error) {
    console.error("Error fetching all standings:", error);
    return res.status(503).json({
      success: false,
      error: "MAC standings are not available right now.",
      data: {},
    });
  }
});

/**
 * Standings for one sport from the MAC website. Simultaneous readers share one
 * provider call. When the fetch fails, the last verified table is returned with
 * stale: true; if there is no verified table the route answers 503 instead of an
 * empty success.
 * GET /api/sheets/standings/:sportId
 */
router.get("/standings/:sportId", async (req: Request, res: Response) => {
  const { sportId } = req.params;
  if (!STANDINGS_SPORT_SET.has(sportId)) {
    return res.status(404).json({
      success: false,
      error: `Unknown standings sport: ${sportId}.`,
      data: [],
      count: 0,
    });
  }

  const startedAt = Date.now();
  try {
    await hydrateStandingsState();
    let timer: NodeJS.Timeout | undefined;
    let timedOut = false;
    const result = await Promise.race([
      fetchSportShared(sportId, false),
      new Promise<SportFetch>((resolve) => {
        timer = setTimeout(() => {
          timedOut = true;
          resolve({
            sportId,
            entries: null,
            error: "The MAC standings page is still loading.",
            retryAfterMs: 15000,
          });
        }, 4500);
      }),
    ]).finally(() => {
      if (timer) clearTimeout(timer);
    });
    if (timedOut) {
      recordFeedResult("standings", "MAC standings", false, {
        startedAt,
        error: "The MAC standings page is still loading.",
      });
    } else {
      reportSportFetch(result);
    }
    const entries = result.entries;
    const ok = Boolean(entries && entries.length > 0);
    const current = ensureState();

    if (ok && entries) {
      const finishedAtMs = result.fetchedAt ?? startedAt;
      const finishedAt = new Date(finishedAtMs).toISOString();
      state = {
        at: finishedAtMs,
        lastAttemptAt: Date.now(),
        data: { ...current.data, [sportId]: entries },
        sportUpdatedAt: { ...current.sportUpdatedAt, [sportId]: finishedAt },
        staleSports: current.staleSports.filter((id) => id !== sportId),
        unavailableSports: current.unavailableSports.filter((id) => id !== sportId),
      };
      persistStandingsState(state);
      return res.json({
        success: true,
        data: entries,
        count: entries.length,
        updatedAt: finishedAt,
        lastSuccessAt: finishedAt,
        stale: false,
        message: `Successfully fetched ${entries.length} standings entries for ${sportId}`,
      });
    }

    const cached = current.data[sportId];
    const retryAfter = result.retryAfterMs
      ? Math.max(1, Math.ceil(result.retryAfterMs / 1000))
      : undefined;
    if (!result.fromBackoff) {
      // A real failed attempt moves the sport to stale/unavailable. A backoff
      // answer leaves the existing state and timestamps unchanged.
      state = {
        ...current,
        lastAttemptAt: Date.now(),
        staleSports: cached?.length
          ? uniqueSorted([...current.staleSports, sportId])
          : current.staleSports.filter((id) => id !== sportId),
        unavailableSports: cached?.length
          ? current.unavailableSports.filter((id) => id !== sportId)
          : uniqueSorted([...current.unavailableSports, sportId]),
      };
    }
    if (cached && cached.length > 0) {
      if (retryAfter) res.setHeader("Retry-After", String(retryAfter));
      return res.json({
        success: true,
        data: cached,
        count: cached.length,
        updatedAt:
          current.sportUpdatedAt[sportId] ??
          (current.at > 0 ? new Date(current.at).toISOString() : null),
        lastSuccessAt: current.sportUpdatedAt[sportId] ?? null,
        stale: true,
        ...(retryAfter ? { retryAfterSeconds: retryAfter } : {}),
        message: `Showing the last verified ${sportId} standings. The MAC page did not answer.`,
      });
    }

    if (retryAfter) res.setHeader("Retry-After", String(retryAfter));
    return res.status(503).json({
      success: false,
      error: `Standings for ${sportId} are not available right now.`,
      data: [],
      count: 0,
      stale: false,
      ...(retryAfter ? { retryAfterSeconds: retryAfter } : {}),
    });
  } catch (error) {
    console.error("Error fetching standings from MAC website:", error);
    recordFeedResult("standings", "MAC standings", false, {
      startedAt,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    const cached = state?.data[sportId];
    if (cached && cached.length > 0) {
      return res.json({
        success: true,
        data: cached,
        count: cached.length,
        updatedAt: state?.sportUpdatedAt[sportId] ?? null,
        lastSuccessAt: state?.sportUpdatedAt[sportId] ?? null,
        stale: true,
        message: `Showing the last verified ${sportId} standings. The MAC page did not answer.`,
      });
    }
    return res.status(503).json({
      success: false,
      error: "MAC standings are not available right now.",
      data: [],
      count: 0,
    });
  }
});

/** Clear the in-memory cache. Used by tests. */
export function resetStandingsCacheForTests(): void {
  state = null;
  standingsRefresh = null;
  hydratePromise = null;
  // Tests start cold and must not pick up a snapshot saved by an earlier test.
  skipSnapshotHydration = true;
  nextAllRefreshAt = 0;
  failedRounds = 0;
  sportFailures.clear();
  sportInFlight.clear();
}

export default router;
