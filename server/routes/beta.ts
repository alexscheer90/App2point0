import crypto from "node:crypto";
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { BETA_PLATFORMS, BETA_SCREEN_FEATURES } from "@shared/beta";
import { getRequestMetrics } from "../lib/requestMetrics";
import { getKnownFeedHealth } from "../services/feedHealth";
import {
  getBetaMetrics,
  getRecentBetaCrashes,
  getRecentBetaFeedback,
  recordBetaCrash,
  recordBetaEvent,
  submitBetaFeedback,
} from "../services/betaMonitorStore";

/**
 * Beta monitoring and feedback routes.
 *
 * Public phone/web routes:
 *   POST /api/beta/events    opt-in usage event (random beta ID, screen category)
 *   POST /api/beta/crash     opt-in JavaScript/WebView error report (no device ID)
 *   POST /api/beta/feedback  user-submitted beta feedback (no device ID or email)
 *
 * Admin routes (IMPORT_API_KEY, closed in production without a key):
 *   GET /api/beta/metrics    DAU, MAU, retention, feature use and API timings
 *   GET /api/beta/crashes    recent crash reports (sensitive text redacted)
 *   GET /api/beta/feedback   recent feedback
 *   GET /api/beta/summary    one readable summary: engagement, errors, feedback,
 *                            feed reliability and API timings
 */

const router = Router();

const platformSchema = z.enum(BETA_PLATFORMS);
const appVersionSchema = z.string().trim().min(1).max(32);
const screenSchema = z.enum(BETA_SCREEN_FEATURES);
const installIdSchema = z.string().regex(/^[A-Za-z0-9-]{16,64}$/, "Invalid install id.");

const eventSchema = z
  .object({
    installId: installIdSchema,
    installationId: z
      .string()
      .regex(/^[a-f0-9]{64}$/, "Invalid installation id.")
      .optional(),
    platform: platformSchema,
    appVersion: appVersionSchema,
    event: z.enum(["app_open", "screen_view"]),
    feature: screenSchema.optional(),
  })
  .superRefine((value, context) => {
    if (value.event === "screen_view" && !value.feature) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["feature"],
        message: "A screen category is required.",
      });
    }
  });

const crashSchema = z.object({
  platform: platformSchema,
  appVersion: appVersionSchema,
  screen: screenSchema,
  message: z.string().trim().min(1).max(500),
  stack: z.string().max(4000).optional(),
});

const feedbackSchema = z.object({
  platform: platformSchema,
  appVersion: appVersionSchema,
  screen: screenSchema,
  message: z.string().trim().min(1).max(2000),
});

function requireBetaAdmin(req: Request, res: Response, next: NextFunction): void {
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

async function handleStoreFailure(res: Response, error: unknown): Promise<void> {
  console.error("Beta monitoring route failed:", error instanceof Error ? error.message : error);
  res.status(503).json({ error: "Beta monitoring is temporarily unavailable." });
}

router.post("/events", async (req, res) => {
  const parsed = eventSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid beta event." });
    return;
  }
  try {
    await recordBetaEvent(parsed.data);
    res.status(202).json({ ok: true });
  } catch (error) {
    await handleStoreFailure(res, error);
  }
});

router.post("/crash", async (req, res) => {
  const parsed = crashSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid crash report." });
    return;
  }
  try {
    await recordBetaCrash(parsed.data);
    res.status(202).json({ ok: true });
  } catch (error) {
    await handleStoreFailure(res, error);
  }
});

router.post("/feedback", async (req, res) => {
  const parsed = feedbackSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid beta feedback." });
    return;
  }
  try {
    const id = await submitBetaFeedback(parsed.data);
    res.status(201).json({ ok: true, id });
  } catch (error) {
    await handleStoreFailure(res, error);
  }
});

router.get("/metrics", requireBetaAdmin, async (_req, res) => {
  try {
    const metrics = await getBetaMetrics();
    res.json({
      ok: true,
      ...metrics,
      api: getRequestMetrics(),
    });
  } catch (error) {
    await handleStoreFailure(res, error);
  }
});

router.get("/summary", requireBetaAdmin, async (_req, res) => {
  try {
    const [metrics, crashes, feedback, feeds] = await Promise.all([
      getBetaMetrics(),
      getRecentBetaCrashes(10),
      getRecentBetaFeedback(10),
      getKnownFeedHealth(),
    ]);
    res.json({
      ok: true,
      generatedAt: metrics.generatedAt,
      today: metrics.today,
      engagement: {
        activeToday: metrics.activeToday,
        monthlyActive: metrics.monthlyActive,
        dailyActive: metrics.dailyActive,
        retention: metrics.retention,
        featureUsage: metrics.featureUsage,
        platforms: metrics.platforms,
        retentionDays: metrics.retentionDays,
      },
      errors: {
        crashCount: metrics.crashCount,
        recentCrashes: crashes,
      },
      feedback: {
        feedbackCount: metrics.feedbackCount,
        recentFeedback: feedback,
      },
      feeds,
      feedSummary: {
        ok: feeds.filter((feed) => feed.status === "ok").length,
        degraded: feeds.filter((feed) => feed.status === "degraded").length,
        down: feeds.filter((feed) => feed.status === "down").length,
        unknown: feeds.filter((feed) => feed.status === "unknown").length,
      },
      api: getRequestMetrics(),
      privacy: metrics.privacy,
    });
  } catch (error) {
    await handleStoreFailure(res, error);
  }
});

router.get("/crashes", requireBetaAdmin, async (req, res) => {
  const limit = Number(req.query.limit ?? 50);
  try {
    const crashes = await getRecentBetaCrashes(Number.isFinite(limit) ? limit : 50);
    res.json({ ok: true, crashes });
  } catch (error) {
    await handleStoreFailure(res, error);
  }
});

router.get("/feedback", requireBetaAdmin, async (req, res) => {
  const limit = Number(req.query.limit ?? 50);
  try {
    const feedback = await getRecentBetaFeedback(Number.isFinite(limit) ? limit : 50);
    res.json({ ok: true, feedback });
  } catch (error) {
    await handleStoreFailure(res, error);
  }
});

export default router;
