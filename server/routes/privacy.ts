import { Router } from "express";
import { z } from "zod";
import { isValidLiveActivityId, isValidLiveActivitySecret } from "@shared/liveActivities";
import { INSTALLATION_SECRET_PATTERN } from "@shared/privacy";
import { isValidInstallationSecret } from "../lib/privacyIds";
import { isDatabaseAvailable } from "../lib/sqliteDb";
import { deleteInstallationData } from "../services/privacyDeletionStore";

/**
 * Privacy deletion route.
 *
 * POST /api/privacy/delete removes server rows that belong to the requesting
 * installation. The caller must send the device-held installation secret. A
 * public identifier on its own (a push endpoint, an activity id or a beta id)
 * cannot authorize deletion. No account is needed, and the request body is
 * never written to the request log.
 */

const router = Router();

const deleteSchema = z.object({
  installationSecret: z
    .string()
    .regex(INSTALLATION_SECRET_PATTERN, "Invalid installation credential."),
  betaInstallId: z
    .string()
    .regex(/^[A-Za-z0-9-]{16,64}$/, "Invalid beta id.")
    .optional(),
  activities: z
    .array(
      z.object({
        activityId: z.string().refine(isValidLiveActivityId, "Invalid activity id."),
        activitySecret: z.string().refine(isValidLiveActivitySecret, "Invalid activity credential."),
      }),
    )
    .max(10)
    .optional(),
});

router.post("/delete", async (req, res) => {
  const parsed = deleteSchema.safeParse(req.body);
  if (!parsed.success || !isValidInstallationSecret(parsed.data.installationSecret)) {
    res.status(400).json({ error: "Invalid deletion request." });
    return;
  }
  if (!isDatabaseAvailable()) {
    res.status(503).json({
      error: "The privacy deletion service is busy. Your data was not deleted. Try again in a moment.",
      retryable: true,
    });
    return;
  }
  try {
    const deleted = await deleteInstallationData(parsed.data);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, deleted, completedAt: new Date().toISOString() });
  } catch (error) {
    console.error(
      "Privacy deletion failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    res.status(503).json({
      error: "Your data was not deleted because the store is busy. Try again in a moment.",
      retryable: true,
    });
  }
});

export default router;
