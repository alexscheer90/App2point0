/**
 * Focused checks for live scores and data reliability:
 * - provider outages keep the last verified copy, mark stale and recover;
 * - simultaneous live boards across sports share provider calls;
 * - board polls mark live games stale and clear the mark on recovery;
 * - verified finals cannot be overwritten by older, live or stale copies;
 * - duplicate, postponed, cancelled, overtime and doubleheader matching;
 * - a game refresh with no provider copy does not mark the game stale;
 * - final game links outlive the short-term cache, other games do not.
 *
 * Run with `npx tsx scripts/verify-live-scores.ts`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maction-live-"));
process.env.PUSH_STORE_PATH = path.join(tempDir, "push-store.json");

const gameMatching = await import("../shared/gameMatching");
const gameStatus = await import("../server/lib/gameStatus");
const scoreboard = await import("../server/services/scoreboardService");
const scoreboardStore = await import("../server/services/scoreboardStore");
const gameCacheStore = await import("../server/services/gameCacheStore");
const { gameScheduleService } = await import("../server/services/gameScheduleService");
const liveScore = await import("../server/services/liveScoreService");
const sqlite = await import("../server/lib/sqliteDb");
const liveMoments = await import("../client/src/lib/liveMoments");

type ScoreGame = import("../server/services/espnScoreboardService").ScoreGame;

const now = Date.now();
const start = new Date(now).toISOString();
const DATE = "20261224";

function makeScoreGame(
  overrides: Partial<ScoreGame> & { id: string; sportId: string },
): ScoreGame {
  return {
    homeTeamId: "toledo",
    awayTeamId: "ohio",
    homeTeamName: "Toledo Rockets",
    awayTeamName: "Ohio Bobcats",
    homeTeamScore: null,
    awayTeamScore: null,
    startTime: start,
    scheduledTime: start,
    status: "live",
    dataSource: "espn",
    stale: false,
    lastUpdated: new Date(now).toISOString(),
    ...overrides,
  };
}

try {
  // -------------------------------------------------------------------------
  // 1. Status mapping, overtime, duplicates and doubleheaders.
  // -------------------------------------------------------------------------
  assert.equal(
    gameStatus.mapEspnGameStatus({ state: "in", description: "Overtime", detail: "OT" }).status,
    "live",
  );
  const overtimeFinal = gameStatus.mapEspnGameStatus({
    state: "post",
    completed: true,
    description: "Final/OT",
    detail: "Final/OT",
  });
  assert.equal(overtimeFinal.status, "final");
  assert.equal(overtimeFinal.statusDetail, "Final/OT", "overtime text is kept on a final");
  assert.equal(
    gameStatus.mapNcaaGameStatus("POSTPONED").status,
    "postponed",
    "an NCAA postponement is not a final",
  );
  assert.equal(
    gameStatus.mapEspnGameStatus({ state: "post", completed: false, name: "STATUS_CANCELED" }).status,
    "cancelled",
  );

  const otLive = {
    id: "espn-ot-1",
    sportId: "football",
    homeTeamId: "toledo",
    awayTeamId: "ohio",
    homeScore: 31,
    awayScore: 28,
    status: "live",
    period: 5,
  } as never;
  assert.equal(liveMoments.closeGameLabel(otLive), "Close game", "football overtime counts as a close game");

  // Two different ids from one provider stay two games (a doubleheader).
  const dhA = {
    ...makeScoreGame({ id: "espn-dh-1", sportId: "baseball", homeTeamScore: 2, awayTeamScore: 1 }),
  };
  const dhB = {
    ...makeScoreGame({
      id: "espn-dh-2",
      sportId: "baseball",
      startTime: new Date(now + 30 * 60 * 1000).toISOString(),
      scheduledTime: new Date(now + 30 * 60 * 1000).toISOString(),
    }),
  };
  assert.equal(
    gameMatching.gamesDescribeSameEvent(dhA, dhB),
    false,
    "two ESPN baseball doubleheader ids stay separate",
  );

  // Copies from different providers match only inside the doubleheader window.
  const dhNcaaNear = {
    ...dhA,
    id: "ncaa-dh-1",
    dataSource: "ncaa",
    startTime: new Date(now + 45 * 60 * 1000).toISOString(),
    scheduledTime: new Date(now + 45 * 60 * 1000).toISOString(),
  };
  const dhNcaaFar = { ...dhNcaaNear, id: "ncaa-dh-2", startTime: new Date(now + 75 * 60 * 1000).toISOString(), scheduledTime: new Date(now + 75 * 60 * 1000).toISOString() };
  assert.equal(gameMatching.gamesDescribeSameEvent(dhA, dhNcaaNear), true);
  assert.equal(
    gameMatching.gamesDescribeSameEvent(dhA, dhNcaaFar),
    false,
    "baseball copies 75 minutes apart are two games",
  );

  // Conflicting finals: the stronger provider wins, the other score is kept.
  const espnFinal = makeScoreGame({
    id: "espn-conflict-1",
    sportId: "mbball",
    status: "final",
    homeTeamScore: 70,
    awayTeamScore: 65,
  });
  const ncaaFinalSwapped = makeScoreGame({
    id: "ncaa-conflict-1",
    sportId: "mbball",
    dataSource: "ncaa",
    status: "final",
    homeTeamId: "ohio",
    awayTeamId: "toledo",
    homeTeamName: "Ohio Bobcats",
    awayTeamName: "Toledo Rockets",
    homeTeamScore: 64,
    awayTeamScore: 71,
  });
  const deduped = gameMatching.dedupeGames([espnFinal, ncaaFinalSwapped]);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].homeTeamId, "toledo");
  assert.equal(deduped[0].homeTeamScore, 70, "the ESPN final holds the home score");
  assert.equal(deduped[0].awayTeamScore, 65);
  assert.equal(deduped[0].scoreConflicts?.length, 1, "the other final score is recorded");
  assert.equal(deduped[0].scoreConflicts?.[0].homeScore, 71, "the swapped copy is aligned first");
  assert.equal(deduped[0].scoreConflicts?.[0].awayScore, 64);

  // A verified final beats a live, postponed or scheduled copy from another feed.
  const postponedCopy = makeScoreGame({
    id: "ncaa-postponed-1",
    sportId: "mbball",
    dataSource: "ncaa",
    status: "postponed",
    homeTeamScore: null,
    awayTeamScore: null,
  });
  const kept = gameMatching.dedupeGames([postponedCopy, espnFinal]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].status, "final", "a final is not replaced by a postponed copy");

  // A fresh feed that drops or downgrades a final cannot erase it.
  const retained = gameMatching.mergeVerifiedFinals(
    [makeScoreGame({ id: "espn-conflict-1", sportId: "mbball", status: "live", homeTeamScore: 40, awayTeamScore: 38 })],
    [espnFinal],
  );
  assert.equal(retained[0].status, "final");
  assert.equal(retained[0].homeTeamScore, 70, "a live copy cannot change a verified final");
  const replaced = gameMatching.mergeVerifiedFinals(
    [makeScoreGame({ id: "espn-conflict-1", sportId: "mbball", status: "final", homeTeamScore: 72, awayTeamScore: 65 })],
    [espnFinal],
  );
  assert.equal(replaced[0].homeTeamScore, 72, "a fresh final replaces an older final");
  console.log("ok - status, overtime, duplicate and doubleheader rules hold");

  // -------------------------------------------------------------------------
  // 2. Provider outage keeps the last verified copy, marks stale and recovers.
  // -------------------------------------------------------------------------
  scoreboard.resetScoreboardSnapshotsForTests();
  await scoreboardStore.clearScoreboardSnapshots();
  const feedGames = new Map<string, ScoreGame[]>();
  const failing = new Set<string>();
  let fetchCalls: string[] = [];
  let multiCounts: Record<string, number> = {};

  scoreboard.setScoreFetcherForTests(async (source, sportId) => {
    fetchCalls.push(`${source}:${sportId}`);
    if (failing.has(`${source}:${sportId}`)) throw new Error("provider down");
    return (feedGames.get(`${source}:${sportId}`) ?? []).map((game) => ({ ...game }));
  });

  feedGames.set("espn:football", [
    makeScoreGame({ id: "espn-live-1", sportId: "football", status: "live", homeTeamScore: 10, awayTeamScore: 7 }),
    makeScoreGame({ id: "espn-final-1", sportId: "football", status: "final", homeTeamScore: 24, awayTeamScore: 21 }),
  ]);
  const first = await scoreboard.getScoreboard(["football"], DATE, { fresh: true });
  assert.equal(first.stale, false);
  assert.equal(first.unavailable, false);
  assert.equal(first.games.length, 2);
  assert.equal(first.feeds[0]?.status, "ok");
  assert.ok(first.updatedAt, "a successful fetch has an update time");

  failing.add("espn:football");
  const outage = await scoreboard.getScoreboard(["football"], DATE, { fresh: true });
  assert.equal(outage.stale, true, "a failed feed is reported as stale");
  assert.equal(outage.unavailable, true, "the only feed failed");
  assert.equal(outage.feeds[0]?.status, "failed");
  assert.equal(outage.updatedAt, first.updatedAt, "the last success time is kept");
  const outageLive = outage.games.find((game) => game.id === "espn-live-1");
  const outageFinal = outage.games.find((game) => game.id === "espn-final-1");
  assert.equal(outageLive?.stale, true, "a live game from the saved copy is marked stale");
  assert.equal(outageLive?.homeTeamScore, 10, "the saved live score is kept");
  assert.notEqual(outageFinal?.stale, true, "a verified final copy is not marked stale");

  // A normal read right after the failure must not serve the older snapshot as
  // healthy while the provider is still down.
  const outageRead = await scoreboard.getScoreboard(["football"], DATE);
  assert.equal(outageRead.stale, true, "an ordinary read during an outage is still stale");
  assert.equal(outageRead.unavailable, true);
  assert.equal(outageRead.feeds[0]?.status, "failed");
  assert.equal(
    outageRead.games.find((game) => game.id === "espn-live-1")?.stale,
    true,
    "the stale mark shows on the fallback game",
  );

  failing.delete("espn:football");
  feedGames.set("espn:football", [
    makeScoreGame({ id: "espn-live-1", sportId: "football", status: "live", homeTeamScore: 17, awayTeamScore: 10 }),
    makeScoreGame({ id: "espn-final-1", sportId: "football", status: "final", homeTeamScore: 24, awayTeamScore: 21 }),
  ]);
  const recovered = await scoreboard.getScoreboard(["football"], DATE, { fresh: true });
  assert.equal(recovered.stale, false, "fresh provider data clears stale");
  assert.equal(recovered.unavailable, false);
  assert.equal(recovered.feeds[0]?.status, "ok");
  const recoveredLive = recovered.games.find((game) => game.id === "espn-live-1");
  assert.equal(recoveredLive?.stale, false, "the live game is no longer stale");
  assert.equal(recoveredLive?.homeTeamScore, 17, "the new live score replaces the old one");
  const afterRecoveryRead = await scoreboard.getScoreboard(["football"], DATE);
  assert.equal(afterRecoveryRead.stale, false, "a normal read after recovery is healthy");

  // A successful empty answer means no games, not a failed feed.
  const emptyBoard = await scoreboard.getScoreboard(["wbball"], DATE, { fresh: true });
  assert.equal(emptyBoard.games.length, 0);
  assert.equal(emptyBoard.stale, false);
  assert.equal(emptyBoard.unavailable, false, "an empty answer is not an outage");
  assert.equal(emptyBoard.feeds[0]?.status, "ok");
  console.log("ok - provider outages keep the saved copy, show stale and recover");

  // -------------------------------------------------------------------------
  // 3. Simultaneous live events in several sports share provider calls.
  // -------------------------------------------------------------------------
  await scoreboardStore.clearScoreboardSnapshots();
  scoreboard.resetScoreboardSnapshotsForTests();
  multiCounts = {};
  fetchCalls = [];
  scoreboard.setScoreFetcherForTests(async (source, sportId) => {
    if (source === "ncaa") return [];
    multiCounts[sportId] = (multiCounts[sportId] ?? 0) + 1;
    await new Promise((resolve) => setTimeout(resolve, 15));
    if (sportId === "football") {
      return [
        makeScoreGame({ id: "espn-multi-1", sportId: "football", homeTeamId: "toledo", awayTeamId: "ohio", homeTeamScore: 7, awayTeamScore: 0 }),
      ];
    }
    if (sportId === "mbball") {
      return [
        makeScoreGame({
          id: "espn-multi-2",
          sportId: "mbball",
          homeTeamId: "akron",
          awayTeamId: "buffalo",
          homeTeamName: "Akron Zips",
          awayTeamName: "Buffalo Bulls",
          homeTeamScore: 22,
          awayTeamScore: 19,
        }),
      ];
    }
    return [];
  });

  const [multiA, multiB] = await Promise.all([
    scoreboard.getScoreboard(["football", "mbball"], DATE, { fresh: true }),
    scoreboard.getScoreboard(["football", "mbball"], DATE, { fresh: true }),
  ]);
  for (const result of [multiA, multiB]) {
    assert.equal(result.games.length, 2, "both live sports are on the board");
    assert.equal(result.stale, false);
    assert.equal(result.feeds.length, 2);
    assert.ok(result.feeds.every((feed) => feed.status === "ok"));
  }
  assert.equal(multiCounts.football, 1, "simultaneous readers share one football call");
  assert.equal(multiCounts.mbball, 1, "simultaneous readers share one basketball call");

  liveScore.resetBoardWatchForTests();
  liveScore.watchScoreboards(multiA.games);
  const watched = liveScore.getWatchedBoards();
  assert.ok(watched.some((board) => board.sportId === "football"), "the football board is watched");
  assert.ok(watched.some((board) => board.sportId === "mbball"), "the basketball board is watched");
  liveScore.resetBoardWatchForTests();
  console.log("ok - simultaneous live games in two sports share provider calls");

  // -------------------------------------------------------------------------
  // 4. A board poll marks a live game stale when its feed fails, and clears it
  //    when a fresh final arrives.
  // -------------------------------------------------------------------------
  await scoreboardStore.clearScoreboardSnapshots();
  scoreboard.resetScoreboardSnapshotsForTests();
  await gameScheduleService.flushWrites();
  await gameCacheStore.clearCachedGames();
  gameScheduleService.resetForTests();
  liveScore.resetBoardWatchForTests();
  liveScore.resetLiveRefreshForTests();

  gameScheduleService.cacheGames([
    {
      id: "mac-board-1",
      sportId: "football",
      homeTeamId: "toledo",
      awayTeamId: "ohio",
      homeTeamName: "Toledo",
      awayTeamName: "Ohio",
      startTime: start,
      scheduledTime: start,
      status: "live",
      homeTeamScore: 7,
      awayTeamScore: 3,
      dataSource: "mac",
      lastUpdated: new Date(now).toISOString(),
    } as never,
  ]);

  const boardFeed: { games: ScoreGame[]; fail: boolean } = {
    fail: false,
    games: [
      makeScoreGame({ id: "espn-board-1", sportId: "football", status: "live", homeTeamScore: 14, awayTeamScore: 10 }),
    ],
  };
  scoreboard.setScoreFetcherForTests(async (source, sportId) => {
    if (source === "ncaa") return [];
    if (sportId !== "football") return [];
    if (boardFeed.fail) throw new Error("provider down");
    return boardFeed.games.map((game) => ({ ...game }));
  });

  const emitted: Array<{ id: string; status?: string; stale?: boolean }> = [];
  const stopListening = liveScore.onBoardUpdate((game) => {
    emitted.push({ id: game.id, status: game.status, stale: game.stale });
  });
  liveScore.watchScoreboards(boardFeed.games);
  await liveScore.pollBoardsForTests();
  let cachedBoardGame = gameScheduleService.getGameById("mac-board-1");
  assert.equal(cachedBoardGame?.homeTeamScore, 14, "the board poll writes the new score");
  assert.equal(cachedBoardGame?.awayTeamScore, 10);
  assert.equal(cachedBoardGame?.stale, false);
  assert.equal(cachedBoardGame?.dataSource, "espn", "a provider update marks the record as verified");

  boardFeed.fail = true;
  await liveScore.pollBoardsForTests();
  await liveScore.pollBoardsForTests();
  cachedBoardGame = gameScheduleService.getGameById("mac-board-1");
  assert.equal(cachedBoardGame?.stale, true, "two failed polls mark the live game stale");
  assert.equal(cachedBoardGame?.homeTeamScore, 14, "the last verified score is kept");
  assert.ok(emitted.some((game) => game.stale === true), "the stale change is sent to open pages");

  boardFeed.fail = false;
  boardFeed.games = [
    makeScoreGame({ id: "espn-board-1", sportId: "football", status: "final", homeTeamScore: 24, awayTeamScore: 21 }),
  ];
  await liveScore.pollBoardsForTests();
  cachedBoardGame = gameScheduleService.getGameById("mac-board-1");
  assert.equal(cachedBoardGame?.status, "final", "a fresh final ends the watched game");
  assert.equal(cachedBoardGame?.homeTeamScore, 24);
  assert.equal(cachedBoardGame?.awayTeamScore, 21);
  assert.equal(cachedBoardGame?.stale, false, "fresh data clears the stale mark");
  stopListening();
  liveScore.resetBoardWatchForTests();
  assert.equal(liveScore.getWatchedBoards().length, 0, "the final board stops watching");
  console.log("ok - board polls mark live games stale on failure and clear it on recovery");

  // -------------------------------------------------------------------------
  // 5. A game refresh with no provider copy is not a failed feed.
  // -------------------------------------------------------------------------
  await scoreboardStore.clearScoreboardSnapshots();
  scoreboard.resetScoreboardSnapshotsForTests();
  await gameScheduleService.flushWrites();
  await gameCacheStore.clearCachedGames();
  gameScheduleService.resetForTests();
  liveScore.resetLiveRefreshForTests();

  gameScheduleService.cacheGames([
    {
      id: "mac-notwin-1",
      sportId: "wrestling",
      homeTeamId: "toledo",
      awayTeamId: "ohio",
      homeTeamName: "Toledo",
      awayTeamName: "Ohio",
      startTime: start,
      scheduledTime: start,
      status: "scheduled",
      dataSource: "mac",
    } as never,
  ]);
  scoreboard.setScoreFetcherForTests(async () => []);
  const noTwin = await liveScore.refreshGameDetailed("mac-notwin-1", true);
  assert.equal(noTwin.attempted, true);
  assert.equal(noTwin.refreshed, false);
  assert.equal(noTwin.error, undefined, "no provider copy is not reported as a failure");
  assert.notEqual(noTwin.game?.stale, true, "a sport with no score feed is not marked stale");
  const throttled = await liveScore.refreshGameDetailed("mac-notwin-1");
  assert.equal(throttled.attempted, false, "a second refresh inside the throttle window is skipped");

  // A live MAC game refreshes from its provider twin, fails stale, then recovers.
  gameScheduleService.cacheGames([
    {
      id: "mac-refresh-1",
      sportId: "football",
      homeTeamId: "toledo",
      awayTeamId: "ohio",
      homeTeamName: "Toledo",
      awayTeamName: "Ohio",
      startTime: start,
      scheduledTime: start,
      status: "live",
      homeTeamScore: 3,
      awayTeamScore: 0,
      dataSource: "mac",
    } as never,
  ]);
  const twinFeed: { games: ScoreGame[]; fail: boolean } = {
    fail: false,
    games: [
      makeScoreGame({ id: "espn-refresh-1", sportId: "football", status: "live", homeTeamScore: 10, awayTeamScore: 7 }),
    ],
  };
  scoreboard.setScoreFetcherForTests(async (source, sportId) => {
    if (source === "ncaa" || sportId !== "football") return [];
    if (twinFeed.fail) throw new Error("provider down");
    return twinFeed.games.map((game) => ({ ...game }));
  });
  const refreshed = await liveScore.refreshGameDetailed("mac-refresh-1", true);
  assert.equal(refreshed.refreshed, true);
  assert.equal(refreshed.game?.status, "live");
  assert.equal(refreshed.game?.homeTeamScore, 10, "the provider twin updates the score");
  assert.equal(refreshed.game?.awayTeamScore, 7);
  assert.equal(refreshed.game?.stale, false);

  twinFeed.fail = true;
  const failedRefresh = await liveScore.refreshGameDetailed("mac-refresh-1", true);
  assert.ok(failedRefresh.error, "a provider error is reported");
  assert.equal(failedRefresh.game?.stale, true, "a failed refresh marks a live game stale");
  assert.equal(failedRefresh.game?.homeTeamScore, 10, "the last verified score is kept on failure");

  twinFeed.fail = false;
  twinFeed.games = [
    makeScoreGame({ id: "espn-refresh-1", sportId: "football", status: "final", homeTeamScore: 24, awayTeamScore: 17 }),
  ];
  const recoveredRefresh = await liveScore.refreshGameDetailed("mac-refresh-1", true);
  assert.equal(recoveredRefresh.refreshed, true);
  assert.equal(recoveredRefresh.game?.status, "final");
  assert.equal(recoveredRefresh.game?.homeTeamScore, 24);
  assert.equal(recoveredRefresh.game?.stale, false, "a fresh score clears the stale mark");
  assert.equal(recoveredRefresh.game?.dataSource, "espn");

  twinFeed.fail = true;
  const finalFailure = await liveScore.refreshGameDetailed("mac-refresh-1", true);
  assert.notEqual(finalFailure.game?.stale, true, "a failed refresh never marks a final game stale");
  assert.equal(finalFailure.game?.status, "final");
  assert.equal(finalFailure.game?.homeTeamScore, 24, "a final score survives a failed refresh");
  console.log("ok - game refresh handles no twin, provider failure and recovery");

  // -------------------------------------------------------------------------
  // 6. Verified finals keep their score against later or stale copies.
  // -------------------------------------------------------------------------
  const guardFields = {
    sportId: "football",
    homeTeamId: "toledo",
    awayTeamId: "ohio",
    homeTeamName: "Toledo",
    awayTeamName: "Ohio",
    startTime: start,
    scheduledTime: start,
  };
  const guardId = "test-live-final-guard-1";
  gameScheduleService.cacheGames([
    {
      ...guardFields,
      id: guardId,
      status: "final",
      homeTeamScore: 24,
      awayTeamScore: 21,
      dataSource: "espn",
      lastUpdated: new Date(now - 10 * 60 * 1000).toISOString(),
    } as never,
  ]);
  gameScheduleService.cacheGames([
    {
      ...guardFields,
      id: guardId,
      status: "live",
      homeTeamScore: 7,
      awayTeamScore: 3,
      dataSource: "espn",
      lastUpdated: new Date(now).toISOString(),
    } as never,
  ]);
  gameScheduleService.cacheGames([
    {
      ...guardFields,
      id: guardId,
      status: "scheduled",
      dataSource: "mac",
      lastUpdated: new Date(now + 1000).toISOString(),
    } as never,
  ]);
  let guarded = gameScheduleService.getGameById(guardId);
  assert.equal(guarded?.status, "final", "a verified final stays final");
  assert.equal(guarded?.homeTeamScore, 24, "a later live copy cannot change the final score");
  assert.equal(guarded?.awayTeamScore, 21);

  gameScheduleService.cacheGames([
    {
      ...guardFields,
      id: guardId,
      status: "final",
      homeTeamScore: 31,
      awayTeamScore: 21,
      dataSource: "ncaa",
      stale: true,
      lastUpdated: new Date(now + 2000).toISOString(),
    } as never,
  ]);
  guarded = gameScheduleService.getGameById(guardId);
  assert.equal(guarded?.homeTeamScore, 24, "a stale final snapshot cannot overwrite a verified final");
  assert.equal(guarded?.dataSource, "espn");

  gameScheduleService.cacheGames([
    {
      ...guardFields,
      id: guardId,
      status: "final",
      homeTeamScore: 28,
      awayTeamScore: 21,
      dataSource: "ncaa",
      lastUpdated: new Date(now + 3000).toISOString(),
    } as never,
  ]);
  guarded = gameScheduleService.getGameById(guardId);
  assert.equal(guarded?.homeTeamScore, 28, "a newer fresh verified final replaces the old final");
  assert.equal(guarded?.awayTeamScore, 21);
  console.log("ok - verified finals resist live, schedule and stale copies");

  // -------------------------------------------------------------------------
  // 7. Final game links persist longer than the short-term cache.
  // -------------------------------------------------------------------------
  await gameScheduleService.flushWrites();
  await gameCacheStore.clearCachedGames();
  gameScheduleService.resetForTests();
  const day = 24 * 60 * 60 * 1000;
  await gameCacheStore.saveCachedGames([
    {
      game: {
        ...guardFields,
        id: "espn-history-final",
        status: "final",
        homeTeamScore: 27,
        awayTeamScore: 20,
        dataSource: "espn",
      } as never,
      lastSeen: now - 60 * day,
    },
    {
      game: {
        ...guardFields,
        id: "espn-history-live",
        status: "live",
        homeTeamScore: 7,
        awayTeamScore: 0,
        dataSource: "espn",
      } as never,
      lastSeen: now - 10 * day,
    },
    {
      game: {
        ...guardFields,
        id: "espn-history-expired",
        status: "final",
        homeTeamScore: 10,
        awayTeamScore: 3,
        dataSource: "espn",
      } as never,
      lastSeen: now - 200 * day,
    },
  ]);
  const stored = await gameCacheStore.loadCachedGames();
  assert.ok(
    stored.some((record) => record.game.id === "espn-history-final"),
    "a final from 60 days ago is still saved for its shared link",
  );
  assert.equal(
    stored.some((record) => record.game.id === "espn-history-live"),
    false,
    "an unfinished game older than 7 days is dropped",
  );
  assert.equal(
    stored.some((record) => record.game.id === "espn-history-expired"),
    false,
    "a final older than 180 days is dropped",
  );
  gameScheduleService.resetForTests();
  await gameScheduleService.initialize();
  const restoredFinal = gameScheduleService.getGameById("espn-history-final");
  assert.equal(restoredFinal?.status, "final", "an old final shared link opens after a restart");
  assert.equal(restoredFinal?.homeTeamScore, 27);
  assert.equal(
    gameScheduleService.getGameById("espn-history-live"),
    null,
    "an expired unfinished game is not loaded",
  );
  // The 60-day final stays out of today's recent list, so old games do not
  // leak into the scores screens.
  assert.equal(
    gameScheduleService.getRecentGames(36).some((game) => game.id === "espn-history-final"),
    false,
    "an old final is kept for its link but not shown as a recent game",
  );
  console.log("ok - final game links persist for 180 days while other games expire in 7");

  console.log("All live score checks passed.");
} finally {
  scoreboard.setScoreFetcherForTests(null);
  liveScore.resetBoardWatchForTests();
  liveScore.resetLiveRefreshForTests();
  await gameScheduleService.flushWrites();
  await gameCacheStore.clearCachedGames();
  await scoreboardStore.clearScoreboardSnapshots();
  gameScheduleService.resetForTests();
  scoreboard.resetScoreboardSnapshotsForTests();
  await sqlite.closeDatabase();
  fs.rmSync(tempDir, { recursive: true, force: true });
}
