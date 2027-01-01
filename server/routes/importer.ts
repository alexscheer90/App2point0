import { Router, Request, Response, NextFunction } from "express";
import crypto from "node:crypto";
import { dataImporter } from "../services/dataImporter";
import { gameScheduleService } from "../services/gameScheduleService";
import { recordFeedResult } from "../services/feedHealth";
import { getFeedSnapshot, saveFeedSnapshot } from "../services/feedSnapshotStore";
import { isAllowedImportUrl } from "../lib/urlAllowlist";
import { z } from "zod";

const router = Router();

/**
 * Import routes can make the server fetch outside pages and return parsed data.
 * Only an admin with the import key may call them. In production, with no key
 * set, the routes stay closed. Local development stays open for convenience.
 */
function requireImportAdmin(req: Request, res: Response, next: NextFunction): void {
  const expected = process.env.IMPORT_API_KEY?.trim() ?? "";
  if (!expected) {
    if (process.env.NODE_ENV === "production") {
      res.status(404).json({ error: "Not found" });
      return;
    }
    next();
    return;
  }

  const bearer = req.header("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
  const supplied = req.header("x-import-key")?.trim() || bearer;
  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  const valid =
    suppliedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(expectedBuffer, suppliedBuffer);
  if (!valid) {
    res.status(403).json({ error: "Import access is required." });
    return;
  }
  next();
}

// Schema for data import request validation
const importRequestSchema = z.object({
  url: z.string().url("A valid URL is required"),
  type: z.enum(["rss", "standings", "roster", "schedule", "stats"]),
  schoolId: z.string().max(80).optional(),
  sportId: z.string().max(80).optional(),
  selector: z.string().max(200).optional(),
  mappings: z.record(z.string(), z.string()).optional(),
});

/**
 * Import data from external sources.
 * POST /api/import (admin only)
 */
router.post("/", requireImportAdmin, async (req: Request, res: Response) => {
  try {
    const validation = importRequestSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: "Invalid request parameters",
        details: validation.error.format(),
      });
    }

    const { url, type, schoolId, sportId, selector, mappings } = validation.data;
    if (!isAllowedImportUrl(url)) {
      return res.status(403).json({ error: "This URL is not on the import allowlist." });
    }

    let result;

    switch (type) {
      case "rss":
        result = await dataImporter.importRssFeed(url);
        if (schoolId) {
          result = result.map((item) => ({ ...item, schoolId }));
        }
        break;

      case "standings":
        if (!sportId) {
          return res.status(400).json({ error: "sportId is required for standings import" });
        }
        result = await dataImporter.importStandings(url, sportId);
        break;

      case "roster":
        if (!schoolId || !sportId) {
          return res.status(400).json({ error: "schoolId and sportId are required for roster import" });
        }
        result = await dataImporter.importRoster(url, schoolId, sportId);
        break;

      case "schedule":
        if (!schoolId || !sportId) {
          return res.status(400).json({ error: "schoolId and sportId are required for schedule import" });
        }
        result = await dataImporter.importSchedule(url, schoolId, sportId);
        break;

      case "stats":
        if (!schoolId || !sportId) {
          return res.status(400).json({ error: "schoolId and sportId are required for stats import" });
        }
        result = await dataImporter.importTeamStats(url, schoolId, sportId);
        break;

      default:
        return res.status(400).json({ error: "Unsupported import type" });
    }

    return res.status(200).json({
      success: true,
      data: result,
      count: Array.isArray(result) ? result.length : 1,
    });
  } catch (error) {
    console.error("Error in data import:", error);
    return res.status(500).json({
      error: "Data import failed",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

/**
 * Import standings data for one sport from an allowlisted URL.
 * GET /api/import/standings/:sportId?url=... (admin only)
 */
router.get("/standings/:sportId", requireImportAdmin, async (req: Request, res: Response) => {
  try {
    const { sportId } = req.params;
    const url = req.query.url as string;

    if (!url) {
      return res.status(400).json({ error: "Missing required query parameter: url" });
    }
    if (!isAllowedImportUrl(url)) {
      return res.status(403).json({ error: "This URL is not on the import allowlist." });
    }

    const result = await dataImporter.importStandings(url, sportId);
    return res.json({
      success: true,
      data: result,
      count: result.length,
      message: `Successfully imported ${result.length} standings entries for ${sportId}`,
    });
  } catch (error) {
    console.error("Standings import error:", error);
    return res.status(500).json({
      error: "Standings import failed",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

/**
 * Import the MAC Sports calendar directly from the official RSS feed.
 * GET /api/import/mac-calendar
 * Optional query parameters:
 * - schoolId: Filter events for a specific school
 * - refresh=1: Skip the 90 second cache
 */
type ImportedGame = Awaited<ReturnType<typeof dataImporter.importMacCalendar>>[number];

interface CalendarCacheEntry {
  at: number;
  games: ImportedGame[];
}

interface CalendarFailure {
  attempts: number;
  retryAfter: number;
  message: string;
}

export interface MacCalendarSnapshot {
  games: ImportedGame[];
  stale: boolean;
  unavailable: boolean;
  error?: string;
  /** Time of the last successful provider read, never the time of a failure. */
  updatedAt: string | null;
  lastSuccessAt: string | null;
  retryAfterSeconds?: number;
  attempted: boolean;
  /** True when an expired or saved copy is being checked in the background. */
  refreshing?: boolean;
}

let calendarCache: CalendarCacheEntry | null = null;
/** True when the cache came from the saved snapshot and has not been verified since this start. */
let calendarHydratedStale = false;
let calendarFailure: CalendarFailure | null = null;
let calendarRefresh: Promise<{ games: ImportedGame[]; fetchedAt: number }> | null = null;
const CALENDAR_TTL_MS = 90 * 1000;
// A foreground request never waits longer than this for the provider. The
// provider work keeps running and fills the cache for the next request.
const CALENDAR_FOREGROUND_BUDGET_MS = 4500;
const CALENDAR_FAILURE_BASE_MS = 15 * 1000;
const CALENDAR_FAILURE_MAX_MS = 5 * 60 * 1000;
const MAC_CALENDAR_URL =
  "https://getsomemaction.com/services/responsive-calendar-subscription.ashx/calendar.rss?sport_id=0&school_id=0&schedule_id=0";

function calendarIso(value: number | null): string | null {
  return value ? new Date(value).toISOString() : null;
}

function calendarFailureSnapshot(message?: string): MacCalendarSnapshot {
  const now = Date.now();
  const lastSuccessAt = calendarIso(calendarCache?.at ?? null);
  const retryAfterMs = calendarFailure ? calendarFailure.retryAfter - now : 0;
  return {
    games: calendarCache?.games ?? [],
    stale: true,
    unavailable: true,
    error: message ?? calendarFailure?.message ?? "The MAC calendar feed did not answer.",
    updatedAt: lastSuccessAt,
    lastSuccessAt,
    ...(retryAfterMs > 0 ? { retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) } : {}),
    attempted: false,
    refreshing: Boolean(calendarRefresh),
  };
}

async function waitForRefreshBudget<T>(
  promise: Promise<T>,
  budgetMs: number,
): Promise<{ value?: T; timedOut: boolean; error?: unknown }> {
  let timer: NodeJS.Timeout | undefined;
  try {
    const value = await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("Foreground provider budget reached.")), budgetMs);
      }),
    ]);
    return { value, timedOut: false };
  } catch (error) {
    return { timedOut: error instanceof Error && error.message === "Foreground provider budget reached.", error };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** One provider call at a time; a failure is remembered during its backoff. */
async function refreshMacCalendar(): Promise<{ games: ImportedGame[]; fetchedAt: number }> {
  if (calendarRefresh) return calendarRefresh;
  const startedAt = Date.now();
  calendarRefresh = (async () => {
    try {
      const fresh = await dataImporter.importMacCalendar(MAC_CALENDAR_URL);
      const fetchedAt = Date.now();
      calendarCache = { at: fetchedAt, games: fresh };
      calendarHydratedStale = false;
      calendarFailure = null;
      recordFeedResult("mac-calendar", "MAC calendar", true, { startedAt });
      void saveFeedSnapshot("mac-calendar", fresh, fetchedAt);
      return { games: fresh, fetchedAt };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "The MAC calendar feed did not answer.";
      console.error("MAC calendar import error:", message);
      recordFeedResult("mac-calendar", "MAC calendar", false, { startedAt, error: message });
      const attempts = (calendarFailure?.attempts ?? 0) + 1;
      const delay = Math.min(
        CALENDAR_FAILURE_BASE_MS * Math.pow(2, Math.max(0, attempts - 1)),
        CALENDAR_FAILURE_MAX_MS,
      );
      calendarFailure = { attempts, retryAfter: Date.now() + delay, message };
      throw new Error(message);
    }
  })().finally(() => {
    calendarRefresh = null;
  });
  return calendarRefresh;
}

/**
 * Last good calendar, with in-flight sharing and a bounded retry backoff.
 * Normal requests respect the backoff; an explicit refresh (`refresh=1`) asks
 * the provider again at once.
 */
export async function getMacCalendarSnapshot(
  options: { refresh?: boolean } = {},
): Promise<MacCalendarSnapshot> {
  // First launch after a restart: load the last verified calendar before
  // deciding whether the provider is needed.
  if (!calendarCache) {
    const saved = await getFeedSnapshot<ImportedGame[]>("mac-calendar");
    if (saved && calendarFailure === null) {
      calendarCache = { at: saved.fetchedAt, games: saved.data };
      calendarHydratedStale = true;
    }
  }
  const now = Date.now();
  if (!options.refresh && calendarCache) {
    const fresh = now - calendarCache.at < CALENDAR_TTL_MS && !calendarHydratedStale;
    if (fresh) {
      const at = calendarIso(calendarCache.at);
      return {
        games: calendarCache.games,
        stale: false,
        unavailable: false,
        updatedAt: at,
        lastSuccessAt: at,
        attempted: false,
        refreshing: false,
      };
    }

    // Verified saved or expired data is returned immediately. Verification
    // with the provider runs in the background, shared with other readers.
    if (calendarFailure && now < calendarFailure.retryAfter) {
      return calendarFailureSnapshot();
    }
    if (!calendarFailure && !calendarRefresh) {
      void refreshMacCalendar().catch(() => {
        // The failure is remembered and reported by the next request.
      });
    }
    const at = calendarIso(calendarCache.at);
    return {
      games: calendarCache.games,
      stale: calendarHydratedStale,
      unavailable: false,
      updatedAt: at,
      lastSuccessAt: at,
      attempted: false,
      refreshing: Boolean(calendarRefresh) || !calendarFailure,
    };
  }

  if (!options.refresh && calendarFailure && now < calendarFailure.retryAfter) {
    return calendarFailureSnapshot();
  }

  // No verified copy exists (or the reader asked for a manual refresh). Wait
  // only the short foreground budget; provider work keeps running after a
  // timeout so the next request or a page poll gets the fresh data.
  const result = await waitForRefreshBudget(
    refreshMacCalendar(),
    CALENDAR_FOREGROUND_BUDGET_MS,
  );
  if (result.value) {
    const at = calendarIso(result.value.fetchedAt);
    return {
      games: result.value.games,
      stale: false,
      unavailable: false,
      updatedAt: at,
      lastSuccessAt: at,
      attempted: true,
      refreshing: false,
    };
  }
  if (result.timedOut) {
    if (calendarCache) {
      const at = calendarIso(calendarCache.at);
      return {
        games: calendarCache.games,
        stale: calendarHydratedStale,
        unavailable: false,
        updatedAt: at,
        lastSuccessAt: at,
        attempted: true,
        refreshing: true,
      };
    }
    return {
      games: [],
      stale: true,
      unavailable: true,
      error: "The MAC calendar feed is still loading. Cached data will appear when ready.",
      updatedAt: null,
      lastSuccessAt: null,
      attempted: true,
      refreshing: true,
      retryAfterSeconds: 5,
    };
  }
  return calendarFailureSnapshot(result.error instanceof Error ? result.error.message : undefined);
}

router.get("/mac-calendar", async (req: Request, res: Response) => {
  try {
    const schoolId = typeof req.query.schoolId === "string" ? req.query.schoolId : undefined;
    const bypassCache = req.query.refresh === "1";
    const snapshot = await getMacCalendarSnapshot({ refresh: bypassCache });

    // A cold failure is not an empty success. With a saved copy, the 200 reply
    // carries stale and unavailable flags plus the last success time.
    if (snapshot.unavailable && snapshot.games.length === 0 && snapshot.lastSuccessAt === null) {
      if (snapshot.retryAfterSeconds) {
        res.setHeader("Retry-After", String(snapshot.retryAfterSeconds));
      }
      return res.status(503).json({
        success: false,
        error: "The MAC calendar is not available right now. Try again in a moment.",
        message: snapshot.error,
        data: [],
        count: 0,
        updatedAt: null,
        lastSuccessAt: null,
        stale: true,
        unavailable: true,
        ...(snapshot.retryAfterSeconds ? { retryAfterSeconds: snapshot.retryAfterSeconds } : {}),
      });
    }

    const result = snapshot.games;
    // Keep the imported games so /api/games/:gameId can serve them.
    if (result.length > 0) gameScheduleService.cacheGames(result);

    // The MAC feed drops a game when the calendar day changes. Add back games
    // seen in the last 36 hours so the user's current day stays complete.
    let merged = gameScheduleService.mergeWithRecent(result, 36);
    if (snapshot.stale) {
      // A schedule entry shown during an outage is the last good copy. Keep the
      // cached copy in step so a shared game link shows the same stale warning.
      merged = merged.map((game) => {
        if (game.status === "final") return game;
        gameScheduleService.updateGame(game.id, { stale: true });
        return { ...game, stale: true };
      });
    }

    if (schoolId) {
      merged = merged.filter(
        (game) => game.homeTeamId === schoolId || game.awayTeamId === schoolId,
      );
    }

    if (snapshot.unavailable && snapshot.retryAfterSeconds) {
      res.setHeader("Retry-After", String(snapshot.retryAfterSeconds));
    }
    return res.json({
      success: true,
      data: merged,
      count: merged.length,
      updatedAt: snapshot.updatedAt,
      lastSuccessAt: snapshot.lastSuccessAt,
      stale: snapshot.stale,
      unavailable: snapshot.unavailable,
      refreshing: Boolean(snapshot.refreshing),
      ...(snapshot.error ? { error: snapshot.error } : {}),
      ...(snapshot.retryAfterSeconds ? { retryAfterSeconds: snapshot.retryAfterSeconds } : {}),
      message: snapshot.stale
        ? "The MAC calendar feed is unavailable. Showing the last verified schedule."
        : `Successfully imported ${merged.length} events from MAC calendar`,
    });
  } catch (error) {
    console.error("MAC calendar route error:", error);
    recordFeedResult("mac-calendar", "MAC calendar", false, {
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return res.status(500).json({
      error: "MAC calendar import failed",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

export default router;
