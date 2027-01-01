import { Router } from "express";
import { z } from "zod";
import { buildTestAlert } from "../services/gameStartAlerts";
import { preferencesForSubscription } from "@shared/notifications";
import { isAllowedWebPushEndpoint } from "../lib/pushEndpoint";
import {
  getPushPlatformStatus,
  getWebPushPublicKey,
  sendPushToSubscription,
} from "../services/pushService";
import {
  getSubscription,
  removeSubscription,
  removeSubscriptionById,
  upsertSubscription,
} from "../services/pushStore";

/**
 * Push alert subscriptions and test alerts.
 *
 * A reader turns notifications on in Settings. The app sends the push endpoint
 * (browser) or device token (phone app), its notification preferences and the
 * schools in scope. Turning notifications off removes the record again. A test
 * alert goes to one saved device and opens a real game with a radio stream.
 */

const router = Router();

const schoolsSchema = z.array(z.string().max(64)).max(60);

const webEndpointSchema = z
  .string()
  .url()
  .max(2048)
  .refine(isAllowedWebPushEndpoint, "Unsupported web push service.");

const webSubscriptionSchema = z.object({
  endpoint: webEndpointSchema,
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    p256dh: z.string().min(16).max(512),
    auth: z.string().min(8).max(512),
  }),
});

const installationIdSchema = z.string().regex(/^[a-f0-9]{64}$/, "Invalid installation id.").optional();

const subscribeSchema = z.discriminatedUnion("platform", [
  z.object({
    platform: z.literal("web"),
    subscription: webSubscriptionSchema,
    schools: schoolsSchema.optional(),
    preferences: z.unknown().optional(),
    installationId: installationIdSchema,
  }),
  z.object({
    platform: z.literal("android"),
    token: z.string().min(20).max(4096),
    schools: schoolsSchema.optional(),
    preferences: z.unknown().optional(),
    installationId: installationIdSchema,
  }),
  z.object({
    platform: z.literal("ios"),
    token: z.string().min(20).max(4096),
    schools: schoolsSchema.optional(),
    preferences: z.unknown().optional(),
    installationId: installationIdSchema,
  }),
]);

const deviceSchema = z.discriminatedUnion("platform", [
  z.object({ platform: z.literal("web"), endpoint: webEndpointSchema }),
  z.object({ platform: z.literal("android"), token: z.string().min(20).max(4096) }),
  z.object({ platform: z.literal("ios"), token: z.string().min(20).max(4096) }),
]);

// One test alert per device at a time, so a double tap cannot flood the phone.
const lastTestAt = new Map<string, number>();
const TEST_COOLDOWN_MS = 10 * 1000;

// What the app needs before it asks for notification permission: the web push
// key and which phone platforms the server can send to.
router.get("/config", async (_req, res) => {
  try {
    const [platforms, webPushPublicKey] = await Promise.all([
      getPushPlatformStatus(),
      getWebPushPublicKey(),
    ]);
    res.json({ platforms, webPushPublicKey });
  } catch (error) {
    console.error(
      "Could not read alert settings:",
      error instanceof Error ? error.message : error,
    );
    res.status(503).json({ error: "Alerts are not available right now." });
  }
});

router.post("/subscribe", async (req, res) => {
  const parsed = subscribeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid alert subscription." });
    return;
  }

  const input = parsed.data;
  try {
    const platforms = await getPushPlatformStatus();
    if (!platforms[input.platform]) {
      res.status(503).json({ error: "Alerts are not available for this app build yet." });
      return;
    }

    const record =
      input.platform === "web"
        ? await upsertSubscription({
            platform: "web",
            web: input.subscription,
            schools: input.schools,
            preferences: input.preferences,
            installationId: input.installationId,
          })
        : await upsertSubscription({
            platform: input.platform,
            token: input.token,
            schools: input.schools,
            preferences: input.preferences,
            installationId: input.installationId,
          });

    if (!record) {
      res.status(503).json({ error: "Alerts cannot be saved right now." });
      return;
    }

    res.json({ ok: true, id: record.id });
  } catch (error) {
    console.error(
      "Could not save an alert subscription:",
      error instanceof Error ? error.message : error,
    );
    res.status(503).json({ error: "Alerts cannot be saved right now. Try again." });
  }
});

router.post("/unsubscribe", async (req, res) => {
  const parsed = deviceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid alert subscription." });
    return;
  }

  const input = parsed.data;
  try {
    await removeSubscription(
      input.platform,
      input.platform === "web" ? input.endpoint : input.token,
    );
    res.json({ ok: true });
  } catch (error) {
    console.error(
      "Could not remove an alert subscription:",
      error instanceof Error ? error.message : error,
    );
    res.status(503).json({ error: "Alerts cannot be changed right now. Try again." });
  }
});

router.post("/test", async (req, res) => {
  const parsed = deviceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid alert subscription." });
    return;
  }

  const input = parsed.data;
  let record;
  try {
    record = await getSubscription(
      input.platform,
      input.platform === "web" ? input.endpoint : input.token,
    );
  } catch (error) {
    console.error(
      "Could not read an alert subscription:",
      error instanceof Error ? error.message : error,
    );
    res.status(503).json({ error: "Alerts are not available right now. Try again." });
    return;
  }
  if (!record) {
    res.status(404).json({ error: "Turn on notifications before you send a test." });
    return;
  }
  if (record.preferences && record.preferences.enabled !== true) {
    res.status(409).json({ error: "Turn on notifications before you send a test." });
    return;
  }

  if (Date.now() - (lastTestAt.get(record.id) ?? 0) < TEST_COOLDOWN_MS) {
    res.status(429).json({ error: "Wait a few seconds and try again." });
    return;
  }
  lastTestAt.set(record.id, Date.now());

  try {
    const prefs = preferencesForSubscription(record.preferences, record.schools);
    const test = await buildTestAlert(
      prefs.scope.schools.length > 0 ? prefs.scope.schools : record.schools,
    );
    if (!test) {
      res.status(503).json({
        error: "No game with a radio stream is ready right now. Try again later.",
      });
      return;
    }

    const result = await sendPushToSubscription(record, test.message);
    if (result === "sent") {
      res.json({ ok: true, gameId: test.gameId });
      return;
    }
    if (result === "gone") {
      await removeSubscriptionById(record.id);
      res.status(404).json({
        error: "This device is no longer registered. Turn alerts off and on again.",
      });
      return;
    }
    res.status(502).json({ error: "The test alert could not be sent. Try again." });
  } catch (error) {
    console.error("Test alert failed:", error instanceof Error ? error.message : error);
    res.status(500).json({ error: "The test alert could not be sent. Try again." });
  }
});

export default router;
