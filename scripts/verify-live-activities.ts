/**
 * Automated checks for 2.1.1 Live Activities / lock-screen scores.
 *
 * Covers shared state contracts, sport-aware period and overtime labels,
 * no-fabricated-scores rules, APNs and FCM payloads, durable Live Activity
 * storage separate from notification subscriptions, start validation, token
 * registration/rotation, score/stale update dedupe, gone-token handling,
 * automatic final/cancel/inactivity ending, user stop, pruning, and native
 * source contract checks for the iOS and Android implementations.
 *
 * No provider network or real APNs/FCM delivery is used. Physical-device push
 * delivery remains a manual check documented in the report.
 * Run with `npm run test:services`.
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Game } from "../shared/schema";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maction-live-activities-"));
process.env.PUSH_STORE_PATH = path.join(tempDir, "push-store.json");
process.env.DATA_DB_PATH = path.join(tempDir, "live-activities.sqlite");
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
const pushStore = await import("../server/services/pushStore");
const liveScore = await import("../server/services/liveScoreService");
const sqlite = await import("../server/lib/sqliteDb");
const pushService = await import("../server/services/pushService");

const iso = (ms: number) => new Date(ms).toISOString();
const isLiveError = (status: number) => (error: unknown) =>
  error instanceof service.LiveActivityError && error.status === status;

function makeGame(id: string, overrides: Partial<Game> = {}): Game {
  const start = overrides.startTime ?? iso(Date.now() - 20 * 60 * 1000);
  return {
    id,
    sportId: "football",
    homeTeamId: "toledo",
    awayTeamId: "ohio",
    homeTeamName: "Toledo",
    awayTeamName: "Ohio",
    homeTeamLogo: "https://example.test/logos/toledo.png",
    awayTeamLogo: "https://example.test/logos/ohio.png",
    status: "live",
    startTime: start,
    scheduledTime: start,
    lastUpdated: iso(Date.now()),
    homeTeamScore: 10,
    awayTeamScore: 8,
    period: 1,
    clock: "14:22",
    dataSource: "espn",
    stale: false,
    ...overrides,
  } as Game;
}

async function run(): Promise<void> {
  // -------------------------------------------------------------------------
  // 1. Shared contract: supported sports and period labels.
  // -------------------------------------------------------------------------
  assert.deepEqual([...shared.LIVE_ACTIVITY_SPORTS], [
    "football",
    "mbball",
    "wbball",
    "baseball",
    "softball",
    "wsoc",
    "wvball",
    "fhockey",
    "wlax",
  ]);
  for (const sport of shared.LIVE_ACTIVITY_SPORTS) {
    assert.equal(shared.isLiveActivitySport(sport), true, sport);
  }
  assert.equal(shared.isLiveActivitySport("wrestling"), false);
  assert.equal(shared.isLiveActivitySport("gym"), false);
  assert.equal(shared.isLiveActivitySport(undefined), false);
  assert.equal(shared.liveActivitySportLabel("mbball"), "Men's Basketball");
  assert.equal(shared.liveActivitySportLabel("wlax"), "Lacrosse");
  assert.equal(shared.liveActivityTeamLogoKey("toledo", "Toledo"), "toledo");
  assert.equal(shared.liveActivityTeamLogoKey(undefined, "UMass"), "massachusetts");
  assert.equal(shared.liveActivityTeamLogoKey("unknown", "Miami (OH)"), "miamioh");
  assert.equal(shared.liveActivityTeamLogoKey(undefined, "Central Michigan"), "centralmichigan");
  assert.equal(shared.liveActivityTeamLogoKey("ohiostate", "Ohio State"), "ohiostate");
  assert.equal(shared.liveActivityTeamLogoKey(undefined, "Evansville"), "evansville");
  assert.equal(shared.liveActivityTeamLogoKey(undefined, "Ball St"), "ballstate");
  assert.equal(shared.liveActivityTeamLogoKey(undefined, "Miami Hurricanes"), "miami");
  assert.equal(shared.liveActivityTeamLogoKey("nowhere", "Nowhere College"), undefined);
  assert.equal(shared.LIVE_ACTIVITY_TEAM_LOGO_KEYS.length, 168);
  assert.ok(shared.LIVE_ACTIVITY_TEAM_LOGO_KEYS.includes("toledo"));
  assert.ok(shared.LIVE_ACTIVITY_TEAM_LOGO_KEYS.includes("michigan"));
  assert.equal(shared.isLiveActivityFinished("final"), true);
  assert.equal(shared.isLiveActivityFinished("cancelled"), true);
  assert.equal(shared.isLiveActivityFinished("postponed"), true);
  assert.equal(shared.isLiveActivityFinished("live"), false);
  assert.equal(shared.isLiveActivityFinished("delayed"), false);
  assert.equal(shared.isLiveActivityFinished("scheduled"), false);

  const fb = makeGame("p-fb", { period: 3, clock: "08:41" });
  let info = shared.liveActivityPeriodInfo(fb);
  assert.equal(info.label, "3rd Quarter");
  assert.equal(info.overtime, false);
  assert.equal(info.clock, "08:41");
  info = shared.liveActivityPeriodInfo({ ...fb, period: 5 });
  assert.equal(info.label, "OT");
  assert.equal(info.overtime, true);
  info = shared.liveActivityPeriodInfo({ ...fb, period: 7 });
  assert.equal(info.label, "3OT");
  assert.equal(info.overtime, true);

  const mbb = makeGame("p-mbb", { sportId: "mbball", period: 1, clock: "18:02" });
  assert.equal(shared.liveActivityPeriodInfo(mbb).label, "1st Half");
  assert.equal(shared.liveActivityPeriodInfo({ ...mbb, period: 2 }).label, "2nd Half");
  assert.equal(shared.liveActivityPeriodInfo({ ...mbb, period: 3 }).label, "OT");
  assert.equal(shared.liveActivityPeriodInfo({ ...mbb, period: 3 }).overtime, true);
  assert.equal(shared.liveActivityPeriodInfo({ ...mbb, period: 4 }).label, "2OT");

  const wbb = makeGame("p-wbb", { sportId: "wbball", period: 4, clock: "0:31" });
  assert.equal(shared.liveActivityPeriodInfo(wbb).label, "4th Quarter");
  assert.equal(shared.liveActivityPeriodInfo({ ...wbb, period: 5 }).overtime, true);
  const wlax = makeGame("p-wlax", { sportId: "wlax", period: 3, clock: "04:12" });
  assert.equal(shared.liveActivityPeriodInfo(wlax).label, "3rd Quarter");
  assert.equal(shared.liveActivityPeriodInfo({ ...wlax, period: 5 }).label, "OT");

  const baseball = makeGame("p-base", {
    sportId: "baseball",
    period: 7,
    clock: undefined,
    periodDetail: "Top",
  });
  assert.equal(shared.liveActivityPeriodInfo(baseball).label, "Top 7th");
  assert.equal(shared.liveActivityPeriodInfo({ ...baseball, periodDetail: "Bot" }).label, "Bottom 7th");
  info = shared.liveActivityPeriodInfo({ ...baseball, period: 8, periodDetail: "Top" });
  assert.equal(info.label, "Top 8th (Extra innings)");
  assert.equal(info.overtime, true);
  const softball = makeGame("p-soft", { sportId: "softball", period: 7, clock: undefined });
  assert.equal(shared.liveActivityPeriodInfo(softball).label, "7th Inning");
  assert.equal(shared.liveActivityPeriodInfo({ ...softball, period: 9 }).label, "9th (Extra innings)");

  const wsoc = makeGame("p-soc", { sportId: "wsoc", period: 1, clock: "32:10" });
  assert.equal(shared.liveActivityPeriodInfo(wsoc).label, "1st Half");
  assert.equal(shared.liveActivityPeriodInfo({ ...wsoc, period: 3 }).label, "OT");
  assert.equal(shared.liveActivityPeriodInfo({ ...wsoc, period: 3 }).overtime, true);
  const fh = makeGame("p-fh", { sportId: "fhockey", period: 2, clock: "07:00" });
  assert.equal(shared.liveActivityPeriodInfo(fh).label, "2nd Half");
  assert.equal(shared.liveActivityPeriodInfo({ ...fh, period: 3 }).overtime, true);
  const vball = makeGame("p-vb", { sportId: "wvball", period: 5, clock: undefined });
  assert.equal(shared.liveActivityPeriodInfo(vball).label, "Set 5");
  assert.equal(shared.liveActivityPeriodInfo(vball).overtime, false);

  assert.equal(shared.liveActivityPeriodInfo({ ...fb, status: "final", period: 5 }).label, "Final");
  assert.equal(shared.liveActivityPeriodInfo({ ...fb, status: "final", period: 5 }).overtime, true);
  assert.equal(shared.liveActivityPeriodInfo({ ...fb, status: "scheduled" }).label, "Scheduled");
  assert.equal(
    shared.liveActivityPeriodInfo({ ...fb, status: "postponed", statusDetail: "Weather" }).label,
    "Weather",
  );
  assert.equal(shared.liveActivityPeriodInfo({ ...fb, status: "cancelled" }).label, "Canceled");
  console.log("ok - supported sports and sport-aware period/clock/overtime labels");

  // -------------------------------------------------------------------------
  // 2. Verified state only: no fabricated scores.
  // -------------------------------------------------------------------------
  const now = Date.now();
  const scheduled = makeGame("state-sched", {
    status: "scheduled",
    homeTeamScore: 0,
    awayTeamScore: 0,
    homeScore: 0,
    awayScore: 0,
    clock: undefined,
    period: undefined,
  });
  const scheduledState = shared.toLiveActivityContentState(scheduled, now);
  assert.equal(scheduledState.awayScore, undefined, "a scheduled game never shows 0-0 as a score");
  assert.equal(scheduledState.homeScore, undefined);
  assert.equal(scheduledState.periodLabel, "Scheduled");
  assert.equal(scheduledState.statusLabel, "Scheduled");
  assert.equal(scheduledState.staleAfterMs, 60 * 60 * 1000);
  assert.equal("awayScore" in scheduledState, false);
  assert.equal(scheduledState.awayLogoKey, "ohio");
  assert.equal(scheduledState.homeLogoKey, "toledo");

  const liveGame = makeGame("state-live", {
    homeTeamScore: 0,
    awayTeamScore: 3,
    period: 2,
    clock: "11:05",
    lastUpdated: iso(now - 5000),
  });
  const liveState = shared.toLiveActivityContentState(liveGame, now);
  assert.equal(liveState.awayScore, 3);
  assert.equal(liveState.homeScore, 0, "a real zero is kept");
  assert.equal(liveState.periodLabel, "2nd Quarter");
  assert.equal(liveState.clock, "11:05");
  assert.equal(liveState.staleAfterMs, 2 * 60 * 1000);
  assert.equal(liveState.updatedAt, now - 5000);
  assert.equal(liveState.statusLabel, "Live");
  assert.equal(liveState.awayLogo, "https://example.test/logos/ohio.png");
  assert.equal(liveState.awayLogoKey, "ohio");
  assert.equal(liveState.homeLogoKey, "toledo");

  const missing = shared.toLiveActivityContentState(
    makeGame("state-missing", {
      homeTeamScore: undefined,
      awayTeamScore: undefined,
      homeScore: undefined,
      awayScore: undefined,
      lastUpdated: "not-a-date",
    }),
    now,
  );
  assert.equal(missing.awayScore, undefined, "a missing score is never replaced with zero");
  assert.equal(missing.homeScore, undefined);
  assert.equal(missing.updatedAt, now, "a bad source time falls back to the build time");
  assert.equal("clock" in shared.toLiveActivityContentState({ ...fb, clock: "0:00" }, now), false);

  const sig = shared.liveActivitySignature(liveState);
  assert.equal(
    shared.liveActivitySignature({ ...liveState, updatedAt: liveState.updatedAt + 5000, source: "other" }),
    sig,
    "a timestamp-only change does not trigger a push",
  );
  assert.notEqual(shared.liveActivitySignature({ ...liveState, homeScore: 7 }), sig);
  assert.notEqual(shared.liveActivitySignature({ ...liveState, clock: "10:00" }), sig);
  assert.notEqual(shared.liveActivitySignature({ ...liveState, stale: true }), sig);
  assert.notEqual(shared.liveActivitySignature({ ...liveState, homeLogoKey: "buffalo" }), sig);
  console.log("ok - verified content state, no fabricated scores and meaningful-change signatures");

  // -------------------------------------------------------------------------
  // 3. APNs and FCM payload contracts.
  // -------------------------------------------------------------------------
  const payloadNow = 1_800_000_000_500;
  const apnsUpdate = shared.buildLiveActivityApnsPayload(liveState, "update", payloadNow);
  const aps = apnsUpdate.aps as Record<string, unknown>;
  assert.equal(aps.event, "update");
  assert.equal(aps.timestamp, 1_800_000_000);
  assert.deepEqual(aps["content-state"], liveState);
  assert.equal(aps["stale-date"], 1_800_000_000 + 120);
  assert.equal("alert" in aps, false);
  assert.equal("dismissal-date" in aps, false);
  const apnsEnd = shared.buildLiveActivityApnsPayload(
    { ...liveState, status: "final", statusLabel: "Final", periodLabel: "Final", homeScore: 17 },
    "end",
    payloadNow,
  );
  const endAps = apnsEnd.aps as Record<string, unknown>;
  assert.equal(endAps.event, "end");
  assert.equal(endAps["dismissal-date"], 1_800_000_000 + 4 * 60 * 60);
  assert.equal((endAps["content-state"] as { status: string }).status, "final");
  const alert = endAps.alert as { title: string; body: string };
  assert.match(alert.title, /Ohio at Toledo — Final/);
  assert.match(alert.body, /Ohio 3, Toledo 17/);

  const fcmUpdate = shared.buildLiveActivityFcmData(liveState, "update", "activity-12345678");
  assert.deepEqual(Object.keys(fcmUpdate).sort(), ["activityId", "event", "mobileMactionType", "state"]);
  assert.equal(fcmUpdate.mobileMactionType, "live_activity");
  assert.equal(fcmUpdate.event, "update");
  assert.equal(fcmUpdate.activityId, "activity-12345678");
  assert.deepEqual(JSON.parse(fcmUpdate.state), liveState);
  const fcmEnd = shared.buildLiveActivityFcmData(
    { ...liveState, status: "final", statusLabel: "Final" },
    "end",
    "activity-12345678",
  );
  assert.equal(fcmEnd.event, "end");
  assert.equal(JSON.parse(fcmEnd.state).status, "final");

  assert.equal(shared.isValidLiveActivityId("activity-12345678"), true);
  assert.equal(shared.isValidLiveActivityId("short"), false);
  assert.equal(shared.isValidLiveActivityId("has space in it"), false);
  assert.equal(shared.isValidLiveActivityId("bad/slash-id-12345"), false);
  assert.equal(shared.MAX_LIVE_ACTIVITIES_PER_DEVICE, 5);
  assert.equal(shared.isLiveActivitySport("football"), true);
  console.log("ok - APNs liveactivity payload, FCM data payload and id validation");

  // Game-specific deep links used by the iOS Lock Screen and Dynamic Island.
  assert.equal(shared.LIVE_ACTIVITY_LINK_SCHEME, "mobilemaction");
  assert.equal(shared.liveActivityGameLink("401234567"), "mobilemaction://games/401234567");
  assert.equal(shared.liveActivityGameLink("  game:abc-1  "), "mobilemaction://games/game%3Aabc-1");
  assert.equal(shared.liveActivityGameLink(""), null);
  const { appPathFromLink } = await import("../client/src/lib/appDeepLink");
  assert.equal(appPathFromLink("mobilemaction://games/401234567"), "/games/401234567");
  assert.equal(appPathFromLink("mobilemaction:///games/401234567"), "/games/401234567");
  assert.equal(appPathFromLink("mobilemaction://app/games/401234567"), "/games/401234567");
  assert.equal(appPathFromLink("mobilemaction://games/game%3Aabc-1"), "/games/game%3Aabc-1");
  assert.equal(appPathFromLink("mobilemaction://evil.example/games/401234567"), null);
  assert.equal(appPathFromLink("mobilemaction://users/1"), null);
  assert.equal(appPathFromLink("javascript:alert(1)"), null);
  console.log("ok - iOS Live Activity game links map to the Game Details path and reject unsafe URLs");

  // -------------------------------------------------------------------------
  // 4. Durable live activity store and service lifecycle.
  // -------------------------------------------------------------------------
  assert.equal(await sqlite.initDatabase(), true, "the test database opens");
  service.resetLiveActivityServiceForTests();
  const calls: Array<{
    activityId: string;
    platform: string;
    event: "update" | "end";
    state: shared.LiveActivityContentState;
  }> = [];
  let senderResult: import("../server/services/pushService").PushSendResult = "sent";
  service.setLiveActivitySenderForTests(async (activity, state, event) => {
    calls.push({
      activityId: activity.activityId,
      platform: activity.platform,
      event,
      state: JSON.parse(JSON.stringify(state)) as shared.LiveActivityContentState,
    });
    return senderResult;
  });

  try {
    const LIVE_ID = "mac-la-live-1";
    const BASEBALL_ID = "mac-la-baseball-1";
    const SCHED_ID = "mac-la-sched-1";
    const FAR_ID = "mac-la-far-1";
    const PAST_ID = "mac-la-past-1";
    const FINAL_ID = "mac-la-final-1";
    const WRESTLE_ID = "mac-la-wrestle-1";
    const CANCEL_ID = "mac-la-cancel-1";
    const IDLE_ID = "mac-la-idle-1";
    const cachedGames: Game[] = [
      makeGame(LIVE_ID),
      makeGame(BASEBALL_ID, {
        sportId: "baseball",
        homeTeamId: "ballstate",
        awayTeamId: "kentstate",
        homeTeamName: "Ball State",
        awayTeamName: "Kent State",
        homeTeamScore: 2,
        awayTeamScore: 1,
        period: 7,
        periodDetail: "Top",
        clock: undefined,
        startTime: iso(now - 90 * 60 * 1000),
      }),
      makeGame(SCHED_ID, {
        sportId: "wbball",
        status: "scheduled",
        startTime: iso(now + 60 * 60 * 1000),
        homeTeamScore: undefined,
        awayTeamScore: undefined,
        period: undefined,
        clock: undefined,
        homeTeamName: "Toledo",
        awayTeamName: "Buffalo",
        homeTeamId: "toledo",
        awayTeamId: "buffalo",
      }),
      makeGame(FAR_ID, {
        status: "scheduled",
        startTime: iso(now + 48 * 60 * 60 * 1000),
        homeTeamScore: undefined,
        awayTeamScore: undefined,
        period: undefined,
        clock: undefined,
      }),
      makeGame(PAST_ID, {
        status: "scheduled",
        startTime: iso(now - 13 * 60 * 60 * 1000),
        homeTeamScore: undefined,
        awayTeamScore: undefined,
        period: undefined,
        clock: undefined,
      }),
      makeGame(FINAL_ID, {
        sportId: "mbball",
        status: "final",
        startTime: iso(now - 3 * 60 * 60 * 1000),
        homeTeamScore: 70,
        awayTeamScore: 65,
        period: 2,
        clock: undefined,
        lastUpdated: iso(now - 60 * 60 * 1000),
      }),
      makeGame(WRESTLE_ID, {
        sportId: "wrestling",
        status: "scheduled",
        startTime: iso(now + 30 * 60 * 1000),
        homeTeamScore: undefined,
        awayTeamScore: undefined,
        period: undefined,
        clock: undefined,
      }),
      makeGame(CANCEL_ID, {
        sportId: "wsoc",
        status: "scheduled",
        startTime: iso(now + 30 * 60 * 1000),
        homeTeamScore: undefined,
        awayTeamScore: undefined,
        period: undefined,
        clock: undefined,
        homeTeamName: "Buffalo",
        awayTeamName: "Akron",
        homeTeamId: "buffalo",
        awayTeamId: "akron",
      }),
      makeGame(IDLE_ID, {
        sportId: "mbball",
        homeTeamId: "ohio",
        awayTeamId: "miamioh",
        homeTeamName: "Ohio",
        awayTeamName: "Miami (OH)",
        homeTeamScore: 0,
        awayTeamScore: 0,
        period: 1,
        clock: "20:00",
        startTime: iso(now - 10 * 60 * 1000),
      }),
    ];
    gameScheduleService.resetForTests();
    gameScheduleService.cacheGames(cachedGames as never[]);

    await assert.rejects(
      service.startLiveActivity({ platform: "ios", gameId: LIVE_ID, activityId: "short" }),
      isLiveError(400),
    );
    await assert.rejects(
      service.startLiveActivity({ platform: "web" as never, gameId: LIVE_ID, activityId: "activity-web-1234" }),
      isLiveError(400),
    );
    await assert.rejects(
      service.startLiveActivity({ platform: "ios", gameId: "missing-game", activityId: "activity-missing-1" }),
      isLiveError(404),
    );
    await assert.rejects(
      service.startLiveActivity({ platform: "ios", gameId: WRESTLE_ID, activityId: "activity-wrestle-1" }),
      isLiveError(422),
    );
    await assert.rejects(
      service.startLiveActivity({ platform: "ios", gameId: FINAL_ID, activityId: "activity-final-xx" }),
      isLiveError(409),
    );
    await assert.rejects(
      service.startLiveActivity({ platform: "ios", gameId: FAR_ID, activityId: "activity-far-1234" }),
      isLiveError(409),
    );
    await assert.rejects(
      service.startLiveActivity({ platform: "ios", gameId: PAST_ID, activityId: "activity-past-123" }),
      isLiveError(409),
    );

    const IOS_ID = "activity-ios-0001";
    const started = await service.startLiveActivity({ platform: "ios", gameId: LIVE_ID, activityId: IOS_ID });
    assert.equal(started.ok, true);
    assert.equal(started.activityId, IOS_ID);
    assert.equal(started.pushConfigured, false, "no APNs credentials in the test environment");
    assert.equal(started.state.awayTeam, "Ohio");
    assert.equal(started.state.homeTeam, "Toledo");
    assert.equal(started.state.awayScore, 8);
    assert.equal(started.state.homeScore, 10);
    assert.equal(started.state.periodLabel, "1st Quarter");
    assert.equal(started.state.clock, "14:22");
    assert.equal(started.state.awayLogo, "https://example.test/logos/ohio.png");
    assert.equal(started.state.stale, false);

    const idempotent = await service.startLiveActivity({ platform: "ios", gameId: LIVE_ID, activityId: IOS_ID });
    assert.equal(idempotent.activityId, IOS_ID);
    assert.equal(calls.length, 0, "starting an activity does not send a push until a token exists");
    await assert.rejects(
      service.startLiveActivity({ platform: "ios", gameId: BASEBALL_ID, activityId: IOS_ID }),
      isLiveError(409),
    );

    await assert.rejects(service.registerLiveActivityToken(IOS_ID, "too-short"), isLiveError(400));
    const iosToken = "a".repeat(64);
    const registered = await service.registerLiveActivityToken(IOS_ID, iosToken);
    assert.equal(registered.result, "sent");
    assert.equal(registered.tokenSaved, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].event, "update");
    assert.equal(calls[0].platform, "ios");
    assert.equal(calls[0].activityId, IOS_ID);
    assert.equal(calls[0].state.homeScore, 10);

    const rowAfterToken = await store.getLiveActivity(IOS_ID);
    assert.ok(rowAfterToken);
    assert.equal(
      rowAfterToken.activitySecretHash,
      null,
      "a legacy start without a secret keeps the activity-id-only compatibility path",
    );

    assert.equal(rowAfterToken.pushToken, iosToken);
    assert.equal(rowAfterToken.status, "active");
    assert.equal(
      await pushStore.getSubscription("ios", iosToken),
      null,
      "a Live Activity token is never saved as a notification subscription",
    );
    const activityTokenRows = await sqlite.dbGet<{ count: number }>(
      "SELECT COUNT(*) AS count FROM live_activities WHERE push_token = ?",
      [iosToken],
    );
    assert.equal(Number(activityTokenRows?.count ?? 0), 1);
    const subscriptionTokenRows = await sqlite.dbGet<{ count: number }>(
      "SELECT COUNT(*) AS count FROM push_subscriptions WHERE record LIKE ?",
      [`%${iosToken}%`],
    );
    assert.equal(Number(subscriptionTokenRows?.count ?? 0), 0);
    console.log("ok - start validation, state, separate token storage and initial token push");

    // Repeated unchanged state sends no redundant push.
    calls.length = 0;
    await service.handleGameUpdate(gameScheduleService.getGameById(LIVE_ID)!);
    assert.equal(calls.length, 0, "an unchanged scoreboard poll sends nothing");

    // Real score change pushes once, then deduplicates.
    gameScheduleService.updateGame(LIVE_ID, {
      homeTeamScore: 12,
      lastUpdated: iso(now + 1000),
      dataSource: "espn",
    });
    const changed = gameScheduleService.getGameById(LIVE_ID)!;
    await service.handleGameUpdate(changed);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].event, "update");
    assert.equal(calls[0].state.homeScore, 12);
    assert.equal(calls[0].state.awayScore, 8);
    await service.handleGameUpdate(gameScheduleService.getGameById(LIVE_ID)!);
    assert.equal(calls.length, 1, "a duplicate board update does not send twice");

    // Stale indicator and recovery are meaningful changes.
    gameScheduleService.updateGame(LIVE_ID, { stale: true });
    await service.handleGameUpdate(gameScheduleService.getGameById(LIVE_ID)!);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].state.stale, true, "a stale feed sends the stale indicator");
    gameScheduleService.updateGame(LIVE_ID, {
      stale: false,
      homeTeamScore: 14,
      lastUpdated: iso(now + 3000),
      dataSource: "espn",
    });
    await service.handleGameUpdate(gameScheduleService.getGameById(LIVE_ID)!);
    assert.equal(calls.length, 3);
    assert.equal(calls[2].state.stale, false);
    assert.equal(calls[2].state.homeScore, 14);

    // Token rotation: the new ActivityKit token replaces the old one.
    const rotatedToken = "b".repeat(64);
    const rotated = await service.registerLiveActivityToken(IOS_ID, rotatedToken);
    assert.equal(rotated.tokenSaved, true);
    const rowAfterRotate = await store.getLiveActivity(IOS_ID);
    assert.equal(rowAfterRotate?.pushToken, rotatedToken);
    assert.notEqual(rowAfterRotate?.pushToken, iosToken);
    assert.equal(calls[calls.length - 1].event, "update");

    // A gone token is cleared without ending the game row.
    calls.length = 0;
    senderResult = "gone";
    gameScheduleService.updateGame(LIVE_ID, {
      homeTeamScore: 17,
      lastUpdated: iso(now + 4000),
      dataSource: "espn",
    });
    await service.handleGameUpdate(gameScheduleService.getGameById(LIVE_ID)!);
    assert.equal(calls.length, 1);
    const rowAfterGone = await store.getLiveActivity(IOS_ID);
    assert.equal(rowAfterGone?.pushToken, null, "a gone Live Activity token is dropped");
    assert.equal(rowAfterGone?.status, "active", "the game can still be followed after a token is reissued");

    // Re-register, then the verified final result ends the activity automatically.
    senderResult = "sent";
    calls.length = 0;
    await service.registerLiveActivityToken(IOS_ID, "c".repeat(64));
    calls.length = 0;
    gameScheduleService.updateGame(LIVE_ID, {
      status: "final",
      homeTeamScore: 24,
      awayTeamScore: 17,
      period: 4,
      clock: undefined,
      stale: false,
      dataSource: "espn",
      lastUpdated: iso(now + 5000),
    });
    await service.handleGameUpdate(gameScheduleService.getGameById(LIVE_ID)!);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].event, "end");
    assert.equal(calls[0].state.status, "final");
    assert.equal(calls[0].state.statusLabel, "Final");
    assert.equal(calls[0].state.periodLabel, "Final");
    assert.equal(calls[0].state.homeScore, 24);
    assert.equal(calls[0].state.awayScore, 17);
    const endedRow = await store.getLiveActivity(IOS_ID);
    assert.equal(endedRow?.status, "ended");
    assert.equal(endedRow?.endReason, "final");
    assert.equal(endedRow?.pushToken, null, "the token is cleared when the activity ends");
    assert.ok(endedRow?.endedAt);
    assert.equal((await store.listLiveActivitiesForGame(LIVE_ID, ["active", "ending"])).length, 0);
    const publicStatus = await service.getLiveActivityStatus(IOS_ID);
    assert.equal(publicStatus?.status, "ended");
    assert.equal("pushToken" in (publicStatus ?? {}), false, "public status never exposes a token");
    calls.length = 0;
    await service.handleGameUpdate(gameScheduleService.getGameById(LIVE_ID)!);
    assert.equal(calls.length, 0, "an ended activity never sends another update");
    assert.equal((await service.stopLiveActivity(IOS_ID)).alreadyEnded, true);
    await assert.rejects(service.registerLiveActivityToken(IOS_ID, "d".repeat(64)), isLiveError(409));
    console.log("ok - score/stale updates, dedupe, token rotation, gone token and automatic final end");

    // Android fallback lifecycle and user stop.
    const ANDROID_ID = "activity-and-0002";
    calls.length = 0;
    const androidStarted = await service.startLiveActivity({
      platform: "android",
      gameId: BASEBALL_ID,
      activityId: ANDROID_ID,
    });
    assert.equal(androidStarted.state.periodLabel, "Top 7th");
    assert.equal(androidStarted.state.homeTeam, "Ball State");
    assert.equal(androidStarted.state.awayTeam, "Kent State");
    assert.equal(androidStarted.state.homeScore, 2);
    assert.equal(androidStarted.state.awayScore, 1);
    const androidToken = "e".repeat(64);
    await service.registerLiveActivityToken(ANDROID_ID, androidToken);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].platform, "android");
    gameScheduleService.updateGame(BASEBALL_ID, {
      homeTeamScore: 3,
      lastUpdated: iso(now + 1000),
      dataSource: "espn",
    });
    await service.handleGameUpdate(gameScheduleService.getGameById(BASEBALL_ID)!);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].state.homeScore, 3);
    assert.equal(calls[1].state.periodLabel, "Top 7th");
    const androidRow = await store.getLiveActivity(ANDROID_ID);
    assert.equal(androidRow?.platform, "android");
    assert.equal(androidRow?.pushToken, androidToken);
    const stopped = await service.stopLiveActivity(ANDROID_ID);
    assert.equal(stopped.alreadyEnded, false);
    const stoppedRow = await store.getLiveActivity(ANDROID_ID);
    assert.equal(stoppedRow?.status, "ended");
    assert.equal(stoppedRow?.endReason, "user");
    assert.equal(stoppedRow?.pushToken, null);
    calls.length = 0;
    gameScheduleService.updateGame(BASEBALL_ID, {
      homeTeamScore: 4,
      lastUpdated: iso(now + 2000),
      dataSource: "espn",
    });
    await service.handleGameUpdate(gameScheduleService.getGameById(BASEBALL_ID)!);
    assert.equal(
      calls.filter((call) => call.activityId === ANDROID_ID).length,
      0,
      "a stopped activity receives no further updates",
    );
    console.log("ok - Android activity lifecycle, user stop and no updates after stop");

    // Automatic end on cancellation.
    const CANCEL_ID_ACTIVITY = "activity-cancel-0003";
    calls.length = 0;
    await service.startLiveActivity({ platform: "ios", gameId: CANCEL_ID, activityId: CANCEL_ID_ACTIVITY });
    await service.registerLiveActivityToken(CANCEL_ID_ACTIVITY, "f".repeat(64));
    calls.length = 0;
    gameScheduleService.updateGame(CANCEL_ID, {
      status: "cancelled",
      statusDetail: "Canceled due to weather",
      dataSource: "espn",
      lastUpdated: iso(now + 3000),
    });
    await service.handleGameUpdate(gameScheduleService.getGameById(CANCEL_ID)!);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].event, "end");
    assert.equal(calls[0].state.status, "cancelled");
    assert.equal(calls[0].state.statusLabel, "Canceled due to weather");
    const cancelRow = await store.getLiveActivity(CANCEL_ID_ACTIVITY);
    assert.equal(cancelRow?.status, "ended");
    assert.equal(cancelRow?.endReason, "cancelled");
    assert.equal(cancelRow?.pushToken, null);
    console.log("ok - cancellation ends the activity automatically");

    // Inactivity timeout ends an activity that has had no meaningful change.
    const IDLE_ID_ACTIVITY = "activity-idle-0004";
    calls.length = 0;
    await service.startLiveActivity({ platform: "ios", gameId: IDLE_ID, activityId: IDLE_ID_ACTIVITY });
    await service.registerLiveActivityToken(IDLE_ID_ACTIVITY, "1".repeat(64));
    calls.length = 0;
    const old = Date.now() - shared.LIVE_ACTIVITY_IDLE_END_MS - 60_000;
    await store.updateLiveActivity(IDLE_ID_ACTIVITY, {
      updatedAt: iso(old),
    });
    const maintenance = await service.runLiveActivityMaintenance();
    assert.ok(maintenance.ended >= 1);
    const idleRow = await store.getLiveActivity(IDLE_ID_ACTIVITY);
    assert.equal(idleRow?.status, "ended");
    assert.equal(idleRow?.endReason, "inactive");
    assert.equal(idleRow?.pushToken, null);
    assert.ok(calls.some((call) => call.activityId === IDLE_ID_ACTIVITY && call.event === "end"));
    console.log("ok - inactivity timeout ends an unchanged Live Activity");

    // Installation-scoped credential: a new client sends a secret on start,
    // the server stores only its hash, and other callers cannot read, retoken
    // or stop the activity with the activity id alone.
    const SECRET_ID = "activity-secret-0005";
    const SECRET = "S".repeat(43);
    const secretStart = await service.startLiveActivity({
      platform: "ios",
      gameId: IDLE_ID,
      activityId: SECRET_ID,
      activitySecret: SECRET,
    });
    assert.equal(secretStart.ok, true);
    const secretRow = await store.getLiveActivity(SECRET_ID);
    assert.ok(secretRow?.activitySecretHash);
    assert.equal(secretRow.activitySecretHash.length, 64);
    assert.notEqual(secretRow.activitySecretHash, SECRET);
    assert.equal(
      JSON.stringify(await sqlite.dbGet("SELECT * FROM live_activities WHERE activity_id = ?", [SECRET_ID])).includes(SECRET),
      false,
      "the raw activity secret is never stored in SQLite",
    );
    await assert.rejects(
      service.startLiveActivity({ platform: "ios", gameId: IDLE_ID, activityId: SECRET_ID, activitySecret: "bad" }),
      isLiveError(400),
    );
    await assert.rejects(
      service.startLiveActivity({ platform: "ios", gameId: IDLE_ID, activityId: SECRET_ID, activitySecret: "X".repeat(43) }),
      isLiveError(403),
    );
    await assert.rejects(service.registerLiveActivityToken(SECRET_ID, "9".repeat(64)), isLiveError(403));
    await assert.rejects(
      service.registerLiveActivityToken(SECRET_ID, "9".repeat(64), "X".repeat(43)),
      isLiveError(403),
    );
    await assert.rejects(service.getLiveActivityStatus(SECRET_ID), isLiveError(403));
    await assert.rejects(service.getLiveActivityStatus(SECRET_ID, "X".repeat(43)), isLiveError(403));
    await assert.rejects(service.stopLiveActivity(SECRET_ID), isLiveError(403));
    await assert.rejects(service.stopLiveActivity(SECRET_ID, "X".repeat(43)), isLiveError(403));
    const secretIdempotent = await service.startLiveActivity({
      platform: "ios",
      gameId: IDLE_ID,
      activityId: SECRET_ID,
      activitySecret: SECRET,
    });
    assert.equal(secretIdempotent.activityId, SECRET_ID);
    const secretToken = await service.registerLiveActivityToken(SECRET_ID, "9".repeat(64), SECRET);
    assert.equal(secretToken.tokenSaved, true);
    const secretStatus = await service.getLiveActivityStatus(SECRET_ID, SECRET);
    assert.equal(secretStatus?.status, "active");
    assert.equal("pushToken" in (secretStatus ?? {}), false);
    assert.equal("activitySecretHash" in (secretStatus ?? {}), false);
    const secretStop = await service.stopLiveActivity(SECRET_ID, SECRET);
    assert.equal(secretStop.alreadyEnded, false);
    assert.equal((await store.getLiveActivity(SECRET_ID))?.status, "ended");
    console.log("ok - activity-scoped credential protects status, token and stop while legacy rows stay compatible");

    // A tokenless row from a start call that never finished registering (for
    // example a network timeout or failed native start) is cleaned up.
    const ORPHAN_ID = "activity-orphan-0006";
    const baseballGame = gameScheduleService.getGameById(BASEBALL_ID)!;
    const orphanState = shared.toLiveActivityContentState(baseballGame, now);
    await store.createLiveActivity({
      activityId: ORPHAN_ID,
      platform: "ios",
      gameId: BASEBALL_ID,
      state: orphanState,
      lastSignature: shared.liveActivitySignature(orphanState),
      startedAt: iso(now - 31 * 60 * 1000),
    });
    await service.runLiveActivityMaintenance();
    const orphanRow = await store.getLiveActivity(ORPHAN_ID);
    assert.equal(orphanRow?.status, "ended");
    assert.equal(orphanRow?.endReason, "orphaned");
    assert.equal(orphanRow?.pushToken, null);
    console.log("ok - tokenless orphaned activities are cleaned up by maintenance");

    // Aggregate diagnostics stay sanitized and counters reflect real work.
    const stats = await store.getLiveActivityStats();
    assert.ok(stats.endedLast24h >= 1);
    assert.ok(stats.totalPushAttempts >= 1);
    const counters = service.getLiveActivityCounters();
    assert.ok(counters.starts >= 1);
    assert.ok(counters.startFailures >= 1);
    assert.ok(counters.tokenFailures >= 1);
    assert.ok(counters.updatesSent >= 1);
    assert.ok(counters.endsSent >= 1);
    console.log("ok - operational counters and aggregate stats are available without ids or tokens");

    // CORS regression checks: the /api allowlist must echo only the two
    // Capacitor origins (or configured origins), allow the Live Activity
    // credential header on preflight, and let authenticated token, status and
    // stop requests through from both Capacitor app origins.
    const { CAPACITOR_ORIGINS, createApiCors, resolveAllowedOrigins } = await import(
      "../server/lib/cors"
    );
    assert.deepEqual([...CAPACITOR_ORIGINS], ["capacitor://localhost", "https://localhost"]);
    assert.deepEqual(resolveAllowedOrigins(""), ["capacitor://localhost", "https://localhost"]);
    assert.deepEqual(resolveAllowedOrigins("https://app.example.com, https://app.example.com"), [
      "https://app.example.com",
      "capacitor://localhost",
      "https://localhost",
    ]);
    assert.equal(
      resolveAllowedOrigins("https://app.example.com").includes("https://evil.example.com"),
      false,
      "unlisted origins stay out of the allowlist",
    );

    const express = (await import("express")).default;
    const liveActivitiesRoutes = (await import("../server/routes/liveActivities")).default;
    const api = express();
    api.use(express.json());
    api.use(createApiCors(resolveAllowedOrigins("")));
    api.use("/api/live-activities", liveActivitiesRoutes);
    const httpServer = await new Promise<import("node:http").Server>((resolve) => {
      const listening = api.listen(0, "127.0.0.1");
      listening.once("listening", () => resolve(listening));
    });
    try {
      const address = httpServer.address();
      const port = typeof address === "object" && address ? address.port : 0;
      const base = `http://127.0.0.1:${port}`;
      const preflight = (origin: string) =>
        fetch(`${base}/api/live-activities/activity-http-preflight/token`, {
          method: "OPTIONS",
          headers: {
            Origin: origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": `${shared.LIVE_ACTIVITY_SECRET_HEADER}, content-type`,
          },
        });

      for (const origin of ["capacitor://localhost", "https://localhost"]) {
        const response = await preflight(origin);
        assert.equal(response.status, 204, `OPTIONS preflight from ${origin}`);
        assert.equal(response.headers.get("access-control-allow-origin"), origin);
        assert.equal(response.headers.get("access-control-allow-credentials"), "true");
        assert.match(response.headers.get("access-control-allow-methods") ?? "", /\bPOST\b/);
        const allowedHeaders = (response.headers.get("access-control-allow-headers") ?? "")
          .toLowerCase()
          .split(",")
          .map((header) => header.trim());
        assert.ok(
          allowedHeaders.includes(shared.LIVE_ACTIVITY_SECRET_HEADER),
          `Access-Control-Allow-Headers includes ${shared.LIVE_ACTIVITY_SECRET_HEADER} for ${origin}`,
        );
        assert.ok(allowedHeaders.includes("content-type"));
        assert.ok(allowedHeaders.includes("authorization"));
        assert.match(response.headers.get("vary") ?? "", /origin/i);
        assert.equal(response.headers.get("access-control-max-age"), "86400");
        await response.text();
      }

      const blockedPreflight = await preflight("https://evil.example.com");
      assert.equal(blockedPreflight.status, 403);
      assert.equal(blockedPreflight.headers.get("access-control-allow-origin"), null);
      await blockedPreflight.text();

      const origins = ["capacitor://localhost", "https://localhost"];
      for (let index = 0; index < origins.length; index += 1) {
        const origin = origins[index];
        const activityId = `activity-http-000${index + 7}`;
        const secret = (index === 0 ? "H" : "J").repeat(43);
        await service.startLiveActivity({
          platform: "ios",
          gameId: IDLE_ID,
          activityId,
          activitySecret: secret,
        });

        const token = (index === 0 ? "4" : "5").repeat(64);
        const tokenResponse = await fetch(`${base}/api/live-activities/${activityId}/token`, {
          method: "POST",
          headers: {
            Origin: origin,
            "Content-Type": "application/json",
            [shared.LIVE_ACTIVITY_SECRET_HEADER]: secret,
          },
          body: JSON.stringify({ token }),
        });
        assert.equal(tokenResponse.status, 200, `authenticated token registration from ${origin}`);
        assert.equal(tokenResponse.headers.get("access-control-allow-origin"), origin);
        const tokenBody = (await tokenResponse.json()) as { ok?: boolean; tokenSaved?: boolean };
        assert.equal(tokenBody.ok, true);
        assert.equal(tokenBody.tokenSaved, true);
        assert.equal((await store.getLiveActivity(activityId))?.pushToken, token);
        assert.equal((await store.getLiveActivity(activityId))?.activitySecretHash?.length, 64);

        // Missing or wrong credentials get a readable 403 with CORS intact.
        const unauthorizedHeaders = [
          { Origin: origin },
          { Origin: origin, [shared.LIVE_ACTIVITY_SECRET_HEADER]: "W".repeat(43) },
        ];
        for (const headers of unauthorizedHeaders) {
          const denied = await fetch(`${base}/api/live-activities/${activityId}`, { headers });
          assert.equal(denied.status, 403, `credential check on status from ${origin}`);
          assert.equal(denied.headers.get("access-control-allow-origin"), origin);
          await denied.text();
        }

        const statusResponse = await fetch(`${base}/api/live-activities/${activityId}`, {
          headers: { Origin: origin, [shared.LIVE_ACTIVITY_SECRET_HEADER]: secret },
        });
        assert.equal(statusResponse.status, 200, `authenticated status from ${origin}`);
        assert.equal(statusResponse.headers.get("access-control-allow-origin"), origin);
        const statusBody = (await statusResponse.json()) as Record<string, unknown>;
        assert.equal(statusBody.ok, true);
        assert.equal(statusBody.activityId, activityId);
        assert.equal(statusBody.status, "active");
        assert.equal("pushToken" in statusBody, false);
        assert.equal("activitySecretHash" in statusBody, false);
        assert.equal(JSON.stringify(statusBody).includes(secret), false);

        if (index === 0) {
          // An unlisted browser origin gets no CORS permission to read a reply.
          const evil = await fetch(`${base}/api/live-activities/${activityId}`, {
            headers: {
              Origin: "https://evil.example.com",
              [shared.LIVE_ACTIVITY_SECRET_HEADER]: secret,
            },
          });
          assert.equal(evil.status, 200);
          assert.equal(evil.headers.get("access-control-allow-origin"), null);
          await evil.text();
        }

        const stopResponse =
          index === 0
            ? await fetch(`${base}/api/live-activities/${activityId}`, {
                method: "DELETE",
                headers: { Origin: origin, [shared.LIVE_ACTIVITY_SECRET_HEADER]: secret },
              })
            : await fetch(`${base}/api/live-activities/${activityId}/stop`, {
                method: "POST",
                headers: { Origin: origin, [shared.LIVE_ACTIVITY_SECRET_HEADER]: secret },
              });
        assert.equal(stopResponse.status, 200, `authenticated stop from ${origin}`);
        assert.equal(stopResponse.headers.get("access-control-allow-origin"), origin);
        const stopBody = (await stopResponse.json()) as { ok?: boolean; alreadyEnded?: boolean };
        assert.equal(stopBody.ok, true);
        assert.equal(stopBody.alreadyEnded, false);
        assert.equal((await store.getLiveActivity(activityId))?.status, "ended");
      }
      console.log(
        "ok - CORS preflight and authenticated Live Activity token, status and stop work from both Capacitor origins while other origins stay blocked",
      );
    } finally {
      await new Promise<void>((resolve, reject) => {
        httpServer.close((error) => (error ? reject(error) : resolve()));
      });
    }

    // Old ended rows are pruned after the retention window.
    await store.updateLiveActivity(ANDROID_ID, {
      endedAt: iso(Date.now() - 25 * 60 * 60 * 1000),
      updatedAt: iso(Date.now() - 25 * 60 * 60 * 1000),
    });
    const pruned = await store.pruneLiveActivities(Date.now());
    assert.ok(pruned >= 1);
    assert.equal(await store.getLiveActivity(ANDROID_ID), null);
    const recentEnded = await store.getLiveActivity(IOS_ID);
    assert.ok(recentEnded, "recently ended rows stay briefly for launch reconciliation");
    console.log("ok - ended row retention and pruning");

    // SQLite table separation.
    const activityCount = await sqlite.dbGet<{ count: number }>(
      "SELECT COUNT(*) AS count FROM live_activities",
    );
    assert.ok(Number(activityCount?.count ?? 0) >= 1);
    const subscriptionCount = await sqlite.dbGet<{ count: number }>(
      "SELECT COUNT(*) AS count FROM push_subscriptions",
    );
    assert.equal(Number(subscriptionCount?.count ?? 0), 0, "no test activity touched push_subscriptions");
  } finally {
    service.setLiveActivitySenderForTests(null);
    service.resetLiveActivityServiceForTests();
    liveScore.resetBoardWatchForTests();
    gameScheduleService.resetForTests();
    await gameScheduleService.flushWrites();
    await sqlite.closeDatabase();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  // -------------------------------------------------------------------------
  // 5. Native/source contracts that must stay aligned with shared state.
  // -------------------------------------------------------------------------
  const read = (relative: string) => fs.readFileSync(path.join(process.cwd(), relative), "utf8");
  const swiftAttributes = read("ios/App/Shared/LiveActivityAttributes.swift");
  const contentStateFields = [
    "gameId",
    "sportId",
    "sportLabel",
    "awayTeam",
    "homeTeam",
    "awayLogo",
    "homeLogo",
    "awayLogoKey",
    "homeLogoKey",
    "awayScore",
    "homeScore",
    "status",
    "statusLabel",
    "periodLabel",
    "clock",
    "overtime",
    "situation",
    "stale",
    "updatedAt",
    "staleAfterMs",
    "source",
  ];
  for (const field of contentStateFields) {
    assert.match(
      swiftAttributes,
      new RegExp(`public var ${field}:`),
      `iOS ContentState declares ${field}`,
    );
  }
  assert.match(swiftAttributes, /@available\(iOS 16\.2, \*\)\s*public struct LiveActivityAttributes: ActivityAttributes/);
  assert.match(swiftAttributes, /var isStaleNow: Bool/);

  const swiftPlugin = read("ios/App/App/LiveActivityPlugin.swift");
  assert.match(swiftPlugin, /jsName = "LiveActivity"/);
  assert.match(swiftPlugin, /pushType: \.token/);
  assert.match(swiftPlugin, /pushTokenUpdates/);
  assert.match(swiftPlugin, /notifyListeners\("token"/);
  assert.match(swiftPlugin, /if let current = activity\.pushToken/, "the current token is sent on launch or reattach");
  assert.match(swiftPlugin, /item\["pushToken"\] = token/, "getActive returns the current push token");
  assert.match(swiftPlugin, /ActivityAuthorizationInfo\(\)\.areActivitiesEnabled/);
  for (const method of [
    "isSupported",
    "start",
    "update",
    "end",
    "endAll",
    "getActive",
    "consumePendingLink",
    "getPendingLink",
  ]) {
    assert.match(swiftPlugin, new RegExp(`CAPPluginMethod\\(name: "${method}"`));
  }
  assert.match(swiftPlugin, /static func handleOpenURL/, "the iOS plugin parses incoming deep links");
  assert.match(swiftPlugin, /notifyListeners\("liveActivityLink"/, "warm links are emitted to JavaScript");
  assert.match(swiftPlugin, /func consumePendingLink/, "cold-start links are consumed on launch");
  assert.match(swiftPlugin, /mobilemaction/, "the plugin accepts the Live Activity URL scheme");
  assert.match(swiftPlugin, /allowedLinkRoots/, "deep link paths stay on known app routes");
  const bridge = read("ios/App/App/CapacitorView.swift");
  assert.match(
    bridge,
    /registerPluginInstance\(SecurityChecksPlugin\(\)\)/,
    "SecurityChecksPlugin stays registered",
  );
  assert.match(
    bridge,
    /registerPluginInstance\(LiveActivityPlugin\(\)\)/,
    "LiveActivityPlugin is registered for the JavaScript bridge",
  );
  const widget = read("ios/App/LiveActivityWidget/LiveActivityWidget.swift");
  assert.match(widget, /ActivityConfiguration\(for: LiveActivityAttributes\.self\)/);
  assert.match(widget, /DynamicIsland/);
  assert.doesNotMatch(widget, /AsyncImage/, "Live Activities cannot load remote images");
  assert.match(widget, /UIImage\(named: assetName\)/);
  assert.match(widget, /teamlogolock/);
  assert.match(widget, /teamlogoisland/);
  assert.match(widget, /logoKey: context\.state\.awayLogoKey/);
  assert.match(widget, /logoKey: context\.state\.homeLogoKey/);
  assert.match(widget, /Score feed interrupted/);
  assert.match(widget, /Follow Live/);
  assert.match(widget, /\.overtime\b/);
  assert.match(widget, /state\.clock\b/);
  assert.match(
    widget,
    /\.widgetURL\(gameDeepLinkURL\(for: context\.state\)\)/,
    "Lock Screen and Dynamic Island open the game-specific deep link",
  );
  assert.equal(
    (widget.match(/\.widgetURL\(/g) ?? []).length >= 2,
    true,
    "both the Lock Screen scoreboard and the Dynamic Island set a widget URL",
  );
  assert.match(widget, /mobilemaction:\/\/games\//, "the widget opens the game deep link scheme");
  const appSwift = read("ios/App/App/App.swift");
  assert.match(
    appSwift,
    /LiveActivityPlugin\.handleOpenURL\(url\)/,
    "incoming deep links are routed to the Live Activity plugin",
  );
  assert.match(appSwift, /SceneDelegateProxy\.shared\.handle\(openURL: url\)/);
  const appPlist = read("ios/App/App/Info.plist");
  assert.match(appPlist, /<key>NSSupportsLiveActivities<\/key>\s*<true\/>/);
  assert.match(appPlist, /<key>NSSupportsLiveActivitiesFrequentUpdates<\/key>\s*<true\/>/);
  assert.match(appPlist, /<key>CFBundleURLTypes<\/key>/);
  assert.match(
    appPlist,
    /<key>CFBundleURLSchemes<\/key>\s*<array>\s*<string>mobilemaction<\/string>\s*<\/array>/,
    "the app registers the Live Activity URL scheme",
  );
  const widgetPlist = read("ios/App/LiveActivityWidget/Info.plist");
  assert.match(widgetPlist, /com\.apple\.widgetkit-extension/);
  assert.match(widgetPlist, /<string>2\.2\.0<\/string>/);
  assert.match(widgetPlist, /\$\(CURRENT_PROJECT_VERSION\)/);
  const pbx = read("ios/App/App.xcodeproj/project.pbxproj");
  assert.match(pbx, /LiveActivityWidgetExtension/);
  assert.match(pbx, /PRODUCT_BUNDLE_IDENTIFIER = "CSC-POD\.MAC-APP-Like-ESPN\.LiveActivityWidget";/);
  assert.match(pbx, /LiveActivityPlugin\.swift in Sources/);
  assert.match(pbx, /LiveActivityAttributes\.swift in Sources/);
  assert.match(pbx, /Assets\.xcassets in Resources/);
  assert.equal((pbx.match(/Embed Foundation Extensions/g) ?? []).length >= 2, true);
  for (const key of shared.LIVE_ACTIVITY_TEAM_LOGO_KEYS) {
    for (const prefix of ["teamlogolock", "teamlogoisland"]) {
      const dir = path.join(
        process.cwd(),
        "ios/App/LiveActivityWidget/Assets.xcassets",
        `${prefix}_${key}.imageset`,
      );
      for (const file of ["Contents.json", "logo@1x.png", "logo@2x.png", "logo@3x.png"]) {
        assert.equal(fs.existsSync(path.join(dir, file)), true, `${prefix}-${key} has ${file}`);
      }
    }
  }
  console.log("ok - widget bundles a local logo for every team in the local logo library");
  assert.equal((pbx.match(/MARKETING_VERSION = /g) ?? []).length, 2, "version sync still sees one App target");

  const androidPlugin = read(
    "android/app/src/main/java/com/mobilemaction/app/LiveActivityPlugin.java",
  );
  assert.match(androidPlugin, /@CapacitorPlugin\(\s*name = "LiveActivity"/);
  for (const method of [
    "isSupported",
    "checkPermissions",
    "requestPermissions",
    "start",
    "update",
    "end",
    "endAll",
    "getActive",
    "consumePendingLink",
  ]) {
    assert.match(androidPlugin, new RegExp(`@PluginMethod\\s+public void ${method}\\(`));
  }
  assert.match(androidPlugin, /notifyListeners\("liveActivityLink"/);
  const androidService = read(
    "android/app/src/main/java/com/mobilemaction/app/LiveActivityNotificationService.java",
  );
  assert.match(androidService, /maction_live_scores/);
  assert.match(androidService, /setRequestPromotedOngoing/);
  assert.match(androidService, /setShortCriticalText/);
  assert.match(androidService, /Score updates delayed/);
  assert.match(androidService, /Last verified data may be out of date/);
  assert.match(androidService, /setOngoing\(!endingFinal\)/);
  assert.match(androidService, /setOnlyAlertOnce\(true\)/);
  assert.doesNotMatch(
    androidService,
    /setSilent\(/,
    "the platform Notification.Builder has no setSilent method; the quiet channel handles sound",
  );
  assert.match(androidService, /"end"\.equals\(event\)/);
  assert.match(androidService, /state\.optBoolean\("overtime", false\)/);
  assert.match(androidService, /state\.optString\("clock", ""\)/);
  const messaging = read(
    "android/app/src/main/java/com/mobilemaction/app/LiveScoreMessagingService.java",
  );
  assert.match(messaging, /extends MessagingService/);
  assert.match(messaging, /mobileMactionType/);
  assert.match(messaging, /"live_activity"\.equals\(type\)/);
  assert.match(messaging, /super\.onMessageReceived\(remoteMessage\)/);
  const manifest = read("android/app/src/main/AndroidManifest.xml");
  assert.match(manifest, /xmlns:tools="http:\/\/schemas\.android\.com\/tools"/);
  assert.match(manifest, /com\.capacitorjs\.plugins\.pushnotifications\.MessagingService"\s+tools:node="remove"/);
  assert.match(manifest, /android:name="\.LiveScoreMessagingService"/);
  assert.match(manifest, /com\.google\.firebase\.MESSAGING_EVENT/);
  assert.match(manifest, /android\.permission\.POST_PROMOTED_NOTIFICATIONS/);
  const mainActivity = read("android/app/src/main/java/com/mobilemaction/app/MainActivity.java");
  assert.match(mainActivity, /registerPlugin\(LiveActivityPlugin\.class\)/);
  assert.match(mainActivity, /captureLiveLink/);
  const appGradle = read("android/app/build.gradle");
  assert.match(appGradle, /firebase-messaging/);
  assert.match(appGradle, /versionCode 5/);
  assert.match(read("android/variables.gradle"), /firebaseMessagingVersion = '25\.0\.1'/);

  // Server APNs transport uses the Live Activity topic and push type, and the
  // real sender is used by the service (not only the test hook).
  const pushSource = read("server/services/pushService.ts");
  assert.match(pushSource, /\.push-type\.liveactivity/);
  assert.match(pushSource, /pushType: "liveactivity"/);
  assert.match(pushSource, /export async function sendLiveActivityApns/);
  assert.match(pushSource, /export async function sendLiveActivityFcmData/);
  assert.match(pushSource, /export async function sendLiveActivityFcmData[\s\S]*?priority: "high"/);
  assert.equal(
    (pushService as unknown as Record<string, unknown>).sendLiveActivityApns instanceof Function,
    true,
  );
  const serviceSource = read("server/services/liveActivityService.ts");
  assert.match(serviceSource, /sendLiveActivityApns\(/);
  assert.match(serviceSource, /sendLiveActivityFcmData\(/);
  assert.match(serviceSource, /easternDateKey/);
  assert.match(serviceSource, /onBoardUpdate\(/);
  assert.doesNotMatch(serviceSource, /push_subscriptions/, "live activities never read notification subscriptions");
  const routesSource = read("server/routes/liveActivities.ts");
  assert.match(routesSource, /router\.post\("\/start"/);
  assert.match(routesSource, /router\.post\("\/:activityId\/token"/);
  assert.match(routesSource, /router\.delete\("\/:activityId"/);
  assert.match(routesSource, /LIVE_ACTIVITY_SECRET_HEADER/, "routes read the activity credential header");
  assert.match(routesSource, /activitySecretFrom\(req\)/, "routes pass the Activity credential to the service");
  assert.match(serviceSource, /assertActivityAccess/, "the service enforces activity-scoped access");
  assert.match(serviceSource, /timingSafeEqual/, "activity credentials use a constant-time compare");
  assert.match(serviceSource, /activitySecretHash/, "only the credential hash is stored");
  assert.match(serviceSource, /ORPHANED_TOKENLESS_MS/, "tokenless orphaned rows are cleaned up");
  const serverRoutes = read("server/routes.ts");
  assert.match(serverRoutes, /app\.use\('\/api\/live-activities', liveActivityLimiter, liveActivitiesRoutes\)/);
  assert.match(serverRoutes, /startLiveActivityService\(\)/);
  assert.match(serverRoutes, /startNotificationEngineWatcher\(\)/);
  assert.match(serverRoutes, /handleNotificationGameUpdate\(game\)/);
  const clientLive = read("client/src/lib/liveActivities.ts");
  const pushGuardIndex = clientLive.indexOf("getPushConfig()");
  const nativeStartIndex = clientLive.indexOf("await LiveActivity.start(");
  assert.ok(
    pushGuardIndex >= 0 && nativeStartIndex >= 0 && pushGuardIndex < nativeStartIndex,
    "Follow Live checks server push configuration before it starts a native activity",
  );
  assert.match(clientLive, /platforms\[platform\]/);
  assert.match(clientLive, /const latestTokens = new Map/, "tokens that arrive before a record are kept");
  assert.match(clientLive, /await syncStoredTokens\(\)/, "stored tokens are sent during launch reconcile");
  assert.match(clientLive, /UNIMPLEMENTED/, "the missing-plugin error gives a clear update message");
  assert.match(clientLive, /isLiveActivityFinished\(state\.status\)/, "a finished local update ends the activity");
  assert.match(clientLive, /newActivitySecret\(/, "the client creates an activity-scoped credential");
  assert.match(clientLive, /LIVE_ACTIVITY_SECRET_HEADER/, "the client sends the activity credential header");
  assert.doesNotMatch(
    clientLive,
    /Math\.random/,
    "Live Activity ids and credentials never fall back to Math.random",
  );
  assert.match(clientLive, /crypto\.getRandomValues\(bytes\)/, "credentials use secure random bytes");
  assert.match(clientLive, /crypto\.randomUUID\(\)/, "activity ids use secure UUID randomness");
  assert.match(clientLive, /LiveActivity\.addListener\("liveActivityLink"/, "iOS and Android taps use the same link event");
  assert.match(clientLive, /consumePendingLink/, "launch reconciliation consumes a pending deep link");
  const corsSource = read("server/lib/cors.ts");
  const serverIndexSource = read("server/index.ts");
  assert.match(serverIndexSource, /createApiCors\(resolveAllowedOrigins\(\)\)/);
  assert.match(corsSource, /LIVE_ACTIVITY_SECRET_HEADER/, "CORS headers stay tied to the shared credential header");
  const corsModule = await import("../server/lib/cors");
  assert.equal(
    corsModule.API_ALLOWED_HEADERS.toLowerCase()
      .split(",")
      .map((header) => header.trim())
      .includes("x-live-activity-secret"),
    true,
    "the CORS allowlist includes X-Live-Activity-Secret",
  );
  assert.match(corsSource, /"capacitor:\/\/localhost"/);
  assert.match(corsSource, /"https:\/\/localhost"/);
  assert.doesNotMatch(corsSource, /Access-Control-Allow-Origin", "\*"/, "origins are never wildcarded");
  assert.match(clientLive, /body: \{\s*platform,\s*gameId: id,\s*activityId,\s*activitySecret/);
  assert.match(clientLive, /stopServerRecord\(activityId, activitySecret\)/, "a failed native start cleans up with its credential");
  assert.match(clientLive, /PENDING_STOPS_KEY/, "manual stops are saved before the network request");
  assert.match(clientLive, /queuePendingStop\(activityId, activitySecret\)/, "a stop is queued before it is sent");
  assert.match(clientLive, /flushPendingStops\(\)/, "queued stops retry when the app starts or reconnects");
  assert.match(clientLive, /window\.addEventListener\("online"/, "queued stops retry on reconnect");
  console.log("ok - iOS/Android/server source contracts align with the shared Live Activity state");

  // APNs credential parsing, sanitized status and rotation-safe JWT cache.
  const apnsKey = crypto
    .generateKeyPairSync("ec", { namedCurve: "prime256v1" })
    .privateKey.export({ type: "pkcs8", format: "pem" })
    .toString();
  process.env.APNS_KEY = apnsKey.replace(/\n/g, "\\n");
  process.env.APNS_KEY_ID = "TESTKEY123";
  process.env.APNS_TEAM_ID = "TESTTEAM12";
  process.env.APNS_BUNDLE_ID = "CSC-POD.MAC-APP-Like-ESPN";
  process.env.APNS_PRODUCTION = "true";
  pushService.resetPushServiceForTests();
  const apnsStatus = pushService.getApnsConfigurationStatus();
  assert.equal(apnsStatus.configured, true);
  assert.equal(apnsStatus.keyValid, true);
  assert.equal(apnsStatus.environment, "production");
  assert.equal(apnsStatus.bundleId, "CSC-POD.MAC-APP-Like-ESPN");
  assert.equal(apnsStatus.error, null);
  assert.equal(JSON.stringify(apnsStatus).includes("BEGIN PRIVATE KEY"), false);
  process.env.APNS_KEY = "not-a-valid-private-key";
  pushService.resetPushServiceForTests();
  const badApnsStatus = pushService.getApnsConfigurationStatus();
  assert.equal(badApnsStatus.configured, false);
  assert.equal(badApnsStatus.keyValid, false);
  assert.match(String(badApnsStatus.error), /not valid/);
  assert.equal(JSON.stringify(badApnsStatus).includes("not-a-valid-private-key"), false);
  delete process.env.APNS_KEY;
  delete process.env.APNS_KEY_ID;
  delete process.env.APNS_TEAM_ID;
  delete process.env.APNS_BUNDLE_ID;
  delete process.env.APNS_PRODUCTION;
  pushService.resetPushServiceForTests();
  console.log("ok - APNs key validation, sanitized status and rotation-safe cache reset");

  console.log("All Live Activity checks passed.");
}

try {
  await run();
} catch (error) {
  console.error(error);
  process.exit(1);
}
