/**
 * Focused checks for server logic that is easy to break:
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
const sqlite = await import("../server/lib/sqliteDb");
const errorMonitor = await import("../server/services/errorMonitor");
const gameStatus = await import("../server/lib/gameStatus");
const gameMatching = await import("../shared/gameMatching");
const { FixedWindowLimiter } = await import("../server/lib/rateLimit");
const scenarioEngine = await import("../shared/scenarioEngine");
const scenarioRules = await import("../shared/scenarioRules");
const scenarioService = await import("../server/services/scenarioService");
const scoreboardStore = await import("../server/services/scoreboardStore");
const scoreboardService = await import("../server/services/scoreboardService");
const gameCacheStore = await import("../server/services/gameCacheStore");
const { createSingleFlight } = await import("../server/lib/singleFlight");
const { closeGameLabel } = await import("../client/src/lib/liveMoments");
const todayFavorite = await import("../client/src/lib/todayFavorite");
const favoritePriority = await import("../client/src/lib/favoritePriority");
const conferenceMembership = await import("../shared/conferenceMembership");
const espnScoreboard = await import("../server/services/espnScoreboardService");
const securityFlags = await import("../server/services/securityFlagStore");
const { buildFeedbackMailto } = await import("../client/src/lib/bugReport");
const ncaaScoreboard = await import("../server/services/ncaaScoreboardService");
const ncaaBoxscore = await import("../server/services/ncaaService");
const { latestScoreSuccessAt } = await import("../client/src/lib/scoreFeedTime");
const betaStore = await import("../server/services/betaMonitorStore");
const requestMetrics = await import("../server/lib/requestMetrics");
const betaShared = await import("../shared/beta");
const betaSummaryFormat = await import("../shared/betaSummary");
const { macSports } = await import("../client/src/data/macSports");
const alwaysLive: import("../server/services/gameStartAlerts").GameLiveVerifier = async () => true;

try {
  // -------------------------------------------------------------------------
  // 1. A failed device stays pending and is retried alone.
  // -------------------------------------------------------------------------
  const toledoSub = await tempImports.upsertSubscription({
    platform: "web",
    web: {
      endpoint: "https://push.example.test/toledo",
      keys: { p256dh: "test-p256dh-toledo", auth: "test-auth-toledo" },
    },
    schools: ["toledo"],
  });
  const ohioSub = await tempImports.upsertSubscription({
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

  const firstPass = await gameStartAlerts.runGameStartAlertCheck(now, retrySender, alwaysLive);
  assert.equal(firstPass.games, 1);
  assert.equal(firstPass.sent, 1, "the working device gets the alert on the first pass");
  assert.equal(
    await tempImports.wasGameAlertSent(retryGameId),
    false,
    "a game with a failed device is not complete",
  );
  const afterFirst = await tempImports.getAlertDelivery(retryGameId);
  assert.equal(afterFirst?.targets[toledoSub.id]?.status, "failed");
  assert.equal(afterFirst?.targets[ohioSub.id]?.status, "sent");
  assert.equal(attempts[ohioSub.id], 1);

  const secondPass = await gameStartAlerts.runGameStartAlertCheck(now, retrySender, alwaysLive);
  assert.equal(secondPass.sent, 1, "the failed device gets the alert on the retry");
  assert.equal(await tempImports.wasGameAlertSent(retryGameId), true);
  const afterSecond = await tempImports.getAlertDelivery(retryGameId);
  assert.equal(afterSecond?.targets[toledoSub.id]?.status, "sent");
  assert.equal(afterSecond?.targets[toledoSub.id]?.attempts, 2);
  assert.equal(afterSecond?.targets[ohioSub.id]?.attempts, 1, "the working device is not sent twice");
  assert.equal(attempts[ohioSub.id], 1);
  console.log("ok - failed alert delivery retries only the failed device");

  // -------------------------------------------------------------------------
  // 3. A skipped device (platform key not ready) also stays pending.
  // -------------------------------------------------------------------------
  const kentSub = await tempImports.upsertSubscription({
    platform: "web",
    web: {
      endpoint: "https://push.example.test/kent",
      keys: { p256dh: "test-p256dh-kent", auth: "test-auth-kent" },
    },
    schools: ["kentstate"],
  });
  const bgSub = await tempImports.upsertSubscription({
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

  const skipPass1 = await gameStartAlerts.runGameStartAlertCheck(now, skipSender, alwaysLive);
  assert.equal(skipPass1.sent, 1);
  assert.equal(
    await tempImports.wasGameAlertSent(skippedGameId),
    false,
    "a game with a skipped device is not complete",
  );
  assert.equal((await tempImports.getAlertDelivery(skippedGameId))?.targets[kentSub.id]?.status, "skipped");

  const skipPass2 = await gameStartAlerts.runGameStartAlertCheck(now, skipSender, alwaysLive);
  assert.equal(skipPass2.sent, 1);
  assert.equal(await tempImports.wasGameAlertSent(skippedGameId), true);
  assert.equal(kentCalls, 2);
  assert.equal(bgCalls, 1);
  console.log("ok - skipped alert device retries on the next check");

  // -------------------------------------------------------------------------
  // 3b. A game that is not live yet does not send a start alert.
  // -------------------------------------------------------------------------
  const delayedGameId = "test-alert-delayed-1";
  gameScheduleService.cacheGames([
    {
      id: delayedGameId,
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

  let delayedSent = 0;
  let delayedChecks = 0;
  const delayedSender: import("../server/services/gameStartAlerts").GameAlertSender = async () => {
    delayedSent += 1;
    return "sent";
  };
  const notLiveVerifier: import("../server/services/gameStartAlerts").GameLiveVerifier = async (
    game,
  ) => {
    if (game.id === delayedGameId) {
      delayedChecks += 1;
      return false;
    }
    return true;
  };
  const delayedFirst = await gameStartAlerts.runGameStartAlertCheck(
    now,
    delayedSender,
    notLiveVerifier,
  );
  assert.equal(delayedFirst.games, 0, "a delayed game is not counted as started");
  assert.equal(delayedFirst.sent, 0, "a delayed game sends no start alert");
  assert.equal(delayedChecks, 1);
  assert.equal(delayedSent, 0);
  assert.equal(
    await tempImports.wasGameAlertSent(delayedGameId),
    false,
    "a game that is not live yet stays open for a later check",
  );
  const delayedSecond = await gameStartAlerts.runGameStartAlertCheck(
    now,
    delayedSender,
    alwaysLive,
  );
  assert.equal(delayedSecond.games, 1, "the game alerts once the feed confirms it is live");
  assert.equal(delayedSecond.sent, 2, "both subscribed schools get the live start alert");
  assert.equal(await tempImports.wasGameAlertSent(delayedGameId), true);
  console.log("ok - game-start alerts wait for a verified live game");

  // -------------------------------------------------------------------------
  // 3c. A delayed game still gets its alert after the old 15-minute window.
  // -------------------------------------------------------------------------
  const delayed25Id = "test-alert-delayed-25m";
  gameScheduleService.cacheGames([
    {
      id: delayed25Id,
      sportId: "football",
      homeTeamId: "toledo",
      awayTeamId: "ohio",
      homeTeamName: "Toledo",
      awayTeamName: "Ohio",
      status: "scheduled",
      startTime: new Date(now - 25 * 60 * 1000).toISOString(),
      scheduledTime: new Date(now - 25 * 60 * 1000).toISOString(),
    } as never,
  ]);
  let delayed25Sent = 0;
  const delayed25Result = await gameStartAlerts.runGameStartAlertCheck(
    now,
    async () => {
      delayed25Sent += 1;
      return "sent";
    },
    alwaysLive,
  );
  assert.equal(delayed25Result.games, 1, "a game delayed 25 minutes is still a candidate");
  assert.equal(delayed25Result.sent, 2, "both subscribed schools get the late start alert");
  assert.equal(delayed25Sent, 2);
  assert.equal(await tempImports.wasGameAlertSent(delayed25Id), true);

  const endedAlertId = "test-alert-ended-1";
  gameScheduleService.cacheGames([
    {
      id: endedAlertId,
      sportId: "football",
      homeTeamId: "toledo",
      awayTeamId: "ohio",
      homeTeamName: "Toledo",
      awayTeamName: "Ohio",
      status: "scheduled",
      startTime: new Date(now - 5 * 60 * 1000).toISOString(),
      scheduledTime: new Date(now - 5 * 60 * 1000).toISOString(),
    } as never,
  ]);
  let endedSent = 0;
  const endedResult = await gameStartAlerts.runGameStartAlertCheck(
    now,
    async () => {
      endedSent += 1;
      return "sent";
    },
    async (game) => (game.id === endedAlertId ? "ended" : "pending"),
  );
  assert.equal(endedResult.sent, 0, "a game the feed already marks final sends no start alert");
  assert.equal(endedSent, 0);
  assert.equal(await tempImports.wasGameAlertSent(endedAlertId), true, "an ended game stops being checked");

  const oldAlertId = "test-alert-old-1";
  gameScheduleService.cacheGames([
    {
      id: oldAlertId,
      sportId: "football",
      homeTeamId: "toledo",
      awayTeamId: "ohio",
      homeTeamName: "Toledo",
      awayTeamName: "Ohio",
      status: "scheduled",
      startTime: new Date(now - 7 * 60 * 60 * 1000).toISOString(),
      scheduledTime: new Date(now - 7 * 60 * 60 * 1000).toISOString(),
    } as never,
  ]);
  let oldAlertChecked = 0;
  await gameStartAlerts.runGameStartAlertCheck(now, async () => "sent", async (game) => {
    if (game.id === oldAlertId) oldAlertChecked += 1;
    return "pending";
  });
  assert.equal(oldAlertChecked, 0, "a game more than six hours past its start is not checked");
  console.log("ok - delayed game alerts stay open for six hours and ended games stop");

  // -------------------------------------------------------------------------
  // 4. Durable store keeps alerts and errors after close/reopen, and backs up.
  // -------------------------------------------------------------------------
  assert.equal(await sqlite.initDatabase(), true, "the durable store opens");
  assert.equal(sqlite.isDatabaseAvailable(), true, "the durable store is ready");
  assert.match(sqlite.getDatabasePath(), /\.sqlite$/, "the test store uses a temp SQLite file");
  await errorMonitor.recordError("test-context", new Error("test persistence error"), { step: 1 });
  assert.equal((await errorMonitor.getRecentErrors(1))[0]?.message, "test persistence error");
  assert.ok((await errorMonitor.getErrorCount()) >= 1);

  await sqlite.closeDatabase();
  // The next call reopens the same file. Nothing should be lost.
  assert.equal(
    await tempImports.wasGameAlertSent(retryGameId),
    true,
    "a sent alert marker survives a database close and reopen",
  );
  assert.ok(
    (await tempImports.getAlertDelivery(retryGameId))?.targets[toledoSub.id],
    "delivery records survive a database close and reopen",
  );
  assert.equal(
    (await errorMonitor.getRecentErrors(1))[0]?.message,
    "test persistence error",
    "the error log survives a database close and reopen",
  );
  const backup = await sqlite.createDatabaseBackup(path.join(tempDir, "backups"));
  assert.ok(backup && fs.existsSync(backup.path), "a backup file is written");
  console.log("ok - durable store persists push data and errors, and writes a backup");

  // -------------------------------------------------------------------------
  // 5. Provider status mapping never uses the clock to guess a final.
  // -------------------------------------------------------------------------
  assert.deepEqual(gameStatus.mapEspnGameStatus({ state: "pre" }), { status: "scheduled" });
  assert.equal(
    gameStatus.mapEspnGameStatus({ state: "post", completed: true, description: "Final" }).status,
    "final",
  );
  assert.equal(gameStatus.mapNcaaGameStatus("final").status, "final");
  assert.equal(
    gameStatus.mapEspnGameStatus({ state: "in", completed: false, description: "Final" }).status,
    "live",
    "text saying Final cannot override an in-progress state",
  );
  assert.equal(
    gameStatus.mapEspnGameStatus({ state: "post", completed: false, description: "Final" }).status,
    "scheduled",
    "completed=false blocks a final designation",
  );
  const delayed = gameStatus.mapEspnGameStatus({
    state: "in",
    name: "STATUS_DELAYED",
    description: "Delayed - Weather",
  });
  assert.equal(delayed.status, "delayed");
  assert.equal(delayed.statusDetail, "Delayed - Weather");
  assert.equal(gameStatus.mapEspnGameStatus({ state: "post", name: "STATUS_POSTPONED" }).status, "postponed");
  assert.equal(gameStatus.mapEspnGameStatus({ state: "post", name: "STATUS_CANCELED" }).status, "cancelled");
  assert.equal(gameStatus.mapEspnGameStatus({ state: "in", name: "STATUS_SUSPENDED" }).status, "suspended");
  assert.equal(gameStatus.mapNcaaGameStatus("postponed").status, "postponed");
  assert.equal(gameStatus.mapNcaaGameStatus("1st").status, "scheduled", "period text alone is not live");
  const calendarPostponed = gameStatus.calendarStatusFromText("Football vs Ohio - Postponed - Weather");
  assert.equal(calendarPostponed.status, "postponed");
  assert.match(calendarPostponed.statusDetail ?? "", /^Postponed/);
  assert.equal(
    gameStatus.calendarStatusFromText("Toledo 24, Ohio 21").status,
    "scheduled",
    "a score in calendar text does not create a final",
  );
  assert.equal(gameStatus.calendarStatusFromText("" ).status, "scheduled");
  console.log("ok - status mapping keeps final, live and schedule changes honest");

  // -------------------------------------------------------------------------
  // 5b. Score feed mappings cover the MAC sport ids and the documented sports.
  // -------------------------------------------------------------------------
  assert.equal(espnScoreboard.espnSportPath("wsoc"), "soccer/usa.ncaa.w.1");
  assert.equal(
    espnScoreboard.espnSportPath("fhockey"),
    "field-hockey/womens-college-field-hockey",
  );
  assert.equal(espnScoreboard.espnSportPath("wlax"), "lacrosse/womens-college-lacrosse");
  assert.equal(ncaaScoreboard.ncaaSportSlug("wsoc"), "soccer-women");
  assert.equal(ncaaScoreboard.ncaaSportSlug("fhockey"), "fieldhockey");
  assert.equal(gameMatching.gameSportFamily("wsoc"), "womens-soccer");
  const scoreCoveredSports = new Set([
    "baseball",
    "mbball",
    "wbball",
    "fhockey",
    "football",
    "wlax",
    "wsoc",
    "softball",
    "wvball",
  ]);
  for (const sport of macSports) {
    const sources = scoreboardService.scoreSourcesForSport(sport.id);
    assert.equal(
      sources.length > 0,
      scoreCoveredSports.has(sport.id),
      `${sport.id} score coverage matches the documented list`,
    );
  }
  assert.deepEqual(scoreboardService.scoreSourcesForSport("wsoc").sort(), ["espn", "ncaa"]);
  assert.deepEqual(scoreboardService.scoreSourcesForSport("fhockey").sort(), ["espn", "ncaa"]);
  assert.deepEqual(scoreboardService.scoreSourcesForSport("softball"), ["ncaa"]);
  assert.equal(espnScoreboard.isMacTeamId("jmu", "fhockey"), true);
  assert.equal(espnScoreboard.isMacTeamId("jmu", "mbball"), false);
  assert.equal(espnScoreboard.isMacTeamId("toledo", "football"), true);
  assert.equal(espnScoreboard.isMacTeamId("ohiostate", "football"), false);
  console.log(
    "ok - score mappings cover women's soccer, field hockey, lacrosse and the other supported sports",
  );

  // -------------------------------------------------------------------------
  // 5c. Conference matchups use sport-specific MAC membership, not follows.
  // -------------------------------------------------------------------------
  assert.equal(
    conferenceMembership.isConferenceMatchup({
      homeTeamId: "toledo",
      awayTeamId: "buffalo",
      sportId: "mbball",
    }),
    true,
  );
  assert.equal(
    conferenceMembership.isConferenceMatchup({
      homeTeamId: "toledo",
      awayTeamId: "michigan",
      sportId: "mbball",
    }),
    false,
    "a non-conference opponent is not a MAC matchup",
  );
  assert.equal(
    conferenceMembership.isConferenceMatchup({
      homeTeamId: "toledo",
      awayTeamId: "toledo",
      sportId: "mbball",
    }),
    false,
    "a malformed self-match is not a conference matchup",
  );
  assert.equal(
    conferenceMembership.isConferenceMatchup({
      homeTeamId: "jmu",
      awayTeamId: "appstate",
      sportId: "field hockey",
    }),
    true,
    "field hockey affiliates count in field hockey",
  );
  assert.equal(
    conferenceMembership.isConferenceMatchup({
      homeTeamId: "jmu",
      awayTeamId: "toledo",
      sportId: "football",
    }),
    false,
    "a field hockey affiliate does not count as a football member",
  );
  assert.equal(
    conferenceMembership.isConferenceMatchup({
      homeTeamId: "sacramentostate",
      awayTeamId: "toledo",
      sportId: "football",
    }),
    true,
    "Sacramento State counts as a football affiliate",
  );
  assert.equal(
    conferenceMembership.isConferenceMatchup({
      homeTeamId: "sacramentostate",
      awayTeamId: "toledo",
      sportId: "mbball",
    }),
    false,
    "Sacramento State is not a MAC member in basketball",
  );
  const beforeDelaware = new Date("2027-06-30T12:00:00Z");
  const afterDelaware = new Date("2027-07-01T12:00:00Z");
  assert.equal(
    conferenceMembership.isConferenceMatchup(
      { homeTeamId: "delaware", awayTeamId: "jmu", sportId: "fhockey" },
      undefined,
      beforeDelaware,
    ),
    false,
    "Delaware is not a field hockey member before July 2027",
  );
  assert.equal(
    conferenceMembership.isConferenceMatchup(
      { homeTeamId: "delaware", awayTeamId: "jmu", sportId: "fhockey" },
      undefined,
      afterDelaware,
    ),
    true,
    "Delaware field hockey membership starts on July 1, 2027",
  );
  assert.equal(conferenceMembership.isMacMemberForSport("bellarmine", "field-hockey"), true);
  console.log("ok - conference matchup detection uses sport-specific MAC membership");

  // -------------------------------------------------------------------------
  // 6. Shared game matching removes duplicates and keeps team names honest.
  // -------------------------------------------------------------------------
  const calendarGame = {
    id: "cal-1",
    sportId: "football",
    homeTeamId: "toledo",
    awayTeamId: "unknown-miami-oh",
    homeTeamName: "Toledo",
    awayTeamName: "Miami (OH)",
    startTime: "2026-12-20T17:00:00.000Z",
    scheduledTime: "2026-12-20T17:00:00.000Z",
    status: "scheduled" as const,
    dataSource: "mac" as const,
  };
  const providerGame = {
    id: "espn-1",
    sportId: "football",
    homeTeamId: "toledo",
    awayTeamId: "miami",
    homeTeamName: "Toledo Rockets",
    awayTeamName: "Miami",
    startTime: "2026-12-20T17:05:00.000Z",
    scheduledTime: "2026-12-20T17:05:00.000Z",
    status: "live" as const,
    dataSource: "espn" as const,
    homeTeamScore: 10,
    awayTeamScore: 7,
    lastUpdated: new Date(now).toISOString(),
  };
  assert.equal(gameMatching.gamesDescribeSameEvent(calendarGame, providerGame), true);
  const deduped = gameMatching.dedupeGames([calendarGame, providerGame]);
  assert.equal(deduped.length, 1, "two copies of one game become one row");
  assert.equal(deduped[0].status, "live");
  assert.equal(deduped[0].homeTeamScore, 10);
  const swapped = {
    ...providerGame,
    id: "espn-2",
    homeTeamId: "miami",
    awayTeamId: "toledo",
    homeTeamName: "Miami",
    awayTeamName: "Toledo Rockets",
  };
  assert.equal(gameMatching.gamesDescribeSameEvent(calendarGame, swapped), true, "swapped sides still match");
  assert.equal(gameMatching.teamsLikelySame("", "Ohio", "", "Ohio State"), false);
  assert.equal(gameMatching.teamsLikelySame("", "Miami (OH)", "", "Miami"), true);
  assert.equal(gameMatching.teamsLikelySame("", "UMass", "", "Massachusetts"), true);
  assert.equal(gameMatching.teamsLikelySame("", "Purdue University", "", "Purdue Boilermakers"), true);
  assert.equal(gameMatching.teamsLikelySame("", "Southern California", "", "USC Trojans"), true);
  assert.equal(gameMatching.teamsLikelySame("", "Purdue Fort Wayne", "", "Purdue Boilermakers"), false);
  assert.equal(gameMatching.teamsLikelySame("", "Central Michigan", "", "Michigan"), false);
  assert.equal(gameMatching.teamsLikelySame("", "Miami (FL)", "", "Miami (OH)"), false);
  const baseballGame = { ...calendarGame, id: "baseball-1", sportId: "baseball" };
  const baseballLater = {
    ...baseballGame,
    id: "baseball-2",
    startTime: "2026-12-20T20:00:00.000Z",
    scheduledTime: "2026-12-20T20:00:00.000Z",
  };
  assert.equal(
    gameMatching.gamesDescribeSameEvent(baseballGame, baseballLater),
    false,
    "two games between the same teams three hours apart stay separate",
  );
  const baseballSoon = { ...baseballGame, id: "baseball-3", startTime: "2026-12-20T17:30:00.000Z", scheduledTime: "2026-12-20T17:30:00.000Z" };
  assert.equal(gameMatching.gamesDescribeSameEvent(baseballGame, baseballSoon), true, "a near copy of the same game matches");
  const previousFinal = [
    {
      ...calendarGame,
      id: "old-final",
      status: "final" as const,
      dataSource: "espn" as const,
      homeTeamScore: 24,
      awayTeamScore: 21,
      lastUpdated: new Date(now - 60_000).toISOString(),
    },
  ];
  assert.equal(
    gameMatching.mergeVerifiedFinals([], previousFinal)[0]?.id,
    "old-final",
    "a final game stays when a live feed drops it",
  );
  const freshFinal = [
    {
      ...previousFinal[0],
      id: "new-final",
      homeTeamScore: 28,
      awayTeamScore: 21,
    },
  ];
  const afterFresh = gameMatching.mergeVerifiedFinals(freshFinal, previousFinal);
  assert.equal(afterFresh.length, 1, "a fresh final replaces its old copy instead of duplicating it");
  assert.equal(afterFresh[0].id, "new-final");
  assert.equal(afterFresh[0].homeTeamScore, 28);

  // Conflicting provider scores: a final beats a live copy even from the
  // stronger provider, and the stronger final wins between two finals.
  const espnLive = {
    ...providerGame,
    id: "espn-101",
    status: "live" as const,
    dataSource: "espn" as const,
    homeTeamScore: 10,
    awayTeamScore: 7,
    lastUpdated: new Date(now).toISOString(),
  };
  const ncaaFinal = {
    ...providerGame,
    id: "ncaa-202",
    status: "final" as const,
    dataSource: "ncaa" as const,
    homeTeamScore: 24,
    awayTeamScore: 21,
    lastUpdated: new Date(now - 60_000).toISOString(),
  };
  const conflictResolved = gameMatching.dedupeGames([espnLive, ncaaFinal]);
  assert.equal(conflictResolved.length, 1);
  assert.equal(conflictResolved[0].status, "final", "a verified final beats a live copy from another provider");
  assert.equal(conflictResolved[0].homeTeamScore, 24);
  assert.equal(conflictResolved[0].awayTeamScore, 21);
  const espnFinal = {
    ...providerGame,
    id: "espn-103",
    status: "final" as const,
    dataSource: "espn" as const,
    homeTeamScore: 24,
    awayTeamScore: 21,
    lastUpdated: new Date(now).toISOString(),
  };
  const ncaaOtherFinal = {
    ...ncaaFinal,
    id: "ncaa-204",
    homeTeamScore: 27,
    awayTeamScore: 21,
    lastUpdated: new Date(now + 5000).toISOString(),
  };
  const finalsResolved = gameMatching.dedupeGames([ncaaOtherFinal, espnFinal]);
  assert.equal(finalsResolved.length, 1);
  assert.equal(finalsResolved[0].homeTeamScore, 24, "the stronger provider final is kept");
  assert.equal(finalsResolved[0].awayTeamScore, 21);
  assert.equal(finalsResolved[0].scoreConflicts?.length, 1, "the other final score is recorded");
  assert.equal(finalsResolved[0].scoreConflicts?.[0].source, "ncaa");
  assert.equal(finalsResolved[0].scoreConflicts?.[0].homeScore, 27);
  // A swapped provider copy must align its scores before comparison.
  const swappedFinal = {
    ...ncaaOtherFinal,
    homeTeamId: "miami",
    awayTeamId: "toledo",
    homeTeamName: "Miami",
    awayTeamName: "Toledo Rockets",
    homeTeamScore: 21,
    awayTeamScore: 27,
  };
  const alignedFinal = gameMatching.dedupeGames([espnFinal, swappedFinal])[0];
  assert.equal(alignedFinal.homeTeamScore, 24, "swapped sides keep the home score on the right team");
  assert.equal(alignedFinal.awayTeamScore, 21);
  assert.equal(alignedFinal.scoreConflicts?.[0].homeScore, 27);
  // A later live copy must not erase a verified final.
  const downgraded = gameMatching.mergeVerifiedFinals(
    [{ ...espnFinal, status: "live" as const, homeTeamScore: 7, awayTeamScore: 3 }],
    [espnFinal],
  );
  assert.equal(downgraded.length, 1);
  assert.equal(downgraded[0].status, "final", "a verified final is not downgraded to live");
  assert.equal(downgraded[0].homeTeamScore, 24);

  // Doubleheader detection: distinct provider ids stay apart even 30 minutes
  // apart, and a baseball game more than an hour away is a different game.
  const baseballProviderA = {
    ...baseballGame,
    id: "espn-301",
    dataSource: "espn" as const,
    status: "scheduled" as const,
  };
  const baseballProviderB = {
    ...baseballProviderA,
    id: "espn-302",
    startTime: "2026-12-20T17:30:00.000Z",
    scheduledTime: "2026-12-20T17:30:00.000Z",
  };
  assert.equal(
    gameMatching.gamesDescribeSameEvent(baseballProviderA, baseballProviderB),
    false,
    "two ESPN ids 30 minutes apart are two games of a doubleheader",
  );
  const baseballOtherProvider = {
    ...baseballProviderA,
    id: "ncaa-401",
    dataSource: "ncaa" as const,
    startTime: "2026-12-20T18:15:00.000Z",
    scheduledTime: "2026-12-20T18:15:00.000Z",
  };
  assert.equal(
    gameMatching.gamesDescribeSameEvent(baseballProviderA, baseballOtherProvider),
    false,
    "baseball games 75 minutes apart do not match",
  );
  const footballLater = {
    ...baseballProviderA,
    id: "ncaa-402",
    sportId: "football",
    dataSource: "ncaa" as const,
    startTime: "2026-12-20T18:15:00.000Z",
    scheduledTime: "2026-12-20T18:15:00.000Z",
  };
  assert.equal(
    gameMatching.gamesDescribeSameEvent({ ...baseballProviderA, sportId: "football" }, footballLater),
    true,
    "a non-doubleheader sport allows a 75 minute provider gap",
  );
  const baseballNoTimeA = { ...baseballGame, id: "mac-501", startTime: "", scheduledTime: "" };
  const baseballNoTimeB = { ...baseballGame, id: "mac-502", startTime: "", scheduledTime: "" };
  assert.equal(
    gameMatching.gamesDescribeSameEvent(baseballNoTimeA, baseballNoTimeB),
    false,
    "baseball records without a time do not merge by day alone",
  );
  console.log("ok - game matching resolves score conflicts, keeps doubleheaders apart and retains finals");

  // -------------------------------------------------------------------------
  // 6b. Close-game labels use the length and scoring of each sport.
  // -------------------------------------------------------------------------
  const liveGame = (sportId: string, period: number, home: number, away: number) => ({
    id: `close-${sportId}-${period}`,
    sportId,
    homeTeamId: "toledo",
    awayTeamId: "ohio",
    homeTeamName: "Toledo",
    awayTeamName: "Ohio",
    homeTeamScore: home,
    awayTeamScore: away,
    startTime: "2026-12-20T19:00:00.000Z",
    scheduledTime: "2026-12-20T19:00:00.000Z",
    status: "live" as const,
    period,
    dataSource: "espn" as const,
  });
  assert.equal(closeGameLabel(liveGame("football", 3, 21, 20)), null, "football 3rd quarter is not late play");
  assert.equal(closeGameLabel(liveGame("football", 4, 28, 21)), "Close game");
  assert.equal(closeGameLabel(liveGame("football", 5, 31, 28)), "Close game", "football overtime counts");
  assert.equal(closeGameLabel(liveGame("football", 4, 31, 21)), null, "a 10-point football lead is not a one-score game");
  assert.equal(closeGameLabel(liveGame("mbball", 2, 70, 65)), "Close game");
  assert.equal(closeGameLabel(liveGame("mbball", 1, 30, 28)), null);
  assert.equal(closeGameLabel(liveGame("wbball", 2, 34, 32)), null, "women's period 2 is the second quarter");
  assert.equal(closeGameLabel(liveGame("wbball", 3, 50, 48)), null, "women's period 3 is not the final quarter");
  assert.equal(closeGameLabel(liveGame("wbball", 4, 66, 63)), "Close game");
  assert.equal(closeGameLabel(liveGame("wbball", 5, 78, 75)), "Close game", "women's overtime counts");
  assert.equal(closeGameLabel(liveGame("baseball", 7, 3, 2)), null, "baseball 7th inning is not late play");
  assert.equal(closeGameLabel(liveGame("baseball", 8, 3, 2)), "Close game");
  assert.equal(closeGameLabel(liveGame("baseball", 9, 5, 2)), null);
  assert.equal(closeGameLabel(liveGame("softball", 5, 2, 1)), null, "softball 5th inning is not late play");
  assert.equal(closeGameLabel(liveGame("softball", 6, 2, 1)), "Close game");
  assert.equal(closeGameLabel(liveGame("msoccer", 2, 1, 0)), "Close game");
  assert.equal(closeGameLabel(liveGame("msoccer", 2, 2, 0)), null, "a two-goal soccer lead is not a one-goal game");
  assert.equal(closeGameLabel(liveGame("wlax", 3, 10, 9)), null, "lacrosse period 3 is not the final quarter");
  assert.equal(closeGameLabel(liveGame("wlax", 4, 10, 9)), "Close game");
  assert.equal(closeGameLabel(liveGame("field-hockey", 3, 2, 1)), null, "field hockey period 3 is not the final quarter");
  assert.equal(closeGameLabel(liveGame("field-hockey", 4, 2, 1)), "Close game");
  assert.equal(closeGameLabel(liveGame("wbball", 2, 20, 20)), "Tied game");
  assert.equal(closeGameLabel({ ...liveGame("wbball", 4, 60, 60), status: "final" }), null);
  console.log("ok - close-game labels use sport-specific periods and margins");

  // -------------------------------------------------------------------------
  // 6c. The Today page puts the favorite team's result and news first.
  // -------------------------------------------------------------------------
  const todayNow = new Date(2026, 11, 21, 18, 0, 0);
  const atLocal = (day: number, hour: number) => new Date(2026, 11, day, hour, 0, 0).toISOString();
  const resultGame = (overrides: Record<string, unknown>) => ({
    id: "result",
    sportId: "mbball",
    homeTeamId: "toledo",
    awayTeamId: "ohio",
    homeTeamName: "Toledo Rockets",
    awayTeamName: "Ohio Bobcats",
    startTime: atLocal(21, 14),
    scheduledTime: atLocal(21, 14),
    status: "final",
    homeTeamScore: 70,
    awayTeamScore: 65,
    dataSource: "espn",
    ...overrides,
  });
  const todayGames = [
    resultGame({
      id: "yesterday",
      startTime: atLocal(20, 19),
      scheduledTime: atLocal(20, 19),
      homeTeamScore: 80,
      awayTeamScore: 60,
    }),
    resultGame({
      id: "today-early",
      startTime: atLocal(21, 12),
      scheduledTime: atLocal(21, 12),
      homeTeamScore: 66,
      awayTeamScore: 64,
    }),
    resultGame({
      id: "today-late",
      startTime: atLocal(21, 16),
      scheduledTime: atLocal(21, 16),
      homeTeamId: "buffalo",
      awayTeamId: "toledo",
      homeTeamScore: 75,
      awayTeamScore: 80,
    }),
    resultGame({ id: "today-other", homeTeamId: "kentstate", awayTeamId: "ohio", homeTeamScore: 70, awayTeamScore: 60 }),
    resultGame({ id: "today-live", status: "live", homeTeamScore: 50, awayTeamScore: 48 }),
    resultGame({ id: "today-no-score", homeTeamScore: undefined, awayTeamScore: undefined }),
  ] as never;
  assert.equal(
    todayFavorite.todayFavoriteResult(todayGames, "toledo", todayNow)?.id,
    "today-late",
    "the favorite's latest final from today comes first",
  );
  assert.equal(todayFavorite.todayFavoriteResult(todayGames, null, todayNow), null, "no favorite gives no result card");
  assert.equal(
    todayFavorite.todayFavoriteResult(todayGames, "bowlinggreen", todayNow),
    null,
    "another school's final is not the favorite's result",
  );

  const newsItem = (id: string, schoolId: string, url = `https://example.test/${id}`) => ({
    id,
    schoolId,
    title: `Story ${id}`,
    summary: "",
    publishedAt: "2026-12-21T12:00:00.000Z",
    url,
  });
  const fav1 = newsItem("fav-1", "toledo");
  const fav2 = newsItem("fav-2", "toledo");
  const fav3 = newsItem("fav-3", "toledo");
  const other1 = newsItem("other-1", "ohio");
  const other2 = newsItem("other-2", "buffalo");
  const other3 = newsItem("other-3", "kentstate");
  const orderedNews = todayFavorite.todayFavoriteNews(
    [fav1, other1, fav2, other2, other3],
    "toledo",
    [fav1, fav2, fav3],
    3,
  );
  assert.deepEqual(
    orderedNews.map((entry) => [entry.item.id, entry.isFavorite]),
    [["fav-1", true], ["fav-2", true], ["other-1", false]],
    "up to two favorite stories lead, then other schools fill the list",
  );
  const oneFavorite = todayFavorite.todayFavoriteNews(
    [fav3, other1, other2, other3],
    "toledo",
    [fav3],
    3,
  );
  assert.deepEqual(
    oneFavorite.map((entry) => [entry.item.id, entry.isFavorite]),
    [["fav-3", true], ["other-1", false], ["other-2", false]],
    "a single favorite story is followed by MAC-wide news",
  );
  const noFavorite = todayFavorite.todayFavoriteNews([other1, other2, other3], null, [], 3);
  assert.deepEqual(
    noFavorite.map((entry) => [entry.item.id, entry.isFavorite]),
    [["other-1", false], ["other-2", false], ["other-3", false]],
    "without a favorite the latest MAC stories stay in order",
  );
  const sameLink = newsItem("fav-url", "toledo", "https://example.test/shared");
  const duplicate = newsItem("other-same-url", "ohio", "https://example.test/shared");
  const dedupedNews = todayFavorite.todayFavoriteNews(
    [fav1, duplicate, other1, other2],
    "toledo",
    [sameLink],
    3,
  );
  assert.deepEqual(
    dedupedNews.map((entry) => entry.item.id),
    ["fav-url", "other-1", "other-2"],
    "a story is not shown twice when two feeds share a link",
  );
  const fallbackNews = todayFavorite.todayFavoriteNews([fav1, other1, other2], "toledo", [], 3);
  assert.deepEqual(
    fallbackNews.map((entry) => [entry.item.id, entry.isFavorite]),
    [["fav-1", true], ["other-1", false], ["other-2", false]],
    "favorite stories still lead if the school feed is empty",
  );
  console.log("ok - Today gives the favorite result and up to two favorite stories priority");

  // -------------------------------------------------------------------------
  // 6d. Favorite games and stories lead without hiding other schools.
  // -------------------------------------------------------------------------
  const favoriteGames = [
    { id: "other-early", homeTeamId: "ohio", awayTeamId: "buffalo", startTime: "2026-12-21T17:00:00.000Z" },
    { id: "fav-late", homeTeamId: "kentstate", awayTeamId: "toledo", startTime: "2026-12-21T21:00:00.000Z" },
    { id: "other-late", homeTeamId: "miami", awayTeamId: "akron", startTime: "2026-12-21T19:00:00.000Z" },
    { id: "fav-early", homeTeamId: "toledo", awayTeamId: "ohio", startTime: "2026-12-21T15:00:00.000Z" },
    { id: "fav-middle", homeTeamId: "buffalo", awayTeamId: "toledo", startTime: "2026-12-21T16:00:00.000Z" },
  ];
  const byStart = (a: { startTime: string }, b: { startTime: string }) =>
    new Date(a.startTime).getTime() - new Date(b.startTime).getTime();
  assert.equal(favoritePriority.involvesFavorite(favoriteGames[1], "toledo"), true);
  assert.equal(favoritePriority.involvesFavorite(favoriteGames[0], "toledo"), false);
  const priorityGames = favoritePriority.favoriteFirstGames(favoriteGames, "toledo", byStart);
  assert.deepEqual(
    priorityGames.map((game) => game.id),
    ["fav-early", "fav-middle", "other-early", "other-late", "fav-late"],
    "two favorite games come first, then the rest stay in time order",
  );
  assert.equal(priorityGames.length, favoriteGames.length, "no game is removed by favorite priority");
  assert.deepEqual(
    favoritePriority.favoriteFirstGames(favoriteGames, null, byStart).map((game) => game.id),
    ["fav-early", "fav-middle", "other-early", "other-late", "fav-late"],
    "without a favorite the original game order is kept",
  );
  const favoriteNewsOrder = [
    { id: "other-a", schoolId: "ohio" },
    { id: "fav-1", schoolId: "toledo" },
    { id: "other-b", schoolId: "buffalo" },
    { id: "fav-2", schoolId: "toledo" },
    { id: "other-c", schoolId: "kentstate" },
    { id: "fav-3", schoolId: "toledo" },
  ];
  const prioritizedNews = favoritePriority.favoriteFirstNews(favoriteNewsOrder, "toledo", 2);
  assert.deepEqual(
    prioritizedNews.map((item) => item.id),
    ["fav-1", "fav-2", "other-a", "other-b", "other-c", "fav-3"],
    "up to two favorite stories lead while every other story stays in order",
  );
  assert.equal(prioritizedNews.length, favoriteNewsOrder.length, "no story is removed by favorite priority");
  assert.deepEqual(
    favoritePriority.favoriteFirstNews(favoriteNewsOrder, null, 2).map((item) => item.id),
    favoriteNewsOrder.map((item) => item.id),
    "without a favorite the news order is unchanged",
  );
  assert.deepEqual(
    favoriteNewsOrder.map((item) => item.id),
    ["other-a", "fav-1", "other-b", "fav-2", "other-c", "fav-3"],
    "the news priority helper does not change its input",
  );
  console.log("ok - favorite games and stories lead without hiding other schools");

  // -------------------------------------------------------------------------
  // 7. Schedule refreshes keep verified state; stale snapshots do not win.
  // -------------------------------------------------------------------------
  const scheduleId = "test-schedule-merge-1";
  const gameFields = {
    sportId: "football",
    homeTeamId: "toledo",
    awayTeamId: "ohio",
    homeTeamName: "Toledo",
    awayTeamName: "Ohio",
    startTime: new Date(now - 3 * 60 * 60 * 1000).toISOString(),
    scheduledTime: new Date(now - 3 * 60 * 60 * 1000).toISOString(),
  };
  const finalUpdatedAt = new Date(now - 60 * 60 * 1000).toISOString();
  gameScheduleService.cacheGames([
    {
      ...gameFields,
      id: scheduleId,
      dataSource: "espn",
      status: "final",
      homeTeamScore: 24,
      awayTeamScore: 21,
      lastUpdated: finalUpdatedAt,
    } as never,
  ]);
  gameScheduleService.cacheGames([
    {
      ...gameFields,
      id: scheduleId,
      dataSource: "mac",
      status: "scheduled",
      lastUpdated: new Date(now).toISOString(),
    } as never,
  ]);
  let keptGame = gameScheduleService.getGameById(scheduleId);
  assert.equal(keptGame?.status, "final", "a calendar refresh cannot remove a verified final");
  assert.equal(keptGame?.homeTeamScore, 24);
  assert.equal(keptGame?.awayTeamScore, 21);
  assert.equal(keptGame?.dataSource, "espn", "a calendar refresh cannot take over a verified record");
  assert.equal(keptGame?.lastUpdated, finalUpdatedAt);
  gameScheduleService.cacheGames([
    {
      ...gameFields,
      id: scheduleId,
      dataSource: "mac",
      status: "scheduled",
      lastUpdated: new Date(now + 1000).toISOString(),
    } as never,
  ]);
  assert.equal(gameScheduleService.getGameById(scheduleId)?.status, "final", "final stays final on later refreshes");

  const pastCalendarId = "test-calendar-past-1";
  gameScheduleService.cacheGames([
    {
      ...gameFields,
      id: pastCalendarId,
      dataSource: "mac",
      status: "scheduled",
      startTime: new Date(now - 5 * 60 * 60 * 1000).toISOString(),
      scheduledTime: new Date(now - 5 * 60 * 60 * 1000).toISOString(),
    } as never,
  ]);
  assert.equal(
    gameScheduleService.getGameById(pastCalendarId)?.status,
    "scheduled",
    "a passed start time never becomes final",
  );

  const staleGameId = "test-stale-merge-1";
  const freshTime = new Date(now - 5 * 60 * 1000).toISOString();
  const oldTime = new Date(now - 30 * 60 * 1000).toISOString();
  gameScheduleService.cacheGames([
    {
      ...gameFields,
      id: staleGameId,
      dataSource: "espn",
      status: "live",
      homeTeamScore: 14,
      awayTeamScore: 10,
      lastUpdated: freshTime,
    } as never,
  ]);
  gameScheduleService.cacheGames([
    {
      ...gameFields,
      id: staleGameId,
      dataSource: "espn",
      status: "live",
      homeTeamScore: 7,
      awayTeamScore: 3,
      stale: true,
      lastUpdated: oldTime,
    } as never,
  ]);
  const keptLive = gameScheduleService.getGameById(staleGameId);
  assert.equal(keptLive?.homeTeamScore, 14, "an older stale snapshot cannot overwrite a newer live score");
  assert.equal(keptLive?.awayTeamScore, 10);
  assert.equal(keptLive?.stale, false);
  assert.equal(keptLive?.lastUpdated, freshTime);

  // A failed refresh or a failed scoreboard poll marks the live game stale.
  gameScheduleService.updateGame(staleGameId, { stale: true });
  assert.equal(
    gameScheduleService.getGameById(staleGameId)?.stale,
    true,
    "an explicit stale mark is applied to a live game",
  );
  assert.equal(gameScheduleService.getGameById(staleGameId)?.homeTeamScore, 14);
  gameScheduleService.cacheGames([
    {
      ...gameFields,
      id: staleGameId,
      dataSource: "espn",
      status: "live",
      homeTeamScore: 17,
      awayTeamScore: 10,
      stale: false,
      lastUpdated: new Date(now + 2000).toISOString(),
    } as never,
  ]);
  assert.equal(gameScheduleService.getGameById(staleGameId)?.stale, false, "fresh provider data clears stale");
  assert.equal(gameScheduleService.getGameById(staleGameId)?.homeTeamScore, 17);

  // A verified final score cannot be overwritten by a later live, scheduled or
  // stale copy. Only a newer fresh verified final replaces it.
  const finalGuardId = "test-final-guard-1";
  const finalGuardTime = new Date(now - 20 * 60 * 1000).toISOString();
  gameScheduleService.cacheGames([
    {
      ...gameFields,
      id: finalGuardId,
      dataSource: "espn",
      status: "final",
      homeTeamScore: 24,
      awayTeamScore: 21,
      lastUpdated: finalGuardTime,
    } as never,
  ]);
  gameScheduleService.cacheGames([
    {
      ...gameFields,
      id: finalGuardId,
      dataSource: "espn",
      status: "live",
      homeTeamScore: 7,
      awayTeamScore: 3,
      lastUpdated: new Date(now - 10 * 60 * 1000).toISOString(),
    } as never,
  ]);
  let guarded = gameScheduleService.getGameById(finalGuardId);
  assert.equal(guarded?.status, "final", "a verified final stays final when a live copy arrives");
  assert.equal(guarded?.homeTeamScore, 24, "a live copy cannot change a verified final score");
  assert.equal(guarded?.awayTeamScore, 21);
  assert.equal(guarded?.lastUpdated, finalGuardTime);

  gameScheduleService.cacheGames([
    {
      ...gameFields,
      id: finalGuardId,
      dataSource: "ncaa",
      status: "final",
      homeTeamScore: 31,
      awayTeamScore: 21,
      stale: true,
      lastUpdated: new Date(now + 60 * 1000).toISOString(),
    } as never,
  ]);
  guarded = gameScheduleService.getGameById(finalGuardId);
  assert.equal(guarded?.homeTeamScore, 24, "a stale final snapshot cannot overwrite a verified final");
  assert.equal(guarded?.dataSource, "espn");
  assert.equal(guarded?.lastUpdated, finalGuardTime);

  gameScheduleService.cacheGames([
    {
      ...gameFields,
      id: finalGuardId,
      dataSource: "ncaa",
      status: "final",
      homeTeamScore: 28,
      awayTeamScore: 21,
      lastUpdated: new Date(now + 60 * 1000).toISOString(),
    } as never,
  ]);
  guarded = gameScheduleService.getGameById(finalGuardId);
  assert.equal(guarded?.homeTeamScore, 28, "a newer fresh verified final replaces the old final");
  assert.equal(guarded?.awayTeamScore, 21);
  assert.equal(guarded?.dataSource, "ncaa");
  console.log("ok - schedule refreshes keep verified state, stale marks apply and finals cannot be overwritten");

  // -------------------------------------------------------------------------
  // 8. Fixed-window rate limiter blocks bursts and recovers.
  // -------------------------------------------------------------------------
  const limiter = new FixedWindowLimiter(1000, 2);
  assert.equal(limiter.consume("test", 1000).allowed, true);
  assert.equal(limiter.consume("test", 1100).allowed, true);
  const blocked = limiter.consume("test", 1200);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);
  assert.equal(limiter.consume("test", 2101).allowed, true, "the window resets");
  assert.equal(limiter.consume("other", 2101).allowed, true, "one caller does not block another");
  console.log("ok - rate limits block bursts per caller and reset");

  // -------------------------------------------------------------------------
  // 9. URL allowlist checks the real host, not a substring.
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

  // -------------------------------------------------------------------------
  // 10. #MSCnarios applies the official MAC tiebreakers and sources them.
  // -------------------------------------------------------------------------
  const footballRules = scenarioRules.getScenarioRulesForSport("football");
  const mbballRules = scenarioRules.getScenarioRulesForSport("mbball");
  const wbballRules = scenarioRules.getScenarioRulesForSport("wbball");
  assert.ok(footballRules && mbballRules && wbballRules);
  assert.equal(
    footballRules.rulesSource.url,
    "https://getsomemaction.com/sports/2025/11/12/FB_1112255434.aspx",
  );
  assert.equal(
    mbballRules.rulesSource.url,
    "https://getsomemaction.com/sports/2023/2/24/BSK_0224232059.aspx",
  );
  assert.equal(wbballRules.rulesSource.url, mbballRules.rulesSource.url);
  assert.equal(
    scenarioRules.getScenarioRules("mbball", new Date("2027-07-01T00:00:00Z")),
    null,
    "old rules are not applied after their season window",
  );

  type TestTeam = { schoolId: string; name: string; conference: { wins: number; losses: number } };
  const testTeams = (records: Record<string, [number, number]>): TestTeam[] =>
    Object.entries(records).map(([schoolId, [wins, losses]]) => ({
      schoolId,
      name: schoolId,
      conference: { wins, losses },
    }));
  const finalGame = (
    id: string,
    homeTeamId: string,
    awayTeamId: string,
    winnerId: string,
  ): scenarioEngine.ScenarioGame => ({
    id,
    date: "2026-12-01T00:00:00.000Z",
    homeTeamId,
    awayTeamId,
    status: "final",
    winnerId,
  });
  const scheduledGame = (
    id: string,
    homeTeamId: string,
    awayTeamId: string,
  ): scenarioEngine.ScenarioGame => ({
    id,
    date: "2027-01-02T00:00:00.000Z",
    homeTeamId,
    awayTeamId,
    status: "scheduled",
  });
  const evaluate = (
    sport: "football" | "mbball" | "wbball",
    records: Record<string, [number, number]>,
    games: scenarioEngine.ScenarioGame[],
    picks: Record<string, string> = {},
  ) => {
    const rules = scenarioRules.getScenarioRulesForSport(sport)!;
    return scenarioEngine.evaluateScenario({ rules, teams: testTeams(records), games, picks });
  };

  // Football two-team tie: Step I head-to-head.
  let fb = evaluate(
    "football",
    { alpha: [1, 0], beta: [1, 0] },
    [finalGame("f1", "alpha", "beta", "alpha")],
  );
  assert.deepEqual(fb.rows.map((row) => row.schoolId), ["alpha", "beta"]);
  assert.equal(fb.rows[0].tieNote, "Tiebreaker: Step I — Head-to-head");

  // Football Step II: a sweep of all tied teams advances; the rest restart.
  fb = evaluate(
    "football",
    { alpha: [1, 0], beta: [1, 0], gamma: [1, 0] },
    [
      finalGame("f2", "alpha", "beta", "alpha"),
      finalGame("f3", "alpha", "gamma", "alpha"),
    ],
  );
  assert.equal(fb.rows[0].schoolId, "alpha", "the team that beat every tied team advances at Step II");
  assert.equal(fb.rows[0].tieNote, "Tiebreaker: Step II — Defeated all other tied teams");
  assert.equal(fb.rows[1].unresolvedTie, true, "the remaining tie restarts and flags missing SportSource data");
  assert.match(fb.tieGroups[0].explanation, /Step V/);

  // Football Step III: a team that lost to every tied team is eliminated.
  fb = evaluate(
    "football",
    { alpha: [1, 0], beta: [1, 0], gamma: [1, 0] },
    [
      finalGame("f4", "alpha", "gamma", "alpha"),
      finalGame("f5", "beta", "gamma", "beta"),
    ],
  );
  assert.equal(fb.rows[2].schoolId, "gamma", "the team that lost to both tied teams falls to the bottom");
  assert.equal(fb.rows[2].tieNote, "Tiebreaker: Step III — Eliminated (lost to all tied teams)");

  // Football Step IV: combined conference win percentage of opponents.
  fb = evaluate(
    "football",
    { alpha: [2, 0], beta: [2, 0], gamma: [1, 2], delta: [0, 3] },
    [
      finalGame("f6", "alpha", "gamma", "alpha"),
      finalGame("f7", "beta", "delta", "beta"),
    ],
  );
  assert.deepEqual(fb.rows.map((row) => row.schoolId), ["alpha", "beta", "gamma", "delta"]);
  assert.equal(fb.rows[0].tieNote, "Tiebreaker: Step IV — Opponents' conference win percentage");
  assert.equal(fb.tieGroups[0].resolved, true);
  assert.equal(fb.tieGroups[0].explanation.split("Step IV").length - 1, 1, "repeated trail text is removed");

  // Football Step II restart: the remaining teams restart at Step I/II for
  // their own tie, and a second team can advance without playing the first.
  fb = evaluate(
    "football",
    { alpha: [2, 2], beta: [2, 2], gamma: [2, 2], delta: [2, 2] },
    [
      finalGame("f12", "alpha", "beta", "alpha"),
      finalGame("f13", "alpha", "gamma", "alpha"),
      finalGame("f14", "alpha", "delta", "alpha"),
      finalGame("f15", "beta", "gamma", "beta"),
      finalGame("f16", "beta", "delta", "beta"),
    ],
  );
  assert.deepEqual(
    fb.rows.slice(0, 2).map((row) => [row.schoolId, row.seedLabel, row.tieNote]),
    [
      ["alpha", "1", "Tiebreaker: Step II — Defeated all other tied teams"],
      ["beta", "2", "Tiebreaker: Step II — Defeated all other tied teams"],
    ],
    "after the first Step II winner, the remaining teams restart and can advance another sweeper",
  );
  assert.deepEqual(
    fb.rows.slice(2).map((row) => [row.schoolId, row.seedLabel]),
    [["delta", "T3"], ["gamma", "T3"]],
    "teams still level after the restarts stay tied instead of using the old group order",
  );

  // Football Step I orders the tied teams, then a tied bucket restarts at Step I
  // among itself and reaches the unresolved SportSource step.
  fb = evaluate(
    "football",
    { alpha: [3, 2], beta: [3, 2], gamma: [3, 2], delta: [3, 2] },
    [
      finalGame("f17", "alpha", "beta", "alpha"),
      finalGame("f18", "alpha", "gamma", "alpha"),
      finalGame("f19", "alpha", "delta", "alpha"),
      finalGame("f20", "beta", "gamma", "beta"),
      finalGame("f21", "gamma", "delta", "gamma"),
      finalGame("f22", "delta", "beta", "delta"),
    ],
  );
  assert.equal(fb.rows[0].schoolId, "alpha", "the Step I leader takes the first seed");
  assert.equal(fb.rows[0].seedLabel, "1");
  assert.deepEqual(
    fb.rows.slice(1).map((row) => [row.schoolId, row.seedLabel]),
    [["beta", "T2"], ["delta", "T2"], ["gamma", "T2"]],
    "the tied Step I bucket restarts among its own teams and reaches Step V unresolved",
  );
  assert.match(fb.tieGroups[0].explanation, /Step I/);
  assert.match(fb.tieGroups[0].explanation, /Step V/);

  // Football round robin: all 1-1 with equal opponent records reaches Step V and is flagged.
  fb = evaluate(
    "football",
    { alpha: [1, 1], beta: [1, 1], gamma: [1, 1] },
    [
      finalGame("f8", "alpha", "beta", "alpha"),
      finalGame("f9", "beta", "gamma", "beta"),
      finalGame("f10", "gamma", "alpha", "gamma"),
    ],
  );
  assert.equal(fb.tieGroups.length, 1);
  assert.equal(fb.tieGroups[0].resolved, false);
  assert.match(fb.tieGroups[0].step, /SportSource/);
  assert.deepEqual(fb.rows.map((row) => row.seedLabel), ["T1", "T1", "T1"]);

  // Basketball two-team tie: Step A head-to-head.
  let bb = evaluate(
    "mbball",
    { alpha: [2, 0], beta: [2, 0] },
    [finalGame("b1", "alpha", "beta", "alpha")],
  );
  assert.deepEqual(bb.rows.map((row) => row.schoolId), ["alpha", "beta"]);
  assert.equal(bb.rows[0].tieNote, "Tiebreaker: Step A — Head-to-head");

  // Basketball two-team tie: split head-to-head, then Step B ranked common opponents.
  // Scaled version of the MAC's 2022 women's basketball example.
  bb = evaluate(
    "mbball",
    {
      toledo: [5, 0],
      buffalo: [3, 2],
      akron: [2, 3],
      niu: [1, 4],
      ballstate: [1, 4],
    },
    [
      finalGame("b2", "niu", "ballstate", "niu"),
      finalGame("b3", "ballstate", "niu", "ballstate"),
      finalGame("b4", "toledo", "niu", "toledo"),
      finalGame("b5", "toledo", "ballstate", "toledo"),
      finalGame("b6", "niu", "buffalo", "niu"),
      finalGame("b7", "ballstate", "buffalo", "ballstate"),
      finalGame("b8", "niu", "akron", "niu"),
      finalGame("b9", "akron", "ballstate", "akron"),
    ],
  );
  const niuRow = bb.rows.find((row) => row.schoolId === "niu")!;
  const ballStateRow = bb.rows.find((row) => row.schoolId === "ballstate")!;
  assert.ok(niuRow.seedStart < ballStateRow.seedStart, "NIU wins the common-opponent tiebreaker at Step B");
  assert.equal(niuRow.tieNote, "Tiebreaker: Step B — Ranked common opponents");
  assert.match(bb.tieGroups[0].explanation, /vs akron/);

  // Basketball multiple tie: Step E orders the tied teams by their games against each other.
  bb = evaluate(
    "mbball",
    { alpha: [2, 1], beta: [2, 1], gamma: [2, 1] },
    [
      finalGame("b10", "alpha", "beta", "alpha"),
      finalGame("b11", "alpha", "gamma", "alpha"),
      finalGame("b12", "beta", "gamma", "beta"),
    ],
  );
  assert.deepEqual(bb.rows.map((row) => row.schoolId), ["alpha", "beta", "gamma"]);
  assert.ok(bb.rows.every((row) => row.tieNote === "Tiebreaker: Step E — Record among tied teams"));

  // Basketball multiple tie: when Step E leaves two tied, the two-team procedure runs.
  bb = evaluate(
    "mbball",
    { alpha: [3, 2], beta: [3, 2], gamma: [3, 2] },
    [
      finalGame("b13", "alpha", "beta", "alpha"),
      finalGame("b14", "alpha", "gamma", "alpha"),
      finalGame("b15", "beta", "gamma", "beta"),
      finalGame("b16", "gamma", "beta", "gamma"),
    ],
  );
  assert.equal(bb.rows[0].schoolId, "alpha");
  assert.equal(bb.rows[0].tieNote, "Tiebreaker: Step E — Record among tied teams");
  assert.equal(bb.rows[1].seedLabel, "T2", "Step E leaves beta and gamma tied for second");
  assert.equal(bb.tieGroups[0].resolved, false);
  assert.equal(bb.tieGroups[0].step, "Coin flip", "the two-team procedure runs and reaches the coin flip");
  assert.match(bb.tieGroups[0].explanation, /Step A/);
  assert.match(bb.tieGroups[0].explanation, /Step B/);

  // Basketball multiple tie: three teams level after Step E stay flagged for the coin flip.
  bb = evaluate(
    "mbball",
    { alpha: [2, 1], beta: [2, 1], gamma: [2, 1] },
    [
      finalGame("b17", "alpha", "beta", "alpha"),
      finalGame("b18", "beta", "gamma", "beta"),
      finalGame("b19", "gamma", "alpha", "gamma"),
    ],
  );
  assert.equal(bb.tieGroups[0].resolved, false);
  assert.equal(bb.tieGroups[0].step, "Coin flip");
  assert.match(bb.tieGroups[0].explanation, /three|3 teams|teams still tied/i);

  // Basketball bracket and qualification labels use the 2027 top-eight format.
  bb = evaluate(
    "mbball",
    {
      t1: [9, 1], t2: [8, 1], t3: [7, 1], t4: [6, 1], t5: [5, 1],
      t6: [4, 1], t7: [3, 1], t8: [2, 1], t9: [1, 1], t10: [0, 1],
    },
    [],
  );
  const seed = (n: number) => bb.rows.find((row) => row.seedStart === n)!;
  assert.equal(seed(1).qualificationLabel, "Top 8 · Semifinal bye");
  assert.equal(seed(3).qualificationLabel, "Top 8 · Quarterfinal bye");
  assert.equal(seed(5).qualificationLabel, "Top 8 · First round");
  assert.equal(seed(8).qualificationLabel, "Top 8 · First round");
  assert.equal(seed(9).qualificationLabel, "Outside top 8");
  assert.ok(bb.bracket);
  assert.equal(bb.bracket.firstRound[0].high.seed, 5);
  assert.equal(bb.bracket.firstRound[0].low.seed, 8);
  assert.equal(bb.bracket.firstRound[1].high.seed, 6);
  assert.equal(bb.bracket.firstRound[1].low.seed, 7);
  assert.equal(bb.bracket.quarterfinals[0].low.seed, 4);
  assert.equal(bb.bracket.quarterfinals[1].low.seed, 3);
  assert.equal(bb.bracket.semifinals[0].low.seed, 1);
  assert.equal(bb.bracket.semifinals[1].low.seed, 2);

  // No conference games (women's basketball before Jan. 2): no invented seeds.
  const wb = evaluate(
    "wbball",
    { alpha: [0, 0], beta: [0, 0], gamma: [0, 0] },
    [scheduledGame("w1", "alpha", "beta")],
  );
  assert.equal(wb.noConferenceGames, true);
  assert.ok(wb.rows.every((row) => row.seedLabel === "—" && row.qualifies === null));
  assert.ok(wb.bracket?.firstRound.every((game) => game.high.tbd && game.low.tbd));

  // Picks add one win and one loss; picks on final games are ignored.
  const picked = evaluate(
    "mbball",
    { alpha: [2, 0], beta: [1, 1], gamma: [1, 1], delta: [0, 2] },
    [
      finalGame("p1", "alpha", "beta", "alpha"),
      scheduledGame("p2", "gamma", "delta"),
      scheduledGame("p3", "alpha", "gamma"),
    ],
    { p1: "beta", p2: "gamma" },
  );
  const pickedGamma = picked.rows.find((row) => row.schoolId === "gamma")!;
  const pickedAlpha = picked.rows.find((row) => row.schoolId === "alpha")!;
  assert.equal(picked.pickedGames, 1);
  assert.equal(picked.unpickedGames, 1);
  assert.equal(pickedGamma.wins, 2, "the picked winner gains one win");
  assert.equal(pickedGamma.losses, 1);
  assert.equal(pickedAlpha.wins, 2, "a pick on an already-final game is ignored");
  assert.equal(pickedAlpha.losses, 0);
  // Football Step IV leaves a tied pair that played each other; the pair goes
  // back to Step I, so the head-to-head result sets their order.
  fb = evaluate(
    "football",
    { alpha: [1, 1], beta: [1, 1], gamma: [1, 1] },
    [finalGame("f11", "beta", "gamma", "beta")],
  );
  assert.deepEqual(
    fb.rows.map((row) => row.schoolId),
    ["beta", "gamma", "alpha"],
    "teams level after Step IV restart at Step I among themselves",
  );
  assert.match(fb.tieGroups[0].explanation, /Step IV/);
  assert.match(fb.tieGroups[0].explanation, /Step I/);
  console.log("ok - #MSCnarios applies official MAC football and basketball tiebreakers and flags unresolved steps");

  // -------------------------------------------------------------------------
  // 11. Conference schedule verification checks official counts and coverage.
  // -------------------------------------------------------------------------
  const scheduleTeams = Array.from({ length: 12 }, (_, index) => `team${index}`);
  const scheduleStandings: Array<{
    id: string;
    schoolId: string;
    sportId: string;
    conference: { wins: number; losses: number; ties: number; winningPercentage: number };
    overall: { wins: number; losses: number; ties: number; winningPercentage: number };
  }> = scheduleTeams.map((schoolId) => ({
    id: schoolId,
    schoolId,
    sportId: "mbball",
    conference: { wins: 0, losses: 0, ties: 0, winningPercentage: 0 },
    overall: { wins: 0, losses: 0, ties: 0, winningPercentage: 0 },
  }));
  const validMbbGames: scenarioEngine.ScenarioGame[] = [];
  const validCoverage = new Map<string, Set<string>>();
  let scheduleGameNumber = 0;
  for (let i = 0; i < scheduleTeams.length; i += 1) {
    for (let j = i + 1; j < scheduleTeams.length; j += 1) {
      for (const home of [scheduleTeams[i], scheduleTeams[j]]) {
        scheduleGameNumber += 1;
        const id = `test-mbb-${scheduleGameNumber}`;
        const away = home === scheduleTeams[i] ? scheduleTeams[j] : scheduleTeams[i];
        validMbbGames.push({
          id,
          date: new Date(Date.UTC(2027, 0, 2 + (scheduleGameNumber % 60), 19)).toISOString(),
          homeTeamId: home,
          awayTeamId: away,
          status: "scheduled",
        });
        validCoverage.set(id, new Set([home, away]));
      }
    }
  }
  assert.equal(validMbbGames.length, 132);
  const validVerification = scenarioService.verifyScenarioSchedule(
    "mbball",
    validMbbGames,
    scheduleStandings,
    { coverage: validCoverage },
  );
  assert.equal(validVerification.verified, true, "a full 12-team double round robin passes verification");
  const shortSchedule = scenarioService.verifyScenarioSchedule(
    "mbball",
    validMbbGames.slice(0, -1),
    scheduleStandings,
    { coverage: validCoverage },
  );
  assert.equal(shortSchedule.verified, false, "a missing conference game fails verification");
  assert.ok(shortSchedule.mismatches.some((line) => line.includes("131")), "the game count mismatch is named");
  assert.ok(
    shortSchedule.mismatches.some((line) => line.includes("official MAC schedule has 22")),
    "the per-team game count mismatch is named",
  );
  const partialCoverage = new Map(validCoverage);
  const oneId = validMbbGames[0].id;
  partialCoverage.set(oneId, new Set([validMbbGames[0].homeTeamId]));
  const missingSchool = scenarioService.verifyScenarioSchedule(
    "mbball",
    validMbbGames,
    scheduleStandings,
    { coverage: partialCoverage },
  );
  assert.equal(missingSchool.verified, false);
  assert.ok(
    missingSchool.mismatches.some((line) => line.includes("is missing from")),
    "a game missing from one school's schedule is flagged",
  );
  const wrongDateGames = validMbbGames.map((game, index) =>
    index === 0 ? { ...game, date: "2026-11-20T00:00:00.000Z" } : game,
  );
  const wrongDate = scenarioService.verifyScenarioSchedule(
    "mbball",
    wrongDateGames,
    scheduleStandings,
    { coverage: validCoverage },
  );
  assert.ok(
    wrongDate.mismatches.some((line) => line.includes("outside the conference regular-season window")),
    "a game outside the season window is flagged",
  );
  const tiedFinalGames = validMbbGames.map((game, index) =>
    index === 0 ? { ...game, status: "final" as const, homeScore: 70, awayScore: 70 } : game,
  );
  const tiedFinal = scenarioService.verifyScenarioSchedule(
    "mbball",
    tiedFinalGames,
    scheduleStandings,
    { coverage: validCoverage },
  );
  assert.ok(
    tiedFinal.mismatches.some((line) => line.includes("tied score")),
    "a tied final score is flagged",
  );
  const badStandings = scheduleStandings.map((entry, index) =>
    index === 0 ? { ...entry, conference: { ...entry.conference, wins: 1 } } : entry,
  );
  const recordMismatch = scenarioService.verifyScenarioSchedule(
    "mbball",
    validMbbGames,
    badStandings,
    { coverage: validCoverage },
  );
  assert.equal(recordMismatch.verified, false, "a standings record mismatch is flagged");
  assert.ok(recordMismatch.mismatches.some((line) => line.includes("MAC standings") && line.includes("game results")));
  const conflictFlagged = scenarioService.verifyScenarioSchedule(
    "mbball",
    validMbbGames,
    scheduleStandings,
    { coverage: validCoverage, conflicts: ["Event test-mbb-1 has conflicting final scores."] },
  );
  assert.equal(conflictFlagged.verified, false, "cross-schedule conflicts fail verification");
  console.log("ok - conference schedule verification checks official counts, coverage, window, scores and standings");

  // -------------------------------------------------------------------------
  // 12. Verified scoreboard snapshots survive a server restart.
  // -------------------------------------------------------------------------
  await scoreboardStore.clearScoreboardSnapshots();
  scoreboardService.resetScoreboardSnapshotsForTests();
  const savedAt = Date.now();
  await scoreboardStore.saveScoreboardSnapshot({
    key: "espn:football:auto",
    source: "espn",
    sportId: "football",
    games: [
      {
        id: "espn-persist-1",
        sportId: "football",
        homeTeamId: "toledo",
        awayTeamId: "ohio",
        homeTeamName: "Toledo",
        awayTeamName: "Ohio",
        homeTeamScore: 24,
        awayTeamScore: 21,
        startTime: new Date(savedAt - 3 * 60 * 60 * 1000).toISOString(),
        scheduledTime: new Date(savedAt - 3 * 60 * 60 * 1000).toISOString(),
        status: "final",
        dataSource: "espn",
        lastUpdated: new Date(savedAt).toISOString(),
      },
    ],
    fetchedAt: savedAt,
    lastSuccessAt: savedAt,
  });
  await sqlite.closeDatabase();
  scoreboardService.resetScoreboardSnapshotsForTests();
  await scoreboardService.hydrateScoreboardSnapshotsForTests();
  const rehydrated = scoreboardService.getCachedScoreboardSnapshot("espn", "football");
  assert.deepEqual(
    rehydrated?.gameIds,
    ["espn-persist-1"],
    "a verified scoreboard snapshot is loaded after a database close and reopen",
  );
  assert.equal(rehydrated?.lastSuccessAt, savedAt);
  await scoreboardStore.clearScoreboardSnapshots();
  scoreboardService.resetScoreboardSnapshotsForTests();
  console.log("ok - verified scoreboard snapshots survive a server restart");

  // -------------------------------------------------------------------------
  // 13. Shared game links survive a server restart.
  // -------------------------------------------------------------------------
  await gameCacheStore.clearCachedGames();
  gameScheduleService.resetForTests();
  const sharedCalendarId = "mac-shared-restart-1";
  const sharedProviderId = "espn-shared-restart-1";
  const sharedStart = new Date(savedAt - 2 * 60 * 60 * 1000).toISOString();
  gameScheduleService.cacheGames([
    {
      id: sharedCalendarId,
      sportId: "football",
      homeTeamId: "toledo",
      awayTeamId: "ohio",
      homeTeamName: "Toledo",
      awayTeamName: "Ohio",
      startTime: sharedStart,
      scheduledTime: sharedStart,
      status: "scheduled",
      dataSource: "mac",
      links: { s_audio: "https://example.test/radio" },
    } as never,
    {
      id: sharedProviderId,
      sportId: "football",
      homeTeamId: "toledo",
      awayTeamId: "ohio",
      homeTeamName: "Toledo",
      awayTeamName: "Ohio",
      startTime: sharedStart,
      scheduledTime: sharedStart,
      status: "final",
      homeTeamScore: 24,
      awayTeamScore: 21,
      dataSource: "espn",
      lastUpdated: new Date(savedAt).toISOString(),
    } as never,
  ]);
  await gameScheduleService.flushWrites();
  await sqlite.closeDatabase();
  gameScheduleService.resetForTests();
  await gameScheduleService.initialize();
  const restoredCalendar = gameScheduleService.getGameById(sharedCalendarId);
  assert.equal(restoredCalendar?.links?.s_audio, "https://example.test/radio", "a calendar game link survives a restart");
  assert.equal(restoredCalendar?.sportId, "football");
  const restoredProvider = gameScheduleService.getGameById(sharedProviderId);
  assert.equal(restoredProvider?.status, "final", "a provider game survives a restart");
  assert.equal(restoredProvider?.homeTeamScore, 24);
  assert.equal(restoredProvider?.awayTeamScore, 21);
  assert.ok(
    gameScheduleService.getRecentGames(36).some((game) => game.id === sharedProviderId),
    "restored games appear in the recent game list",
  );
  await gameCacheStore.clearCachedGames();
  gameScheduleService.resetForTests();
  console.log("ok - shared game links survive a server restart");

  // -------------------------------------------------------------------------
  // 14. Simultaneous readers share one provider call per scoreboard.
  // -------------------------------------------------------------------------
  const flight = createSingleFlight<string, string>();
  let flightCalls = 0;
  let releaseFlight!: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseFlight = resolve;
  });
  const sharedTask = async () => {
    flightCalls += 1;
    await gate;
    return "scores";
  };
  const simultaneous = Array.from({ length: 25 }, () =>
    flight.run("espn:football:20261221", sharedTask),
  );
  assert.equal(flightCalls, 1, "25 simultaneous readers start one provider request");
  assert.equal(flight.size, 1);
  releaseFlight();
  assert.ok((await Promise.all(simultaneous)).every((value) => value === "scores"));
  await Promise.resolve();
  assert.equal(flightCalls, 1);
  assert.equal(flight.size, 0, "the shared request is cleared when it finishes");
  let retries = 0;
  await assert.rejects(
    flight.run("retry-key", async () => {
      retries += 1;
      throw new Error("provider down");
    }),
    /provider down/,
  );
  await Promise.resolve();
  assert.equal(flight.size, 0, "a failed request is cleared for the next reader");
  assert.equal(await flight.run("retry-key", async () => "recovered"), "recovered");
  assert.equal(retries, 1);
  assert.equal(
    await flight.run("other-key", async () => "other"),
    "other",
    "a different scoreboard is not blocked by another key",
  );
  console.log("ok - simultaneous readers share one provider call and retry after failure");

  // -------------------------------------------------------------------------
  // 15. Security flags save one row per failed check, clamp future times,
  //     drop expired rows before reads and rebuild the table after a reopen.
  // -------------------------------------------------------------------------
  const futureTime = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const savedFlags = await securityFlags.recordSecurityFlags({
    deviceId: "test-device-security-1",
    platform: "android",
    appVersion: "1.0",
    findings: [
      { check: "root", detectedAt: futureTime },
      { check: "debugger", detectedAt: futureTime },
    ],
  });
  assert.equal(savedFlags?.ids.length, 2, "one row is saved for each failed check");
  const listedFlags = (await securityFlags.getRecentSecurityFlags(200)).filter(
    (flag) => flag.deviceId === "test-device-security-1",
  );
  assert.equal(listedFlags.length, 2);
  assert.ok(
    listedFlags.every((flag) => flag.detectedAt === savedFlags?.receivedAt),
    "a future check time is stored as the time the server received the flag",
  );

  const repeatFlags = await securityFlags.recordSecurityFlags({
    deviceId: "test-device-security-1",
    platform: "android",
    findings: [
      { check: "root", detectedAt: new Date().toISOString() },
      { check: "root", detectedAt: new Date().toISOString() },
    ],
  });
  assert.equal(repeatFlags.ids.length, 0, "a repeated check inside the 24 hour window is not saved again");
  const afterRepeat = (await securityFlags.getRecentSecurityFlags(200)).filter(
    (flag) => flag.deviceId === "test-device-security-1",
  );
  assert.equal(afterRepeat.length, 2, "the repeated check adds no new row");
  assert.equal((await securityFlags.getSecurityFlagSummary()).devices, 1);
  assert.equal((await securityFlags.getSecurityFlagSummary()).total, 2);

  assert.equal(await sqlite.initDatabase(), true, "the durable store is open for the security flag check");
  const oldFlagTime = new Date(Date.now() - 181 * 24 * 60 * 60 * 1000).toISOString();
  await sqlite.dbRun(
    "INSERT INTO security_flags (device_id, platform, check_name, app_version, detected_at, received_at) VALUES (?, ?, ?, ?, ?, ?)",
    ["test-device-security-old", "ios", "jailbreak", null, oldFlagTime, oldFlagTime],
  );
  assert.equal(
    (await securityFlags.getRecentSecurityFlags(200)).some(
      (flag) => flag.deviceId === "test-device-security-old",
    ),
    false,
    "an expired flag is not listed",
  );
  assert.equal(
    (await securityFlags.getSecurityFlagSummary()).devices,
    1,
    "an expired flag is not counted",
  );

  await sqlite.closeDatabase();
  process.env.DATA_DB_PATH = path.join(tempDir, "fresh-security.sqlite");
  assert.equal(
    (await securityFlags.getSecurityFlagSummary()).total,
    0,
    "the flag table is created again on a fresh database after a reopen",
  );
  assert.equal(
    (
      await securityFlags.recordSecurityFlags({
        deviceId: "test-device-security-2",
        platform: "ios",
        findings: [{ check: "jailbreak", detectedAt: new Date().toISOString() }],
      })
    ).ids.length,
    1,
    "a flag can be saved on a fresh database after a reopen",
  );
  console.log("ok - security flags save, clamp, expire and rebuild the table");

  // -------------------------------------------------------------------------
  // 16. The feedback email carries the build details the reader can edit, and
  //     no device ID or query string from a shared link.
  // -------------------------------------------------------------------------
  const feedbackLink = buildFeedbackMailto({
    email: "Mobilemaction@gmail.com",
    version: "1.0.0",
    platform: "android",
    pathname: "/standings",
    viewport: "390x844",
  });
  assert.ok(feedbackLink.startsWith("mailto:Mobilemaction%40gmail.com?subject="), "the feedback link opens a mail draft");
  const feedbackBody = decodeURIComponent(feedbackLink.split("body=")[1] ?? "");
  assert.match(feedbackBody, /App version: 1\.0\.0/);
  assert.match(feedbackBody, /Platform: android/);
  assert.match(feedbackBody, /Screen: \/standings/);
  assert.match(feedbackBody, /Screen size: 390x844/);
  assert.doesNotMatch(feedbackBody, /deviceId|mac-device-id/i, "the feedback draft holds no device ID");
  console.log("ok - feedback email shows version, platform and screen size without device IDs");

  // -------------------------------------------------------------------------
  // 17. The score refresh label uses only the server's successful read time.
  // -------------------------------------------------------------------------
  const tenMinutesAgo = new Date(now - 10 * 60 * 1000).toISOString();
  assert.equal(
    latestScoreSuccessAt([{ updatedAt: null, lastSuccessAt: null }]),
    null,
    "a failed score answer has no refresh time, even after a fresh client request",
  );
  assert.equal(
    latestScoreSuccessAt([{ updatedAt: undefined, lastSuccessAt: undefined }]),
    null,
    "a missing score timestamp is not filled with the device clock",
  );
  assert.equal(
    latestScoreSuccessAt([{ updatedAt: tenMinutesAgo, lastSuccessAt: tenMinutesAgo }]),
    tenMinutesAgo,
    "a stale answer keeps the time of the last successful read",
  );
  assert.equal(
    latestScoreSuccessAt([
      { updatedAt: null, lastSuccessAt: tenMinutesAgo },
      { updatedAt: new Date(now).toISOString(), lastSuccessAt: null },
    ]),
    new Date(now).toISOString(),
    "the newest server success time across score feeds is shown",
  );
  console.log("ok - score refresh time comes from successful server reads, not the device clock");

  // -------------------------------------------------------------------------
  // 18. NCAA box scores fall back to the official feed and a saved copy.
  // -------------------------------------------------------------------------
  const sampleBoxscore = {
    teams: [
      { teamId: 1, isHome: true, teamName: "Home" },
      { teamId: 2, isHome: false, teamName: "Away" },
    ],
    teamBoxscore: [
      { teamId: 1, teamStats: { __typename: "TeamStatsBasketball", points: 70 } },
      { teamId: 2, teamStats: { __typename: "TeamStatsBasketball", points: 60 } },
    ],
  };
  const pregameBoxscore = {
    teams: sampleBoxscore.teams,
    teamBoxscore: [
      { teamId: 1, teamStats: { __typename: "TeamStatsBasketball" } },
      { teamId: 2, teamStats: { __typename: "TeamStatsBasketball" } },
    ],
  };
  const boxscoreCalls: string[] = [];
  const isMirrorCall = (url: string) => !url.includes("sdataprod.ncaa.com");
  try {
    // A healthy mirror answers in one call; the official fallback is not used.
    ncaaBoxscore.setNcaaBoxscoreHttpGetForTests(async (url) => {
      boxscoreCalls.push(url);
      return isMirrorCall(url)
        ? { status: 200, data: sampleBoxscore }
        : { status: 500, data: null };
    });
    const primary = await ncaaBoxscore.fetchNcaaBoxscore("9900001");
    assert.equal(primary.teams.length, 2);
    assert.equal(boxscoreCalls.length, 1, "a healthy mirror does not call the fallback");

    // Mirror 502: the official NCAA feed supplies the same box score shape.
    boxscoreCalls.length = 0;
    ncaaBoxscore.setNcaaBoxscoreHttpGetForTests(async (url) => {
      boxscoreCalls.push(url);
      return isMirrorCall(url)
        ? { status: 502, data: null }
        : { status: 200, data: { data: { boxscore: sampleBoxscore } } };
    });
    const fallback = await ncaaBoxscore.fetchNcaaBoxscore("9900002");
    assert.equal(fallback.teams.length, 2);
    assert.equal(fallback.teamBoxscore.length, 2);
    assert.equal(boxscoreCalls.length, 2, "the mirror failure falls back to the official feed");
    assert.ok(boxscoreCalls.some((url) => url.includes("sdataprod")), "the official NCAA feed is called");

    // A game that has not started has no stats yet: answer 404, not 502.
    ncaaBoxscore.setNcaaBoxscoreHttpGetForTests(async (url) => {
      if (isMirrorCall(url)) return { status: 502, data: null };
      return { status: 200, data: { data: { boxscore: pregameBoxscore } } };
    });
    await assert.rejects(
      () => ncaaBoxscore.fetchNcaaBoxscore("9900003"),
      (error: any) => error instanceof ncaaBoxscore.NcaaBoxscoreError && error.statusCode === 404,
      "a game without box score stats answers 404, not a provider failure",
    );

    // Both live sources fail: the saved copy is served marked stale.
    ncaaBoxscore.setNcaaBoxscoreHttpGetForTests(async () => ({ status: 502, data: null }));
    const stale = (await ncaaBoxscore.fetchNcaaBoxscore("9900002")) as any;
    assert.equal(stale.stale, true, "a saved box score is marked stale during an outage");
    assert.equal(stale.teams.length, 2);
    assert.equal(typeof stale.lastSuccessAt, "string");

    // With no saved copy, both sources failing is a 502 feed error.
    await assert.rejects(
      () => ncaaBoxscore.fetchNcaaBoxscore("9900004"),
      (error: any) => error instanceof ncaaBoxscore.NcaaBoxscoreError && error.statusCode === 502,
      "a cold double failure is reported as a feed failure",
    );
  } finally {
    ncaaBoxscore.setNcaaBoxscoreHttpGetForTests(null);
  }
  console.log("ok - NCAA box scores use the mirror, official fallback and saved copy");

  // -------------------------------------------------------------------------
  // 19. Beta monitoring keeps anonymous counts, retention and feedback.
  // -------------------------------------------------------------------------
  await betaStore.clearBetaMonitoringForTests();
  const dayOne = new Date("2026-12-20T12:00:00.000Z");
  const dayTwo = new Date("2026-12-21T12:00:00.000Z");
  const dayEight = new Date("2026-12-27T12:00:00.000Z");
  const installOne = "beta-test-install-0001";
  const installTwo = "beta-test-install-0002";
  await betaStore.recordBetaEvent(
    { installId: installOne, platform: "ios", appVersion: "1.0.0", event: "app_open" },
    dayOne,
  );
  await betaStore.recordBetaEvent(
    { installId: installOne, platform: "ios", appVersion: "1.0.0", event: "screen_view", feature: "scores" },
    dayOne,
  );
  await betaStore.recordBetaEvent(
    { installId: installTwo, platform: "android", appVersion: "1.0.0", event: "app_open" },
    dayOne,
  );
  await betaStore.recordBetaEvent(
    { installId: installOne, platform: "ios", appVersion: "1.0.0", event: "app_open" },
    dayTwo,
  );
  await betaStore.recordBetaEvent(
    { installId: installOne, platform: "ios", appVersion: "1.0.0", event: "app_open" },
    dayEight,
  );
  const betaMetrics = await betaStore.getBetaMetrics(new Date("2026-12-27T18:00:00.000Z"));
  assert.equal(betaMetrics.activeToday, 1, "today's active beta installs are counted once");
  assert.equal(betaMetrics.monthlyActive, 2, "monthly active beta installs are unique across 30 days");
  assert.equal(betaMetrics.dailyActive.length, 30, "the metrics show 30 daily buckets");
  assert.equal(betaMetrics.retention.d1.eligibleUsers, 2);
  assert.equal(betaMetrics.retention.d1.retainedUsers, 1, "D1 retention counts the install that came back");
  assert.equal(betaMetrics.retention.d1.rate, 50);
  assert.equal(betaMetrics.retention.d7.retainedUsers, 1, "D7 retention counts the install active on day 7");
  const scoresUse = betaMetrics.featureUsage.find((entry: any) => entry.feature === "scores");
  assert.equal(scoresUse?.events, 1);
  assert.equal(scoresUse?.users, 1);
  const rawInstallRows = await sqlite.dbAll<{ install_hash: string }>(
    "SELECT install_hash FROM beta_activity LIMIT 1",
  );
  assert.match(rawInstallRows[0]?.install_hash ?? "", /^[0-9a-f]{32}$/, "the stored beta id is a hash");
  assert.notEqual(rawInstallRows[0]?.install_hash, installOne, "the raw beta id is not stored");
  await betaStore.recordBetaCrash(
    {
      platform: "android",
      appVersion: "1.0.0",
      screen: "scores",
      message: "Test crash message",
      stack: "Error: Test crash message\n at test",
    },
    dayTwo,
  );
  const feedbackId = await betaStore.submitBetaFeedback(
    { platform: "ios", appVersion: "1.0.0", screen: "settings", message: "The beta feedback form works." },
    dayTwo,
  );
  assert.ok(feedbackId > 0);
  const betaAfterReports = await betaStore.getBetaMetrics(new Date("2026-12-27T18:00:00.000Z"));
  assert.equal(betaAfterReports.crashCount, 1);
  assert.equal(betaAfterReports.feedbackCount, 1);
  const crashes = await betaStore.getRecentBetaCrashes();
  assert.equal(crashes[0]?.message, "Test crash message");
  assert.equal("installId" in (crashes[0] ?? {}), false, "crash reports hold no install id");
  const feedbackRows = await betaStore.getRecentBetaFeedback();
  assert.equal(feedbackRows[0]?.message, "The beta feedback form works.");
  assert.equal("installId" in (feedbackRows[0] ?? {}), false, "feedback holds no install id");

  // Crash reports strip personal and secret text before storage.
  const sensitiveMessage =
    "Crash for jane@example.com Bearer abcdef1234567890 key=supersecret https://example.com/game?id=42 550e8400-e29b-41d4-a716-446655440000 192.168.1.20";
  const redactedText = betaShared.redactBetaText(sensitiveMessage);
  for (const secret of ["jane@example.com", "abcdef1234567890", "supersecret", "id=42", "550e8400", "192.168.1.20"]) {
    assert.equal(redactedText.includes(secret), false, `redaction removes ${secret}`);
  }
  assert.ok(redactedText.includes("[email]"));
  assert.ok(redactedText.includes("https://example.com/game"));
  assert.ok(redactedText.includes("[ip]"));
  assert.ok(redactedText.includes("[id]"));
  await betaStore.recordBetaCrash(
    {
      platform: "ios",
      appVersion: "1.0.0",
      screen: "settings",
      message: sensitiveMessage,
      stack: "Error: crash\n at https://cdn.example.com/app.js?token=xyz\n at 10.0.0.5",
    },
    dayTwo,
  );
  const redactedCrashes = await betaStore.getRecentBetaCrashes();
  const redactedCrash = redactedCrashes[0];
  assert.ok(redactedCrash?.message.includes("[email]"), "stored crash message is redacted");
  assert.equal(redactedCrash?.message.includes("jane@example.com"), false);
  assert.equal(redactedCrash?.message.includes("supersecret"), false);
  assert.equal(redactedCrash?.stack?.includes("token=xyz"), false, "stored crash stack drops query values");
  assert.equal(redactedCrash?.stack?.includes("10.0.0.5"), false, "stored crash stack drops IP addresses");

  // A resumed app on a new UTC day starts a fresh session; the same day does not.
  assert.equal(betaShared.betaDayKey(new Date("2026-12-24T23:59:59.000Z")), "2026-12-24");
  assert.equal(
    betaShared.betaNeedsNewSessionDay("2026-12-24", new Date("2026-12-25T00:00:01.000Z")),
    true,
    "a new UTC day needs a new beta session",
  );
  assert.equal(
    betaShared.betaNeedsNewSessionDay("2026-12-25", new Date("2026-12-25T23:59:59.000Z")),
    false,
    "the same UTC day keeps the current beta session",
  );
  assert.equal(
    betaShared.betaShouldStartSession("2026-12-25", new Date("2026-12-25T12:00:00.000Z"), false),
    false,
    "staying visible on the same day keeps the session",
  );
  assert.equal(
    betaShared.betaShouldStartSession("2026-12-25", new Date("2026-12-25T12:00:00.000Z"), true),
    true,
    "returning from the background starts a new beta session",
  );
  assert.equal(
    betaShared.betaShouldStartSession("2026-12-24", new Date("2026-12-25T00:00:01.000Z"), false),
    true,
    "a new UTC day starts a new beta session even without a background event",
  );

  // The readable summary covers engagement, errors, feedback and feed health.
  const summaryText = betaSummaryFormat.formatBetaSummary({
    generatedAt: "2026-12-27T18:00:00.000Z",
    today: "2026-12-27",
    engagement: {
      activeToday: 3,
      monthlyActive: 12,
      dailyActive: [{ day: "2026-12-26", users: 2 }, { day: "2026-12-27", users: 3 }],
      retention: { d1: { eligibleUsers: 4, retainedUsers: 2, rate: 50 }, d7: { eligibleUsers: 0, retainedUsers: 0, rate: null } },
      featureUsage: [{ feature: "scores", users: 2, events: 4 }],
      platforms: [{ platform: "ios", users: 2 }],
    },
    errors: {
      crashCount: 1,
      recentCrashes: [{ occurredAt: "2026-12-26T10:00:00.000Z", platform: "ios", appVersion: "1.0.0", screen: "scores", message: "Test crash" }],
    },
    feedback: {
      feedbackCount: 1,
      recentFeedback: [{ createdAt: "2026-12-26T11:00:00.000Z", platform: "ios", appVersion: "1.0.0", screen: "settings", message: "Looks good" }],
    },
    feeds: [{ id: "espn", label: "ESPN scores", status: "ok", lastSuccessAt: "2026-12-27T17:00:00.000Z", consecutiveFailures: 0 }],
    feedSummary: { ok: 1, degraded: 0, down: 0, unknown: 0 },
    api: { totalRequests: 10, totalServerErrors: 0, totalClientErrors: 1 },
  });
  for (const heading of ["## Engagement", "## Errors", "## Feedback", "## Feed reliability", "## API requests"]) {
    assert.ok(summaryText.includes(heading), `summary includes ${heading}`);
  }
  assert.ok(summaryText.includes("Active today (2026-12-27): 3"));
  assert.ok(summaryText.includes("D1 retention: 50%"));
  assert.ok(summaryText.includes("Test crash"));
  assert.ok(summaryText.includes("Looks good"));
  assert.ok(summaryText.includes("ESPN scores"));
  const emptySummary = betaSummaryFormat.formatBetaSummary({});
  assert.ok(emptySummary.includes("Recent crashes: none"), "an empty summary is still readable");
  assert.ok(emptySummary.includes("not enough data yet"));

  // Scheduled retention removes expired usage, crash and feedback rows without
  // needing a new write, and keeps rows inside the retention window.
  await betaStore.clearBetaMonitoringForTests();
  const cleanupNow = new Date("2026-12-27T18:00:00.000Z");
  const keepInstall = "beta-test-install-0003";
  await betaStore.recordBetaEvent(
    { installId: keepInstall, platform: "web", appVersion: "1.0.0", event: "app_open" },
    dayOne,
  );
  await betaStore.recordBetaCrash(
    { platform: "web", appVersion: "1.0.0", screen: "today", message: "Recent crash" },
    dayOne,
  );
  await betaStore.submitBetaFeedback(
    { platform: "web", appVersion: "1.0.0", screen: "settings", message: "Recent feedback" },
    dayOne,
  );
  // Older timestamps are below the last cleanup time, so the write-time
  // throttle leaves them in place for pruneExpiredBetaData to remove.
  await betaStore.recordBetaEvent(
    { installId: "beta-test-install-old", platform: "web", appVersion: "1.0.0", event: "app_open" },
    new Date("2026-07-01T12:00:00.000Z"),
  );
  await betaStore.recordBetaCrash(
    { platform: "web", appVersion: "1.0.0", screen: "today", message: "Old crash" },
    new Date("2026-08-01T12:00:00.000Z"),
  );
  await betaStore.submitBetaFeedback(
    { platform: "web", appVersion: "1.0.0", screen: "settings", message: "Old feedback" },
    new Date("2026-08-01T12:00:00.000Z"),
  );
  const pruned = await betaStore.pruneExpiredBetaData(cleanupNow);
  assert.deepEqual(
    pruned,
    { activity: 1, crashes: 1, feedback: 1, total: 3 },
    "scheduled cleanup removes expired usage, crash and feedback rows",
  );
  const keptActivity = await sqlite.dbAll<{ day: string }>("SELECT day FROM beta_activity");
  assert.equal(keptActivity.length, 1, "recent usage rows stay after cleanup");
  assert.equal(keptActivity[0]?.day, "2026-12-20");
  const metricsAfterPrune = await betaStore.getBetaMetrics(cleanupNow);
  assert.equal(metricsAfterPrune.crashCount, 1, "recent crash rows stay after cleanup");
  assert.equal(metricsAfterPrune.feedbackCount, 1, "recent feedback rows stay after cleanup");
  const secondPrune = await betaStore.pruneExpiredBetaData(cleanupNow);
  assert.equal(secondPrune.total, 0, "a second cleanup removes nothing");
  await betaStore.clearBetaMonitoringForTests();

  assert.equal(betaShared.betaFeatureForPath("/"), "today");
  assert.equal(betaShared.betaFeatureForPath("/schools/toledo?x=1"), "schools");
  assert.equal(betaShared.betaFeatureForPath("/games/espn-1?listen=1"), "games");
  assert.equal(
    betaShared.betaFeatureForPath("/rivalries"),
    "other",
    "hidden screens stay out of feature metrics",
  );

  // API request metrics group dynamic ids into one route row.
  requestMetrics.resetRequestMetricsForTests();
  requestMetrics.recordRequestMetric("GET", "/api/games/espn-123456789", 200, 40);
  requestMetrics.recordRequestMetric("GET", "/api/games/ncaa-987654321", 500, 60);
  requestMetrics.recordRequestMetric("GET", "/api/schools/toledo/players?x=1", 200, 10);
  requestMetrics.recordRequestMetric("POST", "/api/beta/events", 400, 5);
  const apiMetrics = requestMetrics.getRequestMetrics();
  assert.equal(apiMetrics.totalRequests, 4);
  assert.equal(apiMetrics.totalServerErrors, 1);
  const gameRoute = apiMetrics.routes.find((entry: any) => entry.route === "/api/games/:game");
  assert.equal(gameRoute?.count, 2, "dynamic game ids share one API route metric");
  assert.equal(gameRoute?.errors, 1);
  assert.equal(gameRoute?.avgMs, 50);
  assert.equal(gameRoute?.maxMs, 60);
  assert.equal(gameRoute?.p50Ms, 40, "request metrics expose a median");
  assert.equal(gameRoute?.p95Ms, 60, "request metrics expose a p95 tail");
  assert.equal(gameRoute?.p99Ms, 60, "request metrics expose a p99 tail");
  assert.equal(typeof gameRoute?.p50Ms, "number");
  // The timing reservoir stays bounded while counts keep increasing.
  for (let index = 0; index < 700; index += 1) {
    requestMetrics.recordRequestMetric("GET", "/api/health", 200, index % 25);
  }
  const bounded = requestMetrics.getRequestMetrics().routes.find(
    (entry: any) => entry.route === "/api/health",
  );
  assert.equal(bounded?.count, 700);
  assert.ok(bounded?.p95Ms >= 0 && bounded?.p95Ms <= 25);
  assert.ok(apiMetrics.routes.some((entry: any) => entry.route === "/api/schools/:school/players"));
  requestMetrics.resetRequestMetricsForTests();
  console.log("ok - beta monitoring counts active users, retention, features, crashes and feedback");

  console.log("All service checks passed.");
} finally {
  await sqlite.closeDatabase();
  fs.rmSync(tempDir, { recursive: true, force: true });
}
