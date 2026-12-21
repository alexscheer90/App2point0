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

const MAC_STANDINGS_PATH: Record<string, string> = {
  golf: "mgolf",
  swimming: "mswim",
};

// The standings table changes slowly. One copy serves every page for 5 minutes.
let allStandingsCache: { at: number; data: Record<string, StandingsEntry[]> } | null = null;
let standingsRefresh: Promise<void> | null = null;
const ALL_STANDINGS_TTL_MS = 5 * 60 * 1000;

async function loadAllStandings(): Promise<void> {
  const startedAt = Date.now();
  const pairs = await Promise.all(
    STANDINGS_SPORTS.map(async (sportId) => {
      const path = MAC_STANDINGS_PATH[sportId] ?? sportId;
      const entries = await googleSheetsService.fetchStandings(path);
      return [sportId, entries] as const;
    }),
  );

  // Keep the last good table for a sport whose fetch just failed, instead of
  // replacing it with an empty list. The health record still reports the miss.
  const data: Record<string, StandingsEntry[]> = { ...(allStandingsCache?.data ?? {}) };
  let fetched = 0;
  for (const [sportId, entries] of pairs) {
    if (entries.length > 0) {
      data[sportId] = entries;
      fetched += 1;
    }
  }
  if (fetched > 0) {
    allStandingsCache = { at: Date.now(), data };
  }

  const allOk = fetched === pairs.length;
  recordFeedResult("standings", "MAC standings", allOk, {
    startedAt,
    error: allOk ? undefined : `${pairs.length - fetched} of ${pairs.length} standings tables were empty.`,
  });
}

/** The current cached tables, so other routes reuse the same MAC data. */
export function getStandingsCache(): { at: number; data: Record<string, StandingsEntry[]> } | null {
  return allStandingsCache;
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

/**
 * Every standings table in one response, so the standings page makes one
 * request instead of one per sport.
 * GET /api/sheets/standings
 */
router.get("/standings", async (_req: Request, res: Response) => {
  try {
    if (!allStandingsCache) {
      await warmStandingsCache();
    } else if (Date.now() - allStandingsCache.at > ALL_STANDINGS_TTL_MS) {
      // Serve the copy we have and refresh it in the background.
      void warmStandingsCache();
    }

    return res.json({
      success: true,
      data: allStandingsCache?.data ?? {},
      updatedAt: allStandingsCache ? new Date(allStandingsCache.at).toISOString() : null,
    });
  } catch (error) {
    console.error("Error fetching all standings:", error);
    return res.status(500).json({ message: "Failed to fetch standings" });
  }
});

/**
 * Get standings for a specific sport from the MAC website.
 * GET /api/sheets/standings/:sportId
 */
router.get("/standings/:sportId", async (req: Request, res: Response) => {
  const { sportId } = req.params;
  const startedAt = Date.now();
  try {
    const macSportId = MAC_STANDINGS_PATH[sportId] || sportId;
    const standings = await googleSheetsService.fetchStandings(macSportId);
    recordFeedResult("standings", "MAC standings", standings.length > 0, {
      startedAt,
      error: standings.length > 0 ? undefined : `No standings table came back for ${sportId}.`,
    });

    return res.json({
      success: true,
      data: standings,
      count: standings.length,
      updatedAt: new Date().toISOString(),
      message: `Successfully fetched ${standings.length} standings entries for ${sportId}`,
    });
  } catch (error) {
    console.error("Error fetching standings from MAC website:", error);
    recordFeedResult("standings", "MAC standings", false, {
      startedAt,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return res.status(500).json({
      error: "Failed to fetch standings from MAC website",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

export default router;
