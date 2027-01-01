import crypto from "node:crypto";
import fs, { readFileSync } from "node:fs";
import path from "node:path";
import { Router, type NextFunction, type Request, type Response } from "express";
import { getRequestMetrics } from "../lib/requestMetrics";
import { getDatabaseMetrics, getDatabasePath, isDatabaseAvailable } from "../lib/sqliteDb";
import { getBackgroundRefreshStatus } from "../services/backgroundRefresh";
import { getKnownFeedHealth } from "../services/feedHealth";
import { getErrorCount, getRecentErrors } from "../services/errorMonitor";
import {
  getApnsConfigurationStatus,
  getPushPlatformStatus,
} from "../services/pushService";
import {
  getLiveActivityStats,
  liveActivityLimits,
} from "../services/liveActivityStore";
import { getLiveActivityCounters } from "../services/liveActivityService";
import { getEngagementSnapshot } from "../services/engagementReport";

/**
 * Admin-only operations diagnostics.
 *
 * One sanitized JSON view for uptime monitors, the owner and a new maintainer:
 * API timings with tail percentiles, database durability/size/backup status,
 * feed health, push configuration status, Live Activity counts and recent
 * server errors. It never returns push tokens, VAPID private keys, APNs key
 * material, activity ids, request bodies or database paths. In production the
 * route returns 404 when IMPORT_API_KEY is not set, like the other admin
 * routes.
 */

const router = Router();

function requireOperationsAdmin(req: Request, res: Response, next: NextFunction): void {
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
    res.status(403).json({ error: "Admin access is required." });
    return;
  }
  next();
}

function readVersion(): string {
  // Bundled dist/index.js resolves ../package.json; running tsx from
  // server/routes/operations.ts resolves ../../package.json. Try both so the
  // diagnostics endpoint reports the same version as /api/health in every mode.
  for (const candidate of ["../package.json", "../../package.json", "../../../package.json"]) {
    try {
      const file = readFileSync(new URL(candidate, import.meta.url), "utf8");
      const version = String(JSON.parse(file).version ?? "");
      if (version) return version;
    } catch {
      // Try the next candidate.
    }
  }
  return process.env.npm_package_version ?? "0.0.0";
}

function fileSize(filePath: string): number | null {
  try {
    const stat = fs.statSync(filePath);
    return stat.isFile() ? stat.size : null;
  } catch {
    return null;
  }
}

function backupStatus(): {
  directoryConfigured: boolean;
  count: number;
  latest: { name: string; createdAt: string; sizeBytes: number } | null;
} {
  const directory =
    process.env.DATA_BACKUP_DIR?.trim() || path.join(process.cwd(), "data", "backups");
  try {
    const names = fs
      .readdirSync(directory)
      .filter((name) => /^mobile-maction-.*\.sqlite$/.test(name))
      .sort();
    const latestName = names[names.length - 1] ?? null;
    if (!latestName) {
      return { directoryConfigured: Boolean(process.env.DATA_BACKUP_DIR?.trim()), count: 0, latest: null };
    }
    const stat = fs.statSync(path.join(directory, latestName));
    return {
      directoryConfigured: Boolean(process.env.DATA_BACKUP_DIR?.trim()),
      count: names.length,
      latest: {
        name: latestName,
        createdAt: stat.mtime.toISOString(),
        sizeBytes: stat.size,
      },
    };
  } catch {
    return { directoryConfigured: Boolean(process.env.DATA_BACKUP_DIR?.trim()), count: 0, latest: null };
  }
}

router.get("/diagnostics", requireOperationsAdmin, async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const dbPath = getDatabasePath();
    const [platforms, liveActivities, feeds, errorCount, recentErrors, engagement] =
      await Promise.all([
        getPushPlatformStatus(),
        getLiveActivityStats(),
        getKnownFeedHealth(),
        getErrorCount(),
        getRecentErrors(5),
        getEngagementSnapshot(),
      ]);
    const memory = process.memoryUsage();
    res.json({
      ok: true,
      generatedAt: new Date().toISOString(),
      version: readVersion(),
      runtime: {
        node: process.version,
        environment: process.env.NODE_ENV || "development",
        uptimeSeconds: Math.round(process.uptime()),
      },
      memory: {
        rssBytes: memory.rss,
        heapUsedBytes: memory.heapUsed,
        heapTotalBytes: memory.heapTotal,
        externalBytes: memory.external,
      },
      storage: {
        durable: isDatabaseAvailable(),
        databaseSizeBytes: fileSize(dbPath),
        databaseWalSizeBytes: fileSize(`${dbPath}-wal`),
        backups: backupStatus(),
      },
      api: getRequestMetrics(30),
      database: getDatabaseMetrics(),
      backgroundRefresh: getBackgroundRefreshStatus(),
      errors: {
        count: errorCount,
        recent: recentErrors.map((error) => ({
          at: error.at,
          context: error.context,
          message: error.message,
        })),
      },
      feeds,
      feedSummary: {
        ok: feeds.filter((feed) => feed.status === "ok").length,
        degraded: feeds.filter((feed) => feed.status === "degraded").length,
        down: feeds.filter((feed) => feed.status === "down").length,
        unknown: feeds.filter((feed) => feed.status === "unknown").length,
      },
      push: {
        platforms,
        apns: getApnsConfigurationStatus(),
        fcm: { configured: Boolean(platforms.android) },
      },
      liveActivities: {
        counts: liveActivities,
        limits: liveActivityLimits(),
        counters: getLiveActivityCounters(),
      },
      engagement,
    });
  } catch (error) {
    console.error(
      "Operations diagnostics failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    res.status(503).json({ error: "Operations diagnostics are not available right now." });
  }
});

export default router;
