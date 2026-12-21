import { Router, Request, Response, NextFunction } from "express";
import crypto from "node:crypto";
import { dataImporter } from "../services/dataImporter";
import { gameScheduleService } from "../services/gameScheduleService";
import { recordFeedResult } from "../services/feedHealth";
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
let calendarCache: { at: number; games: ImportedGame[] } | null = null;
const CALENDAR_TTL_MS = 90 * 1000;
const MAC_CALENDAR_URL =
  "https://getsomemaction.com/services/responsive-calendar-subscription.ashx/calendar.rss?sport_id=0&school_id=0&schedule_id=0";

router.get("/mac-calendar", async (req: Request, res: Response) => {
  try {
    const schoolId = req.query.schoolId as string | undefined;
    const bypassCache = req.query.refresh === "1";

    let result: ImportedGame[];
    let stale = false;
    let unavailable = false;
    let feedError: string | undefined;

    if (!bypassCache && calendarCache && Date.now() - calendarCache.at < CALENDAR_TTL_MS) {
      result = calendarCache.games;
    } else {
      const startedAt = Date.now();
      try {
        // A successful empty feed means there are no events today. Only a
        // failed request is an unavailable feed.
        const fresh = await dataImporter.importMacCalendar(MAC_CALENDAR_URL);
        result = fresh;
        calendarCache = { at: Date.now(), games: fresh };
        recordFeedResult("mac-calendar", "MAC calendar", true, { startedAt });
      } catch (error) {
        feedError = error instanceof Error ? error.message : "The MAC calendar feed did not answer.";
        console.error("MAC calendar import error:", error);
        recordFeedResult("mac-calendar", "MAC calendar", false, {
          startedAt,
          error: feedError,
        });
        // Keep the last good calendar when the feed is down. The health card
        // and response flags show that this is the old, verified copy.
        result = calendarCache?.games ?? [];
        stale = true;
        unavailable = true;
      }
    }

    // Keep the imported games so /api/games/:gameId can serve them.
    gameScheduleService.cacheGames(result);

    // The MAC feed drops a game when the calendar day changes. Add back games
    // seen in the last 36 hours so the user's current day stays complete.
    let merged = gameScheduleService.mergeWithRecent(result, 36);
    if (stale) {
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

    const updatedAt = calendarCache ? new Date(calendarCache.at).toISOString() : null;
    return res.json({
      success: true,
      data: merged,
      count: merged.length,
      updatedAt,
      lastSuccessAt: updatedAt,
      stale,
      unavailable,
      ...(feedError ? { error: feedError } : {}),
      message: stale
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
