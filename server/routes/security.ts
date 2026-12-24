import crypto from "node:crypto";
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { SECURITY_CHECKS, SECURITY_PLATFORMS } from "@shared/security";
import {
  getRecentSecurityFlags,
  getSecurityFlagSummary,
  recordSecurityFlags,
} from "../services/securityFlagStore";

/**
 * Device security flags from the phone apps.
 *
 * POST /api/security/flags is the only route the phone app calls. It takes one
 * finding for each failed check (jailbreak, root or an attached debugger) with
 * the random app device ID and the time of the check. GET /api/security/flags
 * lists recent flags for an admin who holds IMPORT_API_KEY; in production the
 * list stays closed when no key is set.
 */

const router = Router();

const flagSchema = z.object({
  deviceId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/, "A device ID is required."),
  platform: z.enum(SECURITY_PLATFORMS),
  appVersion: z.string().max(32).optional(),
  debugBuild: z.boolean().optional(),
  findings: z
    .array(
      z.object({
        check: z.enum(SECURITY_CHECKS),
        detectedAt: z.string().datetime({ offset: true }),
      }),
    )
    .min(1)
    .max(SECURITY_CHECKS.length)
    .refine(
      (findings) => new Set(findings.map((finding) => finding.check)).size === findings.length,
      { message: "Each check can appear once." },
    ),
});

function requireSecurityAdmin(req: Request, res: Response, next: NextFunction): void {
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

router.post("/flags", async (req, res) => {
  const parsed = flagSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid security flag." });
    return;
  }

  const input = parsed.data;
  try {
    const saved = await recordSecurityFlags(input);
    if (saved.ids.length === 0) {
      // The same check from this device was saved inside the duplicate window.
      res.status(200).json({
        ok: true,
        ids: [],
        duplicate: true,
        receivedAt: saved.receivedAt,
      });
      return;
    }

    // A short log line alerts whoever watches the server. It holds no device ID;
    // the admin list does.
    console.warn(
      `[security-flag] platform=${input.platform} checks=${input.findings
        .map((finding) => finding.check)
        .join(",")} app=${input.appVersion?.trim() || "unknown"} build=${
        input.debugBuild ? "debug" : "release"
      } at=${saved.receivedAt}`,
    );
    res.status(201).json({ ok: true, ids: saved.ids, receivedAt: saved.receivedAt });
  } catch (error) {
    console.error(
      "Could not save a security flag:",
      error instanceof Error ? error.message : error,
    );
    res.status(503).json({ error: "The store is busy. Try again in a moment.", retryable: true });
  }
});

router.get("/flags", requireSecurityAdmin, async (req, res) => {
  const rawLimit = typeof req.query.limit === "string" ? Number(req.query.limit) : NaN;
  const limit = Number.isFinite(rawLimit) ? rawLimit : 100;
  try {
    const [flags, summary] = await Promise.all([
      getRecentSecurityFlags(limit),
      getSecurityFlagSummary(),
    ]);
    res.json({ flags, summary });
  } catch (error) {
    console.error(
      "Could not read security flags:",
      error instanceof Error ? error.message : error,
    );
    res.status(503).json({ error: "The store is busy. Try again in a moment.", retryable: true });
  }
});

export default router;
