/**
 * Focused checks for server logic that is easy to break:
 * - live-game following is counted per client, not one shared set;
 * - game-start alerts retry only devices that did not get the alert;
 * - URL allowlists reject look-alike hosts.
 *
 * Run with `npm run test:services`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maction-services-"));
process.env.PUSH_STORE_PATH = path.join(tempDir, "push-store.json");

const now = Date.now();
const tempImports = await import("../server/services/pushStore");
const gameStartAlerts = await import("../server/services/gameStartAlerts");
const liveScore = await import("../server/services/liveScoreService");
const { gameScheduleService } = await import("../server/services/gameScheduleService");
const allowlist = await import("../server/lib/urlAllowlist");

try {
  // -------------------------------------------------------------------------
  // 1. Followers are ref-counted per client.
  // -------------------------------------------------------------------------
  const followGameId = "test-follow-final-1";
  gameScheduleService.cacheGames([
    {
      id: followGameId,
      sportId: "football",
      homeTeamId: "toledo",
      awayTeamId: "ohio",
      homeTeamName: "Toledo",
      awayTeamName: "Ohio",
      status: "final",
      startTime: new Date(now - 60 * 60 * 1000).toISOString(),
      scheduledTime: new Date(now - 60 * 60 * 1000).toISOString(),
    } as never,
  ]);

  assert.equal(liveScore.followGame(followGameId, "client-a"), true);
  assert.equal(liveScore.followGame(followGameId, "client-b"), true);
  assert.equal(liveScore.getGameFollowerCount(followGameId), 2, "two clients should count as two followers");

  liveScore.unfollowGame(followGameId, "client-a");
  assert.equal(
    liveScore.getGameFollowerCount(followGameId),
    1,
    "one client leaving must not stop polling for the other client",
  );
  assert.equal(liveScore.getFollowedGameIds().includes(followGameId), true);

  liveScore.unfollowGame(followGameId, "client-b");
  assert.equal(liveScore.getGameFollowerCount(followGameId), 0);
  assert.equal(liveScore.getFollowedGameIds().includes(followGameId), false);
  console.log("ok - live follow is counted per client");

  // -------------------------------------------------------------------------
  // 2. A failed device stays pending and is retried alone.
  // -------------------------------------------------------------------------
  const toledoSub = tempImports.upsertSubscription({
    platform: "web",
    web: {
      endpoint: "https://push.example.test/toledo",
      keys: { p256dh: "test-p256dh-toledo", auth: "test-auth-toledo" },
    },
    schools: ["toledo"],
  });
  const ohioSub = tempImports.upsertSubscription({
    platform: "web",
    web: {
      endpoint: "https://push.example.test/ohio",
      keys: { p256dh: "test-p256dh-ohio", auth: "test-auth-ohio" },
    },
    schools: ["ohio"],
  });
  assert.ok(toledoSub && ohioSub);

  const retryGameId = "test-alert-retry-1";
  gameScheduleService.cacheGames([
    {
      id: retryGameId,
      sportId: "football",
      homeTeamId: "toledo",
      awayTeamId: "ohio",
      homeTeamName: "Toledo",
      awayTeamName: "Ohio",
      status: "scheduled",
      startTime: new Date(now - 60 * 1000).toISOString(),
      scheduledTime: new Date(now - 60 * 1000).toISOString(),
    } as never,
  ]);

  const attempts: Record<string, number> = {};
  const retrySender: import("../server/services/gameStartAlerts").GameAlertSender = async (sub) => {
    attempts[sub.id] = (attempts[sub.id] ?? 0) + 1;
    if (sub.id === toledoSub.id && attempts[sub.id] === 1) return "failed";
    return "sent";
  };

  const firstPass = await gameStartAlerts.runGameStartAlertCheck(now, retrySender);
  assert.equal(firstPass.games, 1);
  assert.equal(firstPass.sent, 1, "the working device gets the alert on the first pass");
  assert.equal(
    tempImports.wasGameAlertSent(retryGameId),
    false,
    "a game with a failed device is not complete",
  );
  const afterFirst = tempImports.getAlertDelivery(retryGameId);
  assert.equal(afterFirst?.targets[toledoSub.id]?.status, "failed");
  assert.equal(afterFirst?.targets[ohioSub.id]?.status, "sent");
  assert.equal(attempts[ohioSub.id], 1);

  const secondPass = await gameStartAlerts.runGameStartAlertCheck(now, retrySender);
  assert.equal(secondPass.sent, 1, "the failed device gets the alert on the retry");
  assert.equal(tempImports.wasGameAlertSent(retryGameId), true);
  const afterSecond = tempImports.getAlertDelivery(retryGameId);
  assert.equal(afterSecond?.targets[toledoSub.id]?.status, "sent");
  assert.equal(afterSecond?.targets[toledoSub.id]?.attempts, 2);
  assert.equal(afterSecond?.targets[ohioSub.id]?.attempts, 1, "the working device is not sent twice");
  assert.equal(attempts[ohioSub.id], 1);
  console.log("ok - failed alert delivery retries only the failed device");

  // -------------------------------------------------------------------------
  // 3. A skipped device (platform key not ready) also stays pending.
  // -------------------------------------------------------------------------
  const kentSub = tempImports.upsertSubscription({
    platform: "web",
    web: {
      endpoint: "https://push.example.test/kent",
      keys: { p256dh: "test-p256dh-kent", auth: "test-auth-kent" },
    },
    schools: ["kentstate"],
  });
  const bgSub = tempImports.upsertSubscription({
    platform: "web",
    web: {
      endpoint: "https://push.example.test/bg",
      keys: { p256dh: "test-p256dh-bg", auth: "test-auth-bg" },
    },
    schools: ["bowlinggreen"],
  });
  assert.ok(kentSub && bgSub);

  const skippedGameId = "test-alert-skip-1";
  gameScheduleService.cacheGames([
    {
      id: skippedGameId,
      sportId: "mbball",
      homeTeamId: "kentstate",
      awayTeamId: "bowlinggreen",
      homeTeamName: "Kent State",
      awayTeamName: "Bowling Green",
      status: "scheduled",
      startTime: new Date(now - 60 * 1000).toISOString(),
      scheduledTime: new Date(now - 60 * 1000).toISOString(),
    } as never,
  ]);

  let kentCalls = 0;
  let bgCalls = 0;
  const skipSender: import("../server/services/gameStartAlerts").GameAlertSender = async (sub) => {
    if (sub.id === kentSub.id) {
      kentCalls += 1;
      return kentCalls === 1 ? "skipped" : "sent";
    }
    bgCalls += 1;
    return "sent";
  };

  const skipPass1 = await gameStartAlerts.runGameStartAlertCheck(now, skipSender);
  assert.equal(skipPass1.sent, 1);
  assert.equal(
    tempImports.wasGameAlertSent(skippedGameId),
    false,
    "a game with a skipped device is not complete",
  );
  assert.equal(tempImports.getAlertDelivery(skippedGameId)?.targets[kentSub.id]?.status, "skipped");

  const skipPass2 = await gameStartAlerts.runGameStartAlertCheck(now, skipSender);
  assert.equal(skipPass2.sent, 1);
  assert.equal(tempImports.wasGameAlertSent(skippedGameId), true);
  assert.equal(kentCalls, 2);
  assert.equal(bgCalls, 1);
  console.log("ok - skipped alert device retries on the next check");

  // -------------------------------------------------------------------------
  // 4. URL allowlist checks the real host, not a substring.
  // -------------------------------------------------------------------------
  assert.equal(
    allowlist.isAllowedImportUrl("https://getsomemaction.com/standings.aspx?path=football"),
    true,
  );
  assert.equal(allowlist.isAllowedImportUrl("https://evil-getsomemaction.com/standings"), false);
  assert.equal(allowlist.isAllowedImportUrl("https://getsomemaction.com.evil.test/standings"), false);
  assert.equal(allowlist.isAllowedImportUrl("http://127.0.0.1/standings"), false);
  assert.equal(
    allowlist.isAllowedNewsUrl("https://utrockets.com/rss?path=general"),
    true,
  );
  assert.equal(
    allowlist.isAllowedNewsUrl("https://utrockets.com.evil.test/rss"),
    false,
  );
  console.log("ok - URL allowlists reject look-alike hosts");

  console.log("All service checks passed.");
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
