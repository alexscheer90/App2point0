/**
 * Focused checks for the device security flag feature:
 * - POST validation, duplicate suppression, release/debug separation;
 * - admin GET access in development and production;
 * - 180-day retention, scheduled maintenance, backups without expired flags;
 * - the client outbox and repeat-suppression helpers.
 *
 * Run with `npx tsx scripts/verify-security.ts`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maction-security-"));
process.env.DATA_DB_PATH = path.join(tempDir, "security.sqlite");
delete process.env.IMPORT_API_KEY;
delete process.env.NODE_ENV;

const express = (await import("express")).default;
const securityRoutes = (await import("../server/routes/security")).default;
const securityStore = await import("../server/services/securityFlagStore");
const sqlite = await import("../server/lib/sqliteDb");
const outbox = await import("../client/src/lib/securityOutbox");
const securityShared = await import("../shared/security");

const app = express();
app.use(express.json());
app.use("/api/security", securityRoutes);
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", () => resolve()));
const address = server.address();
assert.ok(address && typeof address === "object", "test server is listening");
const base = `http://127.0.0.1:${address.port}`;

const postFlag = (body: unknown): Promise<Response> =>
  fetch(`${base}/api/security/flags`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const getFlags = (headers: Record<string, string> = {}): Promise<Response> =>
  fetch(`${base}/api/security/flags`, { headers });
const iso = (offsetMs = 0): string => new Date(Date.now() + offsetMs).toISOString();

try {
  // -------------------------------------------------------------------------
  // 1. Invalid bodies are rejected with 400.
  // -------------------------------------------------------------------------
  const badBodies: unknown[] = [
    {},
    { deviceId: "short", platform: "android", findings: [{ check: "root", detectedAt: iso() }] },
    { deviceId: "test-device-security-x", platform: "windows", findings: [{ check: "root", detectedAt: iso() }] },
    { deviceId: "test-device-security-x", platform: "android", findings: [] },
    { deviceId: "test-device-security-x", platform: "android", findings: [{ check: "spyware", detectedAt: iso() }] },
    { deviceId: "test-device-security-x", platform: "android", findings: [{ check: "root", detectedAt: "not-a-date" }] },
    {
      deviceId: "test-device-security-x",
      platform: "android",
      findings: [
        { check: "root", detectedAt: iso() },
        { check: "root", detectedAt: iso() },
      ],
    },
    {
      deviceId: "test-device-security-x",
      platform: "android",
      debugBuild: "yes",
      findings: [{ check: "root", detectedAt: iso() }],
    },
  ];
  for (const body of badBodies) {
    const response = await postFlag(body);
    assert.equal(response.status, 400, `bad body must fail: ${JSON.stringify(body).slice(0, 60)}`);
  }
  console.log("ok - invalid security flag bodies are rejected");

  // -------------------------------------------------------------------------
  // 2. A valid flag is saved once per failed check; future times are clamped.
  // -------------------------------------------------------------------------
  const firstDevice = "test-device-security-0001";
  const firstPost = await postFlag({
    deviceId: firstDevice,
    platform: "android",
    appVersion: "1.0.0",
    debugBuild: false,
    findings: [
      { check: "root", detectedAt: iso(60 * 60 * 1000) },
      { check: "debugger", detectedAt: iso(60 * 60 * 1000) },
    ],
  });
  assert.equal(firstPost.status, 201);
  const firstBody = (await firstPost.json()) as {
    ok: boolean;
    ids: number[];
    receivedAt: string;
  };
  assert.equal(firstBody.ok, true);
  assert.equal(firstBody.ids.length, 2);
  assert.ok(!Number.isNaN(Date.parse(firstBody.receivedAt)));

  const devListResponse = await getFlags();
  assert.equal(devListResponse.status, 200);
  const devList = (await devListResponse.json()) as {
    flags: Array<{
      deviceId: string;
      check: string;
      detectedAt: string;
      receivedAt: string;
      debugBuild: boolean;
    }>;
    summary: { total: number; devices: number; production: number; debug: number };
  };
  const firstRows = devList.flags.filter((flag) => flag.deviceId === firstDevice);
  assert.equal(firstRows.length, 2);
  assert.ok(
    firstRows.every((flag) => flag.detectedAt === firstBody.receivedAt),
    "a future check time is stored as the time the server received the flag",
  );
  assert.ok(firstRows.every((flag) => flag.debugBuild === false));
  console.log("ok - a valid flag saves one row per failed check and clamps future times");

  // -------------------------------------------------------------------------
  // 3. The same check from the same device is suppressed inside 24 hours.
  // -------------------------------------------------------------------------
  const repeatPost = await postFlag({
    deviceId: firstDevice,
    platform: "android",
    findings: [
      { check: "root", detectedAt: iso() },
      { check: "debugger", detectedAt: iso() },
    ],
  });
  assert.equal(repeatPost.status, 200);
  const repeatBody = (await repeatPost.json()) as { ok: boolean; ids: number[]; duplicate: boolean };
  assert.equal(repeatBody.ok, true);
  assert.equal(repeatBody.duplicate, true);
  assert.deepEqual(repeatBody.ids, []);

  // The duplicate window is scoped to one device and one check.
  const iosDevice = "test-device-security-0002";
  const iosFirst = await postFlag({
    deviceId: iosDevice,
    platform: "ios",
    findings: [{ check: "jailbreak", detectedAt: iso() }],
  });
  assert.equal(iosFirst.status, 201);
  const iosMixed = await postFlag({
    deviceId: iosDevice,
    platform: "ios",
    findings: [
      { check: "jailbreak", detectedAt: iso() },
      { check: "debugger", detectedAt: iso() },
    ],
  });
  assert.equal(iosMixed.status, 201);
  const iosMixedBody = (await iosMixed.json()) as { ids: number[] };
  assert.equal(iosMixedBody.ids.length, 1, "only the new check is saved");
  const otherDevice = await postFlag({
    deviceId: "test-device-security-0003",
    platform: "android",
    findings: [{ check: "root", detectedAt: iso() }],
  });
  assert.equal(otherDevice.status, 201, "another device can still report the same check");
  console.log("ok - duplicate reports are suppressed per device and check inside 24 hours");

  // Older repeats are accepted again: pass a time past the window.
  const afterWindow = await securityStore.recordSecurityFlags(
    {
      deviceId: firstDevice,
      platform: "android",
      findings: [{ check: "root", detectedAt: iso() }],
    },
    Date.now() + securityShared.SECURITY_DUPLICATE_WINDOW_MS + 60_000,
  );
  assert.equal(afterWindow.ids.length, 1, "the same check is saved again after the window");
  const afterWindowSummary = await securityStore.getSecurityFlagSummary(
    Date.now() + securityShared.SECURITY_DUPLICATE_WINDOW_MS + 60_000,
  );
  assert.equal(afterWindowSummary.total, 6);
  console.log("ok - a check is accepted again after the duplicate window");

  // -------------------------------------------------------------------------
  // 4. Debug builds are stored and counted apart from release builds.
  // -------------------------------------------------------------------------
  const debugDevice = "test-device-security-debug";
  const debugPost = await postFlag({
    deviceId: debugDevice,
    platform: "android",
    appVersion: "1.0.0",
    debugBuild: true,
    findings: [{ check: "debugger", detectedAt: iso() }],
  });
  assert.equal(debugPost.status, 201);
  const afterDebugList = (await (await getFlags()).json()) as typeof devList;
  const debugRow = afterDebugList.flags.find((flag) => flag.deviceId === debugDevice);
  assert.ok(debugRow && debugRow.debugBuild === true, "the admin list marks debug reports");
  assert.equal(afterDebugList.summary.total + 0 >= 6, true);
  assert.equal(
    afterDebugList.summary.production + afterDebugList.summary.debug,
    afterDebugList.summary.total,
    "release and debug counts add up to the total",
  );
  assert.equal(afterDebugList.summary.debug, 1);
  assert.equal(afterDebugList.summary.devices, 4);
  assert.equal(await sqlite.initDatabase(), true, "the durable store is open");
  const storedDebug = await sqlite.dbGet<{ debug_build: number }>(
    "SELECT debug_build FROM security_flags WHERE device_id = ?",
    [debugDevice],
  );
  assert.equal(Number(storedDebug?.debug_build), 1, "the column stores the debug flag");
  console.log("ok - debug-build reports are stored and counted apart from release reports");

  // -------------------------------------------------------------------------
  // 5. Admin access follows IMPORT_API_KEY and NODE_ENV.
  // -------------------------------------------------------------------------
  assert.equal((await getFlags()).status, 200, "development with no key is open");
  process.env.IMPORT_API_KEY = "test-security-admin-key";
  assert.equal((await getFlags()).status, 403, "a wrong or missing key is refused");
  assert.equal((await getFlags({ "x-import-key": "wrong-key" })).status, 403);
  assert.equal((await getFlags({ "x-import-key": "test-security-admin-key" })).status, 200);
  assert.equal((await getFlags({ authorization: "Bearer test-security-admin-key" })).status, 200);
  process.env.NODE_ENV = "production";
  delete process.env.IMPORT_API_KEY;
  assert.equal((await getFlags()).status, 404, "production with no key hides the list");
  const prodPost = await postFlag({
    deviceId: "test-device-security-prod",
    platform: "ios",
    findings: [{ check: "debugger", detectedAt: iso() }],
  });
  assert.equal(prodPost.status, 201, "flag reporting stays open in production");
  delete process.env.NODE_ENV;
  assert.equal((await getFlags()).status, 200, "development stays open after the production check");
  console.log("ok - admin access follows the import key and production mode");

  // -------------------------------------------------------------------------
  // 6. Expired flags are hidden at once and removed by maintenance.
  // -------------------------------------------------------------------------
  const expiredAt = new Date(Date.now() - 181 * 24 * 60 * 60 * 1000).toISOString();
  await sqlite.dbRun(
    `INSERT INTO security_flags
     (device_id, platform, check_name, app_version, debug_build, detected_at, received_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ["test-device-security-old", "ios", "jailbreak", null, 0, expiredAt, expiredAt],
  );
  const beforeMaintenance = (await (await getFlags()).json()) as typeof devList;
  assert.equal(
    beforeMaintenance.flags.some((flag) => flag.deviceId === "test-device-security-old"),
    false,
    "an expired flag is not listed",
  );
  assert.equal(
    beforeMaintenance.summary.devices,
    5,
    "the expired flag is not counted",
  );
  await securityStore.runSecurityFlagMaintenance();
  const remainingOld = await sqlite.dbGet<{ count: number }>(
    "SELECT COUNT(*) AS count FROM security_flags WHERE device_id = ?",
    ["test-device-security-old"],
  );
  assert.equal(Number(remainingOld?.count), 0, "maintenance deletes expired flags");
  console.log("ok - expired flags are hidden from reads and deleted by maintenance");

  // -------------------------------------------------------------------------
  // 7. A backup never includes an expired flag.
  // -------------------------------------------------------------------------
  await sqlite.dbRun(
    `INSERT INTO security_flags
     (device_id, platform, check_name, app_version, debug_build, detected_at, received_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ["test-device-security-old-2", "ios", "jailbreak", null, 0, expiredAt, expiredAt],
  );
  const backup = await sqlite.createDatabaseBackup(path.join(tempDir, "backups"));
  assert.ok(backup && fs.existsSync(backup.path), "a backup file is written");
  const require = createRequire(import.meta.url);
  const { DatabaseSync } = require("node:sqlite") as {
    DatabaseSync: new (filename: string) => {
      prepare(sql: string): { get(): Record<string, unknown> | undefined };
      close(): void;
    };
  };
  const backupDb = new DatabaseSync(backup.path);
  try {
    const expiredInBackup = backupDb
      .prepare("SELECT COUNT(*) AS count FROM security_flags WHERE received_at < ?")
      .get(expiredAt) as { count: number };
    assert.equal(Number(expiredInBackup.count), 0, "the backup holds no expired flags");
    const liveInBackup = backupDb
      .prepare("SELECT COUNT(*) AS count FROM security_flags")
      .get() as { count: number };
    assert.ok(Number(liveInBackup.count) >= 6, "the backup still holds current flags");
  } finally {
    backupDb.close();
  }
  const oldAfterBackup = await sqlite.dbGet<{ count: number }>(
    "SELECT COUNT(*) AS count FROM security_flags WHERE device_id = ?",
    ["test-device-security-old-2"],
  );
  assert.equal(Number(oldAfterBackup?.count), 0, "the expired flag is removed from the live store");
  console.log("ok - backups leave out expired flags and keep current ones");

  // -------------------------------------------------------------------------
  // 8. The table is rebuilt on a fresh database after a reopen.
  // -------------------------------------------------------------------------
  await sqlite.closeDatabase();
  process.env.DATA_DB_PATH = path.join(tempDir, "fresh-security.sqlite");
  assert.equal((await securityStore.getSecurityFlagSummary()).total, 0);
  const freshSaved = await securityStore.recordSecurityFlags({
    deviceId: "test-device-security-fresh",
    platform: "ios",
    findings: [{ check: "jailbreak", detectedAt: iso() }],
  });
  assert.equal(freshSaved.ids.length, 1, "a flag can be saved on a fresh database");
  console.log("ok - the flag table is created again on a fresh database");

  // -------------------------------------------------------------------------
  // 9. Client helpers keep a 24-hour repeat limit and a retry outbox.
  // -------------------------------------------------------------------------
  const map = new Map<string, string>();
  const storage = {
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
  const now = Date.UTC(2026, 11, 24, 12, 0, 0);
  const finding = (check: "root" | "jailbreak" | "debugger", detectedAt = new Date(now).toISOString()) => ({
    check,
    detectedAt,
  });
  assert.deepEqual(
    outbox.findUnsentFindings(storage, [finding("root")], now).map((item) => item.check),
    ["root"],
    "a new failure is sent",
  );
  outbox.markFindingsSent(storage, [finding("root")], now);
  assert.deepEqual(
    outbox
      .findUnsentFindings(storage, [finding("root"), finding("debugger")], now + 60 * 60 * 1000)
      .map((item) => item.check),
    ["debugger"],
    "a check sent inside 24 hours is skipped; a new check still goes",
  );
  assert.deepEqual(
    outbox
      .findUnsentFindings(
        storage,
        [finding("root")],
        now + securityShared.SECURITY_DUPLICATE_WINDOW_MS + 1,
      )
      .map((item) => item.check),
    ["root"],
    "the check is sent again after 24 hours",
  );

  const pendingRequest = (findings: ReturnType<typeof finding>[]) => ({
    deviceId: "test-device-queue-0001",
    platform: "android" as const,
    appVersion: "1.0.0",
    debugBuild: false,
    findings,
  });
  outbox.queueOutboxRequest(storage, pendingRequest([finding("debugger")]));
  outbox.queueOutboxRequest(
    storage,
    pendingRequest([finding("debugger", "2026-12-24T13:00:00.000Z"), finding("root")]),
  );
  const pending = outbox.readOutbox(storage);
  assert.equal(pending.length, 1, "queued flags for one device merge into one request");
  assert.deepEqual(
    pending[0].findings.map((item) => item.check).sort(),
    ["debugger", "root"],
  );
  assert.equal(
    pending[0].findings.find((item) => item.check === "debugger")?.detectedAt,
    "2026-12-24T13:00:00.000Z",
    "the newest time replaces the older one for the same check",
  );
  outbox.removeOutboxRequest(storage, pending[0]);
  assert.deepEqual(outbox.readOutbox(storage), [], "a sent request leaves the outbox");

  // A broken storage entry is ignored, not thrown.
  storage.setItem(outbox.SECURITY_OUTBOX_STORAGE_KEY, "{not json");
  assert.deepEqual(outbox.readOutbox(storage), []);
  console.log("ok - client helpers suppress repeats and keep a retry outbox");

  console.log("All security checks passed.");
} finally {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await sqlite.closeDatabase();
  fs.rmSync(tempDir, { recursive: true, force: true });
}
