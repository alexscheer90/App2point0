import { Router, Request, Response } from "express";
import { googleSheetsService } from "../services/googleSheetsService";
import { recordFeedResult } from "../services/feedHealth";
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

let state: StandingsCacheState | null = null;
let standingsRefresh: Promise<void> | null = null;

function uniqueSorted(values: string[]): string[] {
  return Array.from(new Set(values)).sort();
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

interface SportFetch {
  sportId: string;
  entries: StandingsEntry[] | null;
  error?: string;
}

async function fetchSport(sportId: string): Promise<SportFetch> {
  const lookupPath = MAC_STANDINGS_PATH[sportId] ?? sportId;
  try {
    const entries = await googleSheetsService.fetchStandings(lookupPath);
    return { sportId, entries };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Standings fetch failed for ${sportId}:`, message);
    return { sportId, entries: null, error: message };
  }
}

async function loadAllStandings(): Promise<void> {
  const startedAt = Date.now();
  const results = await Promise.all(STANDINGS_SPORTS.map((sportId) => fetchSport(sportId)));
  const current = ensureState();
  const data = { ...current.data };
  const sportUpdatedAt = { ...current.sportUpdatedAt };
  const staleSports: string[] = [];
  const unavailableSports: string[] = [];
  const finishedAt = new Date().toISOString();
  let fetched = 0;

  for (const result of results) {
    if (result.entries && result.entries.length > 0) {
      data[result.sportId] = result.entries;
      sportUpdatedAt[result.sportId] = finishedAt;
      fetched += 1;
    } else if (data[result.sportId]?.length) {
      // Keep the last verified table; mark it stale until a refresh works.
      staleSports.push(result.sportId);
    } else {
      unavailableSports.push(result.sportId);
    }
  }

  state = {
    // A failed round keeps the time of the last verified data.
    at: fetched > 0 ? Date.now() : current.at,
    lastAttemptAt: Date.now(),
    data,
    sportUpdatedAt,
    staleSports: uniqueSorted(staleSports),
    unavailableSports: uniqueSorted(unavailableSports),
  };

  const allOk = fetched === results.length;
  recordFeedResult("standings", "MAC standings", allOk, {
    startedAt,
    error: allOk
      ? undefined
      : `${results.length - fetched} of ${results.length} standings tables did not load.`,
  });
}

/** The current cached tables, so other routes reuse the same MAC data. */
export function getStandingsCache(): StandingsCacheState | null {
  return state;
}

/** Fill the cache on server start, so the first visitor does not wait. */
export async function warmStandingsCache(): Promise<void> {
  if (standingsRefresh) return standingsRefresh;
  standingsRefresh = loadAllStandings()
    .catch((error) => console.error("Could not warm the standings cache:", error))
    .finally(() => {
      standingsRefresh = null;
    });
  return standingsRefresh;
}

function hasVerifiedData(snapshot: StandingsCacheState | null): boolean {
  return Boolean(snapshot && Object.keys(snapshot.data).length > 0);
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
    if (!hasVerifiedData(state)) {
      await warmStandingsCache();
    } else if (Date.now() - (state?.lastAttemptAt ?? 0) > ALL_STANDINGS_TTL_MS) {
      // Serve the verified copy we have and refresh it in the background.
      void warmStandingsCache();
    }

    const snapshot = state;
    if (!hasVerifiedData(snapshot)) {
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
 * Standings for one sport from the MAC website. When the fetch fails, the last
 * verified table is returned with stale: true; if there is no verified table
 * the route answers 503 instead of an empty success.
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
    const result = await fetchSport(sportId);
    const entries = result.entries;
    const ok = Boolean(entries && entries.length > 0);
    recordFeedResult("standings", "MAC standings", ok, {
      startedAt,
      error: ok ? undefined : result.error || `No standings table came back for ${sportId}.`,
    });

    const current = ensureState();
    if (ok && entries) {
      const finishedAt = new Date().toISOString();
      state = {
        at: Date.now(),
        lastAttemptAt: Date.now(),
        data: { ...current.data, [sportId]: entries },
        sportUpdatedAt: { ...current.sportUpdatedAt, [sportId]: finishedAt },
        staleSports: current.staleSports.filter((id) => id !== sportId),
        unavailableSports: current.unavailableSports.filter((id) => id !== sportId),
      };
      return res.json({
        success: true,
        data: entries,
        count: entries.length,
        updatedAt: finishedAt,
        stale: false,
        message: `Successfully fetched ${entries.length} standings entries for ${sportId}`,
      });
    }

    const cached = current.data[sportId];
    if (cached && cached.length > 0) {
      state = {
        ...current,
        lastAttemptAt: Date.now(),
        staleSports: uniqueSorted([...current.staleSports, sportId]),
        unavailableSports: current.unavailableSports.filter((id) => id !== sportId),
      };
      return res.json({
        success: true,
        data: cached,
        count: cached.length,
        updatedAt:
          current.sportUpdatedAt[sportId] ??
          (current.at > 0 ? new Date(current.at).toISOString() : null),
        stale: true,
        message: `Showing the last verified ${sportId} standings. The MAC page did not answer.`,
      });
    }

    state = {
      ...current,
      lastAttemptAt: Date.now(),
      staleSports: current.staleSports.filter((id) => id !== sportId),
      unavailableSports: uniqueSorted([...current.unavailableSports, sportId]),
    };
    return res.status(503).json({
      success: false,
      error: `Standings for ${sportId} are not available right now.`,
      data: [],
      count: 0,
      stale: false,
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
}

export default router;
