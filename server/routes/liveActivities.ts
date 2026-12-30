import { Router } from "express";
import { z } from "zod";
import { isValidLiveActivityId } from "@shared/liveActivities";
import {
  getLiveActivityStatus,
  LiveActivityError,
  registerLiveActivityToken,
  startLiveActivity,
  stopLiveActivity,
} from "../services/liveActivityService";

/**
 * Live Activity registration and token routes.
 *
 * The phone app creates the activity locally, then registers its client
 * activity id here. iOS gets a separate ActivityKit push token from Apple;
 * Android uses the device FCM token. The token endpoints return an error
 * without saying whether the token matches another activity.
 */

const router = Router();

const startSchema = z.object({
  platform: z.enum(["ios", "android"]),
  gameId: z.string().min(1).max(128),
  activityId: z.string().min(8).max(128).refine(isValidLiveActivityId, "Invalid activity id."),
});

const tokenSchema = z.object({
  token: z
    .string()
    .trim()
    .min(20)
    .max(4096)
    .regex(/^[A-Za-z0-9:_.-]+$/, "Invalid push token."),
});

function activityIdParam(value: string): string {
  return value.trim();
}

function sendError(res: import("express").Response, error: unknown): void {
  if (error instanceof LiveActivityError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  console.error(
    "Live Activity request failed:",
    error instanceof Error ? error.message : "unknown error",
  );
  res.status(503).json({ error: "Live tracking is not available right now. Try again." });
}

router.post("/start", async (req, res) => {
  const parsed = startSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid Live Activity request." });
    return;
  }
  try {
    const result = await startLiveActivity(parsed.data);
    res.json(result);
  } catch (error) {
    sendError(res, error);
  }
});

router.post("/:activityId/token", async (req, res) => {
  const activityId = activityIdParam(req.params.activityId);
  if (!isValidLiveActivityId(activityId)) {
    res.status(400).json({ error: "Invalid activity id." });
    return;
  }
  const parsed = tokenSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid push token." });
    return;
  }
  try {
    const result = await registerLiveActivityToken(activityId, parsed.data.token);
    res.json({ ok: true, ...result });
  } catch (error) {
    sendError(res, error);
  }
});

router.delete("/:activityId", async (req, res) => {
  const activityId = activityIdParam(req.params.activityId);
  if (!isValidLiveActivityId(activityId)) {
    res.status(400).json({ error: "Invalid activity id." });
    return;
  }
  try {
    const result = await stopLiveActivity(activityId);
    res.json({ ok: true, ...result });
  } catch (error) {
    sendError(res, error);
  }
});

// Alias for clients that cannot send a DELETE request from a background task.
router.post("/:activityId/stop", async (req, res) => {
  const activityId = activityIdParam(req.params.activityId);
  if (!isValidLiveActivityId(activityId)) {
    res.status(400).json({ error: "Invalid activity id." });
    return;
  }
  try {
    const result = await stopLiveActivity(activityId);
    res.json({ ok: true, ...result });
  } catch (error) {
    sendError(res, error);
  }
});

router.get("/:activityId", async (req, res) => {
  const activityId = activityIdParam(req.params.activityId);
  if (!isValidLiveActivityId(activityId)) {
    res.status(400).json({ error: "Invalid activity id." });
    return;
  }
  try {
    const status = await getLiveActivityStatus(activityId);
    if (!status) {
      res.status(404).json({ error: "Live Activity not found." });
      return;
    }
    res.json({ ok: true, ...status });
  } catch (error) {
    sendError(res, error);
  }
});

export default router;
