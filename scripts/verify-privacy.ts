/**
 * Focused privacy checks:
 * - consent record parsing and renewal;
 * - installation-scoped deletion requires the device secret;
 * - one installation cannot delete another installation's rows with public IDs;
 * - Live Activities receive an end update before their rows are removed;
 * - a deletion marker blocks stale push, beta and Live Activity registration;
 * - backup files taken after deletion exclude deleted rows;
 * - a restored pre-deletion backup has its deleted rows reconciled on startup;
 * - log redaction removes synthetic sensitive values;
 * - legal text avoids inaccurate blanket statements.
 *
 * Run with `npx tsx scripts/verify-privacy.ts`.
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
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
const liveActivityService = await import("../server/services/liveActivityService");
const gameScheduleService = (await import("../server/services/gameScheduleService")).gameScheduleService;
const betaMonitorStore = await import("../server/services/betaMonitorStore");
const securityFlagStore = await import("../server/services/securityFlagStore");
const sqlite = await import("../server/lib/sqliteDb");
const privacyIds = await import("../server/lib/privacyIds");
const installationTombstone = await import("../server/lib/installationTombstone");
const privacyShared = await import("../shared/privacy");
const logRedaction = await import("../server/lib/logRedaction");
const legalShared = await import("@shared/legal");

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite") as {
  DatabaseSync: new (
    file: string,
    options?: { readOnly?: boolean },
  ) => {
    prepare(sql: string): { get(...params: unknown[]): Record<string, unknown> | undefined };
    close(): void;
  };
};

const app = express();
app.use(express.json());
app.use("/api/privacy", privacyRoutes);
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", () => resolve()));
const address = server.address();
assert.ok(address && typeof address === "object", "test server is listening");
const base = `http://127.0.0.1:${address.port}`;

const secret = "test-installation-secret-abcdefghijklmnopqrstuvwxyz";
const installKey = privacyIds.installationKeyFromSecret(secret);
const securityDeviceId = privacyIds.securityDeviceIdFromSecret(secret);
const secretB = "test-installation-secret-b-abcdefghijklmnopqrstuvwxyz";
const installKeyB = privacyIds.installationKeyFromSecret(secretB);
const securityDeviceIdB = privacyIds.securityDeviceIdFromSecret(secretB);

const activityId = "activity-privacy-test-12345678";
const activitySecret = "activity-secret-abcdefghijklmnopqrstuvwxyz";
const activitySecretHash = crypto.createHash("sha256").update(activitySecret).digest("hex");
const activityIdB = "activity-privacy-test-b-12345678";
const activitySecretB = "activity-secret-b-abcdefghijklmnopqrstuvwxyz";
const activitySecretHashB = crypto.createHash("sha256").update(activitySecretB).digest("hex");
const betaInstallId = "11111111-2222-3333-4444-555555555555";
const betaInstallIdB = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const gameId = "privacy-game-1";

const endCalls: Array<{ activityId: string; event: "update" | "end" }> = [];
liveActivityService.setLiveActivitySenderForTests(async (activity, _state, event) => {
  endCalls.push({ activityId: activity.activityId, event });
  return "sent";
});

function backupSnapshot(file: string) {
  const db = new DatabaseSync(file, { readOnly: true });
  const count = (sql: string, ...params: unknown[]) =>
    Number(db.prepare(sql).get(...params)?.count ?? 0);
  const snapshot = {
    aPush: count("SELECT COUNT(*) AS count FROM push_subscriptions WHERE install_key = ?", installKey),
    bPush: count("SELECT COUNT(*) AS count FROM push_subscriptions WHERE install_key = ?", installKeyB),
    aLive: count("SELECT COUNT(*) AS count FROM live_activities WHERE install_key = ?", installKey),
    bLive: count("SELECT COUNT(*) AS count FROM live_activities WHERE install_key = ?", installKeyB),
    aBeta: count("SELECT COUNT(*) AS count FROM beta_activity WHERE install_key = ?", installKey),
    bBeta: count("SELECT COUNT(*) AS count FROM beta_activity WHERE install_key = ?", installKeyB),
    aSecurity: count("SELECT COUNT(*) AS count FROM security_flags WHERE device_id = ?", securityDeviceId),
    bSecurity: count("SELECT COUNT(*) AS count FROM security_flags WHERE device_id = ?", securityDeviceIdB),
    markers: count("SELECT COUNT(*) AS count FROM installation_deletions"),
  };
  db.close();
  return snapshot;
}

try {
  await sqlite.initDatabase();
  gameScheduleService.resetForTests();
  gameScheduleService.cacheGames([
    {
      id: gameId,
      sportId: "football",
      homeTeamId: "toledo",
      awayTeamId: "ohio",
      homeTeamName: "Toledo",
      awayTeamName: "Ohio",
      status: "live",
      startTime: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
      scheduledTime: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
      lastUpdated: new Date().toISOString(),
      homeTeamScore: 10,
      awayTeamScore: 8,
      period: 1,
      clock: "14:22",
      dataSource: "espn",
      stale: false,
    } as never,
  ]);

  // Consent parsing keeps legacy and structured choices readable.
  assert.equal(privacyShared.isConsentOn("on"), true);
  assert.equal(privacyShared.isConsentOn("off"), false);
  const structured = privacyShared.parseConsentRecord(
    JSON.stringify({ status: "on", version: "2026-12-31", updatedAt: "2026-12-31T00:00:00.000Z" }),
  );
  assert.ok(structured && structured.version === "2026-12-31");
  assert.equal(privacyShared.consentNeedsRenewal("on", "2026-12-31"), true);
  console.log("ok - consent records parse and renewal is detected");

  // Seed rows tied to installation A and installation B.
  await pushStore.upsertSubscription({
    platform: "web",
    web: {
      endpoint: "https://push.example.test/endpoint/a-secret-token",
      keys: { p256dh: "p256dh-secret-value-a", auth: "auth-secret-value-a" },
    },
    schools: ["toledo"],
    preferences: { enabled: true },
    installationId: installKey,
  });
  await pushStore.upsertSubscription({
    platform: "web",
    web: {
      endpoint: "https://push.example.test/endpoint/b-secret-token",
      keys: { p256dh: "p256dh-secret-value-b", auth: "auth-secret-value-b" },
    },
    schools: ["ohio"],
    preferences: { enabled: true },
    installationId: installKeyB,
  });

  await liveActivityStore.createLiveActivity({
    activityId,
    platform: "ios",
    gameId,
    state: { title: "Test A" } as never,
    lastSignature: "sig-a",
    activitySecretHash,
    installKey,
  });
  await liveActivityStore.updateLiveActivity(activityId, {
    pushToken: "token-a-12345678901234567890",
  });
  await liveActivityStore.createLiveActivity({
    activityId: activityIdB,
    platform: "ios",
    gameId,
    state: { title: "Test B" } as never,
    lastSignature: "sig-b",
    activitySecretHash: activitySecretHashB,
    installKey: installKeyB,
  });
  await liveActivityStore.updateLiveActivity(activityIdB, {
    pushToken: "token-b-12345678901234567890",
  });

  await betaMonitorStore.recordBetaEvent(
    {
      installId: betaInstallId,
      installationId: installKey,
      platform: "web",
      appVersion: "2.2.0",
      event: "app_open",
    },
    new Date(),
  );
  await betaMonitorStore.recordBetaEvent(
    {
      installId: betaInstallIdB,
      installationId: installKeyB,
      platform: "web",
      appVersion: "2.2.0",
      event: "app_open",
    },
    new Date(),
  );
  await securityFlagStore.recordSecurityFlags({
    deviceId: securityDeviceId,
    platform: "ios",
    findings: [{ check: "debugger", detectedAt: new Date().toISOString() }],
  });
  await securityFlagStore.recordSecurityFlags({
    deviceId: securityDeviceIdB,
    platform: "ios",
    findings: [{ check: "debugger", detectedAt: new Date().toISOString() }],
  });
  console.log("ok - two installations were seeded with push, Live Activity, beta and security rows");

  // A backup from before the deletion contains A's rows. Keep it so the
  // restore check can simulate replacing the live database later.
  const backupDir = path.join(tempDir, "backups");
  const preDeletionBackup = await sqlite.createDatabaseBackup(backupDir);
  assert.ok(preDeletionBackup?.path, "pre-deletion backup was written");
  const preSnapshot = backupSnapshot(preDeletionBackup.path);
  assert.equal(preSnapshot.aPush, 1);
  assert.equal(preSnapshot.aLive, 1);
  assert.equal(preSnapshot.aBeta, 1);
  assert.equal(preSnapshot.aSecurity, 1);
  assert.equal(preSnapshot.bPush, 1);

  // A request with only public identifiers is rejected.
  const unauthorized = await fetch(`${base}/api/privacy/delete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      betaInstallId: betaInstallIdB,
      activities: [{ activityId: activityIdB, activitySecret: activitySecretB }],
    }),
  });
  assert.equal(unauthorized.status, 400, "public identifiers alone cannot authorize deletion");
  console.log("ok - deletion without the installation secret is rejected");

  // Installation A cannot use its own secret to delete B's beta rows or B's
  // Live Activity with a wrong activity credential, even when it supplies B's
  // public ids.
  const crossInstall = await fetch(`${base}/api/privacy/delete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      installationSecret: secret,
      betaInstallId: betaInstallIdB,
      activities: [
        { activityId, activitySecret },
        { activityId: activityIdB, activitySecret: "wrong-secret-abcdefghijklmnopqrstuvwxyz" },
      ],
    }),
  });
  assert.equal(crossInstall.status, 200);
  const body = (await crossInstall.json()) as {
    ok: boolean;
    deleted: { pushSubscriptions: number; liveActivities: number; betaUsageRows: number; securityFlags: number };
  };
  assert.equal(body.ok, true);
  assert.deepEqual(body.deleted, {
    pushSubscriptions: 1,
    liveActivities: 1,
    betaUsageRows: 1,
    securityFlags: 1,
  });
  assert.equal(
    endCalls.filter((call) => call.activityId === activityId && call.event === "end").length,
    1,
    "installation A's Live Activity received one end update",
  );
  assert.equal(
    endCalls.some((call) => call.activityId === activityIdB),
    false,
    "installation B's Live Activity was not touched",
  );
  assert.equal(await liveActivityStore.getLiveActivity(activityId), null);
  assert.equal((await liveActivityStore.getLiveActivity(activityIdB))?.status, "active");
  const bPushCount = async () =>
    Number((await sqlite.dbGet<{ count: number }>(
      "SELECT COUNT(*) AS count FROM push_subscriptions WHERE install_key = ?",
      [installKeyB],
    ))?.count ?? 0);
  const bBetaCount = async () =>
    Number((await sqlite.dbGet<{ count: number }>(
      "SELECT COUNT(*) AS count FROM beta_activity WHERE install_key = ?",
      [installKeyB],
    ))?.count ?? 0);
  const aBetaCount = async () =>
    Number((await sqlite.dbGet<{ count: number }>(
      "SELECT COUNT(*) AS count FROM beta_activity WHERE install_key = ?",
      [installKey],
    ))?.count ?? 0);
  const bSecurityCount = async () =>
    Number((await sqlite.dbGet<{ count: number }>(
      "SELECT COUNT(*) AS count FROM security_flags WHERE device_id = ?",
      [securityDeviceIdB],
    ))?.count ?? 0);
  const aSecurityCount = async () =>
    Number((await sqlite.dbGet<{ count: number }>(
      "SELECT COUNT(*) AS count FROM security_flags WHERE device_id = ?",
      [securityDeviceId],
    ))?.count ?? 0);
  assert.equal(await bPushCount(), 1, "installation B's push subscription remains");
  assert.equal(await bBetaCount(), 1, "installation B's beta row remains despite its beta id in the request");
  assert.equal(await bSecurityCount(), 1, "installation B's security flag remains");
  assert.equal(await aBetaCount(), 0);
  assert.equal(await aSecurityCount(), 0);
  console.log("ok - one installation cannot delete another installation's rows");

  // Repeating the request is safe and reports zero rows.
  endCalls.length = 0;
  const repeat = await fetch(`${base}/api/privacy/delete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ installationSecret: secret }),
  });
  const repeatBody = (await repeat.json()) as { deleted: Record<string, number> };
  assert.deepEqual(repeatBody.deleted, {
    pushSubscriptions: 0,
    liveActivities: 0,
    betaUsageRows: 0,
    securityFlags: 0,
  });
  assert.equal(endCalls.length, 0, "a repeated deletion sends no extra end updates");
  console.log("ok - repeated deletion is safe");

  // The deletion marker blocks stale automatic registration with the old key.
  assert.equal(await installationTombstone.isInstallationDeleted(installKey), true);
  const stalePush = await pushStore.upsertSubscription({
    platform: "web",
    web: {
      endpoint: "https://push.example.test/endpoint/a-secret-token",
      keys: { p256dh: "p256dh-secret-value-a", auth: "auth-secret-value-a" },
    },
    schools: ["toledo"],
    preferences: { enabled: true },
    installationId: installKey,
  });
  assert.equal(stalePush, null, "stale push sync is ignored");
  await betaMonitorStore.recordBetaEvent(
    {
      installId: betaInstallId,
      installationId: installKey,
      platform: "web",
      appVersion: "2.2.0",
      event: "app_open",
    },
    new Date(),
  );
  assert.equal(await aBetaCount(), 0, "stale beta event is ignored");
  await assert.rejects(
    liveActivityService.startLiveActivity({
      platform: "ios",
      gameId,
      activityId: "activity-stale-test-12345678",
      activitySecret: "activity-secret-stale-abcdefghijklmnopqrstuvwxyz",
      installationId: installKey,
    }),
    (error: unknown) => error instanceof Error && /deleted/i.test(error.message),
    "stale Live Activity start is ignored",
  );
  assert.equal(await bPushCount(), 1, "installation B is still untouched");
  console.log("ok - deletion marker blocks stale push, beta and Live Activity registration");

  // A backup written after deletion excludes A's rows and includes the marker.
  const postDeletionBackup = await sqlite.createDatabaseBackup(backupDir);
  assert.ok(postDeletionBackup?.path, "post-deletion backup was written");
  const postSnapshot = backupSnapshot(postDeletionBackup.path);
  assert.equal(postSnapshot.aPush, 0);
  assert.equal(postSnapshot.aLive, 0);
  assert.equal(postSnapshot.aBeta, 0);
  assert.equal(postSnapshot.aSecurity, 0);
  assert.equal(postSnapshot.bPush, 1);
  assert.equal(postSnapshot.bLive, 1);
  assert.equal(postSnapshot.bBeta, 1);
  assert.equal(postSnapshot.bSecurity, 1);
  assert.equal(postSnapshot.markers, 1);
  console.log("ok - backup after deletion excludes the deleted rows and keeps the marker");

  // Simulate the runbook restore: stop the store, replace the database file
  // with the older pre-deletion backup, remove stale WAL files and start.
  await sqlite.closeDatabase();
  const liveDbPath = process.env.DATA_DB_PATH;
  assert.ok(liveDbPath);
  for (const suffix of ["", "-wal", "-shm"]) {
    fs.rmSync(`${liveDbPath}${suffix}`, { force: true });
  }
  fs.copyFileSync(preDeletionBackup.path, liveDbPath);
  assert.equal(await sqlite.initDatabase(), true, "restored database opens");

  // Before reconciliation the restored copy still has the old rows. Startup
  // reconciliation uses the surviving sidecar marker to remove them again.
  const restoredBefore = await sqlite.dbGet<{ count: number }>(
    "SELECT COUNT(*) AS count FROM push_subscriptions WHERE install_key = ?",
    [installKey],
  );
  assert.equal(Number(restoredBefore?.count ?? 0), 1, "the older backup contains the deleted row");
  const reconciled = await installationTombstone.reconcileDeletedInstallationsOnStartup();
  assert.ok(reconciled >= 3, "startup reconciliation removes restored rows");
  const restoredAfter = await sqlite.dbGet<{ count: number }>(
    "SELECT COUNT(*) AS count FROM push_subscriptions WHERE install_key = ?",
    [installKey],
  );
  assert.equal(Number(restoredAfter?.count ?? 0), 0);
  assert.equal(await aBetaCount(), 0);
  assert.equal(await liveActivityStore.getLiveActivity(activityId), null);
  assert.equal(await bPushCount(), 1, "installation B's rows survive reconciliation");
  assert.equal((await liveActivityStore.getLiveActivity(activityIdB))?.status, "active");
  assert.equal(await installationTombstone.isInstallationDeleted(installKey), true);
  assert.equal(
    await pushStore.upsertSubscription({
      platform: "web",
      web: {
        endpoint: "https://push.example.test/endpoint/a-secret-token",
        keys: { p256dh: "p256dh-secret-value-a", auth: "auth-secret-value-a" },
      },
      schools: ["toledo"],
      preferences: { enabled: true },
      installationId: installKey,
    }),
    null,
    "stale push sync after a backup restore is still ignored",
  );
  await assert.rejects(
    liveActivityService.startLiveActivity({
      platform: "ios",
      gameId,
      activityId: "activity-restored-test-12345678",
      activitySecret: "activity-secret-restored-abcdefghijklmnopqrstuvwxyz",
      installationId: installKey,
    }),
    (error: unknown) => error instanceof Error && /deleted/i.test(error.message),
    "stale Live Activity start after a backup restore is still ignored",
  );
  console.log("ok - restoring an older backup reconciles deleted rows and keeps stale sync blocked");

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
  assert.ok(
    legalShared.SHORT_IP_DISCLAIMER.includes("not an official publication or service"),
    "short disclaimer identifies the app as unofficial",
  );
  for (const required of [
    "independently developed and operated digital sports information platform",
    "furnished directly to the Application by participating institutions with their knowledge and authorization",
    "Submission of an inquiry does not constitute an admission of infringement",
    "AS IS",
    "not official correspondence channels",
  ]) {
    assert.ok(legalBlob.includes(required), `revised legal text should include: ${required}`);
  }
  for (const internalRef of ["docs/", "Working draft", "pending independent attorney review", "should obtain legal advice", "should have it reviewed"]) {
    assert.equal(legalBlob.includes(internalRef), false, `public legal text must not reference ${internalRef}`);
  }
  assert.equal(legalBlob.includes("TFRRS"), false, "policy does not name an unused source");
  console.log("ok - legal text avoids inaccurate blanket statements and includes the IP disclaimer");

  // Redaction helper should leave ordinary words intact.
  assert.equal(logRedaction.redactLogText("normal message about scores"), "normal message about scores");

  console.log("All privacy checks passed.");
} finally {
  liveActivityService.setLiveActivitySenderForTests(null);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await sqlite.closeDatabase();
  fs.rmSync(tempDir, { recursive: true, force: true });
}
