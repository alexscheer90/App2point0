/**
 * Focused privacy checks:
 * - consent record parsing and renewal;
 * - installation-scoped deletion requires the device secret;
 * - public identifiers alone cannot delete another installation's rows;
 * - log redaction removes synthetic sensitive values;
 * - legal text avoids inaccurate blanket statements.
 *
 * Run with `npx tsx scripts/verify-privacy.ts`.
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maction-privacy-"));
process.env.DATA_DB_PATH = path.join(tempDir, "privacy.sqlite");
delete process.env.IMPORT_API_KEY;
delete process.env.NODE_ENV;

const express = (await import("express")).default;
const privacyRoutes = (await import("../server/routes/privacy")).default;
const pushStore = await import("../server/services/pushStore");
const liveActivityStore = await import("../server/services/liveActivityStore");
const betaMonitorStore = await import("../server/services/betaMonitorStore");
const securityFlagStore = await import("../server/services/securityFlagStore");
const sqlite = await import("../server/lib/sqliteDb");
const privacyShared = await import("../shared/privacy");
const betaShared = await import("@shared/beta");
const logRedaction = await import("../server/lib/logRedaction");
const legalShared = await import("@shared/legal");

const app = express();
app.use(express.json());
app.use("/api/privacy", privacyRoutes);
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", () => resolve()));
const address = server.address();
assert.ok(address && typeof address === "object", "test server is listening");
const base = `http://127.0.0.1:${address.port}`;

const secret = "test-installation-secret-abcdefghijklmnopqrstuvwxyz";
const installKey = crypto.createHash("sha256").update(`mobile-maction-install:v1:${secret}`).digest("hex");
const securityDeviceId = crypto.createHash("sha256").update(`mobile-maction-security:v1:${secret}`).digest("hex");
const activityId = "activity-privacy-test-12345678";
const activitySecret = "activity-secret-abcdefghijklmnopqrstuvwxyz";
const activitySecretHash = crypto.createHash("sha256").update(activitySecret).digest("hex");
const betaInstallId = "11111111-2222-3333-4444-555555555555";

try {
  await sqlite.initDatabase();

  // Consent parsing keeps legacy and structured choices readable.
  assert.equal(privacyShared.isConsentOn("on"), true);
  assert.equal(privacyShared.isConsentOn("off"), false);
  const structured = privacyShared.parseConsentRecord(
    JSON.stringify({ status: "on", version: "2026-12-31", updatedAt: "2026-12-31T00:00:00.000Z" }),
  );
  assert.ok(structured && structured.version === "2026-12-31");
  assert.equal(privacyShared.consentNeedsRenewal("on", "2026-12-31"), true);
  console.log("ok - consent records parse and renewal is detected");

  // Seed rows tied to this installation.
  const pushed = await pushStore.upsertSubscription({
    platform: "web",
    web: {
      endpoint: "https://push.example.test/endpoint/secret-token",
      keys: { p256dh: "p256dh-secret-value", auth: "auth-secret-value" },
    },
    schools: ["toledo"],
    preferences: { enabled: true },
    installationId: installKey,
  });

  await liveActivityStore.createLiveActivity({
    activityId,
    platform: "ios",
    gameId: "game-1",
    state: { title: "Test" } as never,
    lastSignature: "sig",
    activitySecretHash,
    installKey,
  });
  await betaMonitorStore.recordBetaEvent(
    { installId: betaInstallId, platform: "web", appVersion: "2.2.0", event: "app_open" },
    new Date(),
  );
  await securityFlagStore.recordSecurityFlags({
    deviceId: securityDeviceId,
    platform: "ios",
    findings: [{ check: "debugger", detectedAt: new Date().toISOString() }],
  });
  console.log("ok - installation-scoped rows were seeded");


  // A request with only public identifiers is rejected.
  const unauthorized = await fetch(`${base}/api/privacy/delete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ betaInstallId, activities: [{ activityId, activitySecret }] }),
  });
  assert.equal(unauthorized.status, 400, "public identifiers alone cannot authorize deletion");
  console.log("ok - deletion without the installation secret is rejected");

  // An authorized request removes only this installation's rows.
  const authorized = await fetch(`${base}/api/privacy/delete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      installationSecret: secret,
      betaInstallId,
      activities: [{ activityId, activitySecret }],
    }),
  });
  assert.equal(authorized.status, 200);
  const body = (await authorized.json()) as {
    ok: boolean;
    deleted: { pushSubscriptions: number; liveActivities: number; betaUsageRows: number; securityFlags: number };
  };
  assert.equal(body.ok, true);
  assert.equal(body.deleted.pushSubscriptions, 1);
  assert.equal(body.deleted.liveActivities, 1);
  assert.equal(body.deleted.betaUsageRows, 1);
  assert.equal(body.deleted.securityFlags, 1);
  console.log("ok - authorized deletion removes installation-scoped rows");

  // Repeating the request is safe and reports zero rows.
  const repeat = await fetch(`${base}/api/privacy/delete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ installationSecret: secret }),
  });
  const repeatBody = (await repeat.json()) as { deleted: { pushSubscriptions: number } };
  assert.equal(repeatBody.deleted.pushSubscriptions, 0);
  console.log("ok - repeated deletion is safe");

  // Log redaction removes synthetic sensitive values.
  const sensitive = [
    "Bearer abcdefghijklmnopqrstuvwxyz0123456789",
    "https://push.example.test/endpoint/secret-token?p256dh=secret",
    "activitySecret=abcdefghijklmnopqrstuvwxyz",
    "installationSecret=abcdefghijklmnopqrstuvwxyz",
  ].join(" ");
  const redacted = logRedaction.redactLogText(sensitive);
  for (const value of [
    "abcdefghijklmnopqrstuvwxyz",
    "secret-token",
    "p256dh-secret-value",
  ]) {
    assert.equal(redacted.includes(value), false, `redacted log must not contain ${value}`);
  }
  assert.ok(redacted.includes("[redacted]"));
  console.log("ok - log redaction removes synthetic sensitive values");

  // Legal text avoids inaccurate blanket statements.
  const legalBlob = [
    ...legalShared.PRIVACY_SECTIONS.flatMap((section: { paragraphs: string[] }) => section.paragraphs),
    ...legalShared.TERMS_SECTIONS.flatMap((section: { paragraphs: string[] }) => section.paragraphs),
    legalShared.PRIVACY_CLOSING,
  ].join(" ");
  for (const forbidden of [
    "We collect no personal information.",
    "All information stays on your device.",
    "All diagnostics are anonymous.",
    "We never share information.",
    "Deleting the application deletes all information from our service.",
    "The application is completely ad-free,",
  ]) {
    assert.equal(legalBlob.includes(forbidden), false, `legal text must not contain ${forbidden}`);
  }
  for (const paragraph of legalShared.IP_DISCLAIMER_PARAGRAPHS) {
    assert.ok(legalBlob.includes(paragraph), "full IP disclaimer is present in legal text");
  }
  assert.ok(legalShared.SHORT_IP_DISCLAIMER.includes("not affiliated"));
  assert.equal(legalBlob.includes("TFRRS"), false, "policy does not name an unused source");
  console.log("ok - legal text avoids inaccurate blanket statements and includes the IP disclaimer");

  // Redaction helper should leave ordinary words intact.
  assert.equal(logRedaction.redactLogText("normal message about scores"), "normal message about scores");

  console.log("All privacy checks passed.");
} finally {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await sqlite.closeDatabase();
  fs.rmSync(tempDir, { recursive: true, force: true });
}
