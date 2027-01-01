/**
 * Durable storage and controlled restart checks.
 *
 * Seeds the real SQLite-backed stores (last-known-good game cache, scoreboard
 * snapshot, standings/schedule/news/highlights/podcast feed snapshots), starts
 * the real server, creates Web Push credentials, a notification subscription
 * with preferences and one Live Activity, then stops the server with SIGTERM.
 * A second server process must reuse the same Web Push key and show boot 2 in
 * health and admin diagnostics. After it stops, every seeded row is read back
 * from SQLite, the database integrity check must pass, and a backup must be
 * written.
 *
 * Run with: npx tsx scripts/verify-persistence.ts
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "..");
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maction-persistence-"));
const dbPath = path.join(tempDir, "persistence.sqlite");
const backupDir = path.join(tempDir, "backups");
const pushStorePath = path.join(tempDir, "push-store.json");

process.env.DATA_DB_PATH = dbPath;
process.env.DATA_BACKUP_DIR = backupDir;
process.env.PUSH_STORE_PATH = pushStorePath;
process.env.IMPORT_API_KEY = "persistence-admin-key";
process.env.NODE_ENV = "development";
delete process.env.VAPID_PUBLIC_KEY;
delete process.env.VAPID_PRIVATE_KEY;

const sqlite = await import("../server/lib/sqliteDb");
const feedSnapshots = await import("../server/services/feedSnapshotStore");
const gameCache = await import("../server/services/gameCacheStore");
const scoreboard = await import("../server/services/scoreboardStore");
const pushStore = await import("../server/services/pushStore");
const liveActivityStore = await import("../server/services/liveActivityStore");

const children = new Set<ChildProcess>();

function jsonResponse(response: Response, body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`Expected JSON from ${response.url}, got: ${body.slice(0, 200)}`);
  }
}

async function requestJson(
  url: string,
  init: RequestInit = {},
  expectedStatus = 200,
): Promise<any> {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(10_000),
  });
  const body = await response.text();
  assert.equal(
    response.status,
    expectedStatus,
    `${init.method ?? "GET"} ${url} returned ${response.status}: ${body.slice(0, 200)}`,
  );
  return body ? jsonResponse(response, body) : null;
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

interface RunningServer {
  child: ChildProcess;
  baseUrl: string;
  logs: string[];
}

async function startServer(label: string): Promise<RunningServer> {
  const port = await getFreePort();
  const logs: string[] = [];
  // Start the real server process directly (no tsx wrapper process), so
  // SIGTERM reaches the server's own graceful shutdown handler reliably.
  const child = spawn(process.execPath, ["--import", "tsx", "server/index.ts"], {
    cwd: repoRoot,
    env: {
      ...process.env,
      NODE_ENV: "development",
      HOST: "127.0.0.1",
      PORT: String(port),
      DATA_DB_PATH: dbPath,
      DATA_BACKUP_DIR: backupDir,
      PUSH_STORE_PATH: pushStorePath,
      IMPORT_API_KEY: "persistence-admin-key",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.add(child);
  const collect = (chunk: Buffer) => {
    logs.push(chunk.toString());
    if (logs.length > 120) logs.shift();
  };
  child.stdout?.on("data", collect);
  child.stderr?.on("data", collect);

  let exitCode: number | null = null;
  child.once("exit", (code) => {
    exitCode = code;
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 45_000;
  let lastProblem = "";
  while (Date.now() < deadline) {
    if (exitCode !== null) {
      throw new Error(`${label} server exited early (${exitCode}): ${logs.join("")}`);
    }
    try {
      const response = await fetch(`${baseUrl}/api/health`, {
        signal: AbortSignal.timeout(1500),
      });
      if (response.ok) return { child, baseUrl, logs };
      lastProblem = `HTTP ${response.status}`;
    } catch (error) {
      lastProblem = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  child.kill("SIGKILL");
  throw new Error(`${label} server did not become ready (${lastProblem}): ${logs.join("")}`);
}

function stopServer(server: RunningServer, label: string): Promise<number | null> {
  return new Promise((resolve, reject) => {
    if (server.child.exitCode !== null) {
      resolve(server.child.exitCode);
      return;
    }
    const timer = setTimeout(() => {
      server.child.kill("SIGKILL");
      reject(new Error(`${label} server did not stop within 12s: ${server.logs.join("")}`));
    }, 12_000);
    server.child.once("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
    server.child.kill("SIGTERM");
  });
}

const now = Date.now();
const seededGame = {
  id: "persist-test-game",
  sportId: "football",
  homeTeamId: "toledo",
  awayTeamId: "ohio",
  homeTeamName: "Toledo",
  awayTeamName: "Ohio",
  homeTeamScore: 7,
  awayTeamScore: 3,
  status: "live",
  startTime: new Date(now - 10 * 60 * 1000).toISOString(),
  scheduledTime: new Date(now - 10 * 60 * 1000).toISOString(),
  lastUpdated: new Date(now).toISOString(),
  dataSource: "espn",
  links: {},
};
const pushEndpoint = "https://fcm.googleapis.com/fcm/send/persistence-test-endpoint-123456";
const activityId = "persist-test-activity-1";
const activitySecret = "persist_test_activity_secret_value_123456";

let vapidPublicKey = "";

try {
  // ---------------------------------------------------------------------------
  // Seed the durable stores through their real app APIs.
  // ---------------------------------------------------------------------------
  assert.equal(await sqlite.initDatabase(), true, "seed database opens");
  await feedSnapshots.saveFeedSnapshot(
    "standings",
    {
      data: { football: [{ schoolId: "toledo", conference: { wins: 8, losses: 0 } }] },
      unavailableSports: [],
      updatedAt: new Date(now).toISOString(),
    },
    now,
  );
  await feedSnapshots.saveFeedSnapshot(
    "mac-calendar",
    [{ id: seededGame.id, sportId: "football", homeTeamId: "toledo", awayTeamId: "ohio" }],
    now,
  );
  await feedSnapshots.saveFeedSnapshot(
    "news:all",
    [{ id: "persist-news-1", title: "Saved story", url: "https://example.test/story" }],
    now,
  );
  await feedSnapshots.saveFeedSnapshot(
    "highlights",
    [{ videoId: "persist-video-1", title: "Saved highlight" }],
    now,
  );
  await feedSnapshots.saveFeedSnapshot(
    "podcast:test",
    { xml: "<rss><channel><title>Saved podcast</title></channel></rss>" },
    now,
  );
  await gameCache.saveCachedGames([{ game: seededGame as any, lastSeen: now }]);
  await scoreboard.saveScoreboardSnapshot({
    key: "espn:football:persist-test",
    source: "espn",
    sportId: "football",
    games: [],
    fetchedAt: now,
    lastSuccessAt: now,
  });
  const firstBackup = await sqlite.createDatabaseBackup(backupDir);
  assert.ok(
    firstBackup && fs.existsSync(firstBackup.path) && fs.statSync(firstBackup.path).size > 0,
    "a backup is written before the restart test",
  );
  await sqlite.closeDatabase();

  // ---------------------------------------------------------------------------
  // Boot 1: create Web Push key, subscription + preferences, and Live Activity.
  // ---------------------------------------------------------------------------
  const serverA = await startServer("first");
  let exitA: number | null = null;
  try {
    const healthA = await requestJson(`${serverA.baseUrl}/api/health`);
    assert.equal(healthA.ok, true);
    assert.equal(healthA.storage?.durable, true, "first boot uses durable storage");
    assert.equal(healthA.bootCount, 1, "a fresh database records boot 1");

    const configA = await requestJson(`${serverA.baseUrl}/api/push/config`);
    vapidPublicKey = String(configA.webPushPublicKey || "");
    assert.ok(vapidPublicKey.length > 20, "Web Push public key is available");

    const subscribe = await requestJson(`${serverA.baseUrl}/api/push/subscribe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        platform: "web",
        subscription: {
          endpoint: pushEndpoint,
          keys: {
            p256dh: "p256dh_key_for_persistence_check_1234567890",
            auth: "auth_key_123456",
          },
        },
        schools: ["toledo"],
        preferences: { gameStart: true, finalScore: false },
      }),
    });
    assert.equal(subscribe.ok, true, "push subscription saves");

    const liveStart = await requestJson(`${serverA.baseUrl}/api/live-activities/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        platform: "ios",
        gameId: seededGame.id,
        activityId,
        activitySecret,
      }),
    });
    assert.equal(liveStart.ok, true, "Live Activity registers against the hydrated game");
  } finally {
    exitA = await stopServer(serverA, "first");
  }
  assert.equal(exitA, 0, "SIGTERM shuts the first server down cleanly");

  // ---------------------------------------------------------------------------
  // Boot 2: same database, same Web Push key, boot count continues.
  // ---------------------------------------------------------------------------
  const serverB = await startServer("second");
  let exitB: number | null = null;
  try {
    const healthB = await requestJson(`${serverB.baseUrl}/api/health`);
    assert.equal(healthB.ok, true);
    assert.equal(healthB.storage?.durable, true, "second boot uses durable storage");
    assert.equal(healthB.bootCount, 2, "the same database records boot 2 after restart");

    const configB = await requestJson(`${serverB.baseUrl}/api/push/config`);
    assert.equal(
      configB.webPushPublicKey,
      vapidPublicKey,
      "the Web Push public key is unchanged after restart",
    );

    const liveStatus = await requestJson(
      `${serverB.baseUrl}/api/live-activities/${encodeURIComponent(activityId)}`,
      { headers: { "x-live-activity-secret": activitySecret } },
    );
    assert.equal(liveStatus.ok, true, "the Live Activity registration survives restart");

    const diagnostics = await requestJson(`${serverB.baseUrl}/api/operations/diagnostics`, {
      headers: { Authorization: "Bearer persistence-admin-key" },
    });
    assert.equal(diagnostics.storage?.durable, true);
    assert.equal(typeof diagnostics.storage?.mount?.dedicatedVolume, "boolean");
    assert.equal(diagnostics.runtime?.boot?.bootCount, 2);
    assert.ok(
      typeof diagnostics.runtime?.boot?.previousBootAt === "string",
      "the previous boot timestamp survives",
    );
    assert.equal(diagnostics.bootHistory?.totalBoots, 2, "boot history has both boots");
    assert.ok(Array.isArray(diagnostics.bootHistory?.recent) && diagnostics.bootHistory.recent.length >= 2);
    const phaseNames = (diagnostics.startup?.phases ?? []).map((phase: { name: string }) => phase.name);
    assert.ok(phaseNames.includes("databaseOpenMs"), "database open time is measured");
    assert.ok(phaseNames.includes("gameCacheHydrationMs"), "game hydration time is measured");
    assert.ok(phaseNames.includes("routeRegistrationMs"), "route setup time is measured");
    assert.ok(
      typeof diagnostics.startup?.startupToReadyMs === "number",
      "process startup to ready time is measured",
    );
    const expectedFingerprint = crypto
      .createHash("sha256")
      .update(vapidPublicKey)
      .digest("hex")
      .slice(0, 16);
    assert.equal(
      diagnostics.push?.vapidPublicKeyFingerprint,
      expectedFingerprint,
      "diagnostics includes the stable Web Push key fingerprint",
    );
  } finally {
    exitB = await stopServer(serverB, "second");
  }
  assert.equal(exitB, 0, "SIGTERM shuts the second server down cleanly");

  // ---------------------------------------------------------------------------
  // Read every category back from SQLite after both server processes exit.
  // ---------------------------------------------------------------------------
  assert.equal(await sqlite.initDatabase(), true, "database reopens for verification");
  const integrity = await sqlite.dbGet<{ integrity_check: string }>("PRAGMA integrity_check");
  assert.equal(integrity?.integrity_check, "ok", "SQLite integrity check passes");

  const snapshotRows = await sqlite.dbAll<{ key: string; payload: string; fetched_at: number }>(
    "SELECT key, payload, fetched_at FROM feed_snapshots ORDER BY key",
  );
  const snapshots = new Map(snapshotRows.map((row) => [row.key, row]));
  for (const key of ["standings", "mac-calendar", "news:all", "highlights", "podcast:test"]) {
    assert.ok(snapshots.has(key), `feed snapshot "${key}" persists`);
    assert.ok(Number(snapshots.get(key)?.fetched_at) > 0, `feed snapshot "${key}" keeps its fetch time`);
  }
  const standings = JSON.parse(String(snapshots.get("standings")?.payload ?? "{}"));
  assert.equal(standings.data?.football?.[0]?.schoolId, "toledo");
  const news = JSON.parse(String(snapshots.get("news:all")?.payload ?? "[]"));
  assert.equal(news[0]?.id, "persist-news-1");

  const cachedGames = await gameCache.loadCachedGames();
  const savedGame = cachedGames.find((record) => record.game.id === seededGame.id);
  assert.ok(savedGame, "last-known-good game cache persists");
  assert.equal(savedGame?.game.status, "live");
  assert.equal(savedGame?.game.homeTeamScore, 7);

  const scoreboards = await scoreboard.loadScoreboardSnapshots();
  assert.ok(
    scoreboards.some((snapshot) => snapshot.key === "espn:football:persist-test"),
    "verified scoreboard snapshot persists",
  );

  const subscription = await pushStore.getSubscription("web", pushEndpoint);
  assert.ok(subscription, "notification subscription persists");
  assert.deepEqual(subscription?.schools, ["toledo"], "subscription schools persist");
  assert.ok(subscription?.preferences, "notification preferences persist");

  const storedVapid = await pushStore.getStoredVapidKeys();
  assert.equal(storedVapid?.publicKey, vapidPublicKey, "Web Push credentials persist");

  const liveActivity = await liveActivityStore.getLiveActivity(activityId);
  assert.ok(liveActivity, "Live Activity registration persists");
  assert.equal(liveActivity?.gameId, seededGame.id);
  assert.equal(liveActivity?.platform, "ios");
  assert.equal(liveActivity?.status, "active");

  const bootRows = await sqlite.dbAll<{ id: number }>("SELECT id FROM server_boots ORDER BY id");
  assert.equal(bootRows.length, 2, "both server boots are recorded in the same database");

  const finalBackup = await sqlite.createDatabaseBackup(backupDir);
  assert.ok(
    finalBackup && fs.existsSync(finalBackup.path) && fs.statSync(finalBackup.path).size > 0,
    "a consistent backup is written after the restart test",
  );
  await sqlite.closeDatabase();

  console.log("ok - data, caches, push credentials, subscriptions and Live Activities survive a real restart");
  console.log("All persistence regression checks passed.");
} finally {
  for (const child of children) {
    if (child.exitCode === null) {
      try {
        child.kill("SIGKILL");
      } catch {
        // The child already stopped.
      }
    }
  }
  try {
    await sqlite.closeDatabase();
  } catch {
    // The database may already be closed.
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
}
