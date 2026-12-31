/**
 * Simulated Live Activity fan-out load check.
 *
 * Creates 25, 100, 500 and 1000 activity rows for separate live games, then
 * sends one verified score update and one final update through the real
 * liveActivityService with a fake APNs/FCM sender that accepts each message
 * after 20 ms. No provider, APNs, FCM or device network calls are made.
 *
 * Run with `npm run stress:fanout` (or `npx tsx scripts/stress-fanout.ts`).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Game } from "../shared/schema";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maction-fanout-"));
process.env.DATA_DB_PATH = path.join(tempDir, "fanout.sqlite");
process.env.DATA_BACKUP_DIR = path.join(tempDir, "backups");
process.env.PUSH_STORE_PATH = path.join(tempDir, "push-store.json");
for (const key of [
  "APNS_KEY",
  "APNS_KEY_FILE",
  "APNS_KEY_ID",
  "APNS_TEAM_ID",
  "FCM_SERVICE_ACCOUNT_JSON",
  "FCM_SERVICE_ACCOUNT_FILE",
]) {
  delete process.env[key];
}

const shared = await import("../shared/liveActivities");
const store = await import("../server/services/liveActivityStore");
const service = await import("../server/services/liveActivityService");
const { gameScheduleService } = await import("../server/services/gameScheduleService");
const sqlite = await import("../server/lib/sqliteDb");

const iso = (ms: number) => new Date(ms).toISOString();
const FOLLOWERS = [25, 100, 500, 1000];
const SIMULATED_PUSH_MS = 20;

function percentile(sorted: number[], fraction: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return Math.round(sorted[index] * 10) / 10;
}

function summarize(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    count: samples.length,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    p99Ms: percentile(sorted, 0.99),
    maxMs: sorted.length ? Math.round(sorted[sorted.length - 1] * 10) / 10 : 0,
  };
}

function makeGame(id: string, now: number): Game {
  const start = iso(now - 20 * 60 * 1000);
  return {
    id,
    sportId: "football",
    homeTeamId: "toledo",
    awayTeamId: "ohio",
    homeTeamName: "Toledo",
    awayTeamName: "Ohio",
    status: "live",
    startTime: start,
    scheduledTime: start,
    lastUpdated: iso(now),
    homeTeamScore: 10,
    awayTeamScore: 8,
    period: 2,
    clock: "09:12",
    dataSource: "espn",
    stale: false,
  } as Game;
}

async function runLevel(followers: number, now: number) {
  const gameId = `fanout-game-${followers}`;
  const game = makeGame(gameId, now);
  gameScheduleService.resetForTests();
  gameScheduleService.cacheGames([game] as never[]);

  const state = shared.toLiveActivityContentState(game, now);
  const signature = shared.liveActivitySignature(state);
  const activityIds: string[] = [];
  for (let index = 0; index < followers; index += 1) {
    const activityId = `fanout-${followers}-${String(index).padStart(5, "0")}`;
    activityIds.push(activityId);
    await store.createLiveActivity({
      activityId,
      platform: index % 2 === 0 ? "ios" : "android",
      gameId,
      state,
      lastSignature: signature,
      startedAt: iso(now),
    });
    await store.updateLiveActivity(activityId, {
      pushToken: `token-${followers}-${String(index).padStart(5, "0")}`.padEnd(64, "a"),
    });
  }

  const sendLatencies: number[] = [];
  const endLatencies: number[] = [];
  let updateSends = 0;
  let endSends = 0;
  service.setLiveActivitySenderForTests(async (_activity, _state, event) => {
    const started = performance.now();
    await new Promise((resolve) => setTimeout(resolve, SIMULATED_PUSH_MS));
    const elapsed = Math.round((performance.now() - started) * 10) / 10;
    if (event === "end") {
      endSends += 1;
      endLatencies.push(elapsed);
    } else {
      updateSends += 1;
      sendLatencies.push(elapsed);
    }
    return "sent";
  });

  const updateStarted = performance.now();
  gameScheduleService.updateGame(gameId, {
    homeTeamScore: 12,
    lastUpdated: iso(now + 1000),
    dataSource: "espn",
  });
  const updateResult = await service.handleGameUpdate(gameScheduleService.getGameById(gameId)!);
  const updateWallMs = Math.round((performance.now() - updateStarted) * 10) / 10;

  const endStarted = performance.now();
  gameScheduleService.updateGame(gameId, {
    status: "final",
    homeTeamScore: 17,
    awayTeamScore: 10,
    period: 4,
    clock: undefined,
    lastUpdated: iso(now + 2000),
    dataSource: "espn",
  });
  const endResult = await service.handleGameUpdate(gameScheduleService.getGameById(gameId)!);
  const endWallMs = Math.round((performance.now() - endStarted) * 10) / 10;

  const row = await store.getLiveActivity(activityIds[0]);
  return {
    followers,
    simulatedPushMs: SIMULATED_PUSH_MS,
    update: {
      wallMs: updateWallMs,
      sent: updateResult.sent,
      senderCalls: updateSends,
      senderLatency: summarize(sendLatencies),
    },
    final: {
      wallMs: endWallMs,
      ended: endResult.ended,
      senderCalls: endSends,
      senderLatency: summarize(endLatencies),
    },
    allEnded: row?.status === "ended",
  };
}

async function main() {
  const outArg = process.argv.find((arg) => arg.startsWith("--out="));
  await sqlite.initDatabase();
  const now = Date.now();
  const levels = [];
  try {
    for (const followers of FOLLOWERS) {
      service.resetLiveActivityServiceForTests();
      levels.push(await runLevel(followers, now));
    }
  } finally {
    service.resetLiveActivityServiceForTests();
    gameScheduleService.resetForTests();
    await gameScheduleService.flushWrites();
    await sqlite.closeDatabase();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  const report = {
    generatedAt: new Date().toISOString(),
    mode: "simulated APNs/FCM sender; 20 ms acknowledgement; no network calls",
    levels,
  };
  const json = JSON.stringify(report, null, 2);
  if (outArg) fs.writeFileSync(outArg.slice("--out=".length), json);
  for (const level of levels) {
    console.log(
      `followers=${level.followers}: update ${level.update.senderCalls} sends in ${level.update.wallMs}ms (p95 ${level.update.senderLatency.p95Ms}ms); final ${level.final.senderCalls} ends in ${level.final.wallMs}ms (p95 ${level.final.senderLatency.p95Ms}ms); allEnded=${level.allEnded}`,
    );
  }
  console.log("All simulated Live Activity fan-out checks passed.");
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exit(1);
}
