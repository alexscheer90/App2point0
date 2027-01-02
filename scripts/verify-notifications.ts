/**
 * Automated checks for the 2.1.0 personalized notification foundation.
 *
 * Covers preference defaults, opt-in categories, beta migration, scope and
 * event matching, quiet hours, frequency limits, freshness, URL/tag rules,
 * durable dedupe/delivery records, the notification engine (score, period,
 * final, schedule change, reminder, news and media baselines), concurrent
 * duplicate suppression and the separate legacy game-start path.
 *
 * Network providers and push platforms are replaced with in-process fakes.
 * Run with `npm run test:services`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Game, NewsItem } from "../shared/schema";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maction-notifications-"));
process.env.PUSH_STORE_PATH = path.join(tempDir, "push-store.json");
process.env.DATA_DB_PATH = path.join(tempDir, "notifications.sqlite");

const notifications = await import("../shared/notifications");
const pushStore = await import("../server/services/pushStore");
const engine = await import("../server/services/notificationEngine");
const gameStartAlerts = await import("../server/services/gameStartAlerts");
const { gameScheduleService } = await import("../server/services/gameScheduleService");
const sqlite = await import("../server/lib/sqliteDb");

const BASE = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const alwaysLive: import("../server/services/gameStartAlerts").GameLiveVerifier = async () => true;

const allNewCategoriesOn = {
  ...notifications.defaultNotificationCategories(),
  team_news: true,
  conference_news: true,
  national_news: true,
  game_reminders: true,
  game_start: true,
  live_scores: true,
  period_updates: true,
  final_scores: true,
  schedule_changes: true,
  championship_updates: true,
  podcasts_videos: true,
};

function makePrefs(overrides: Record<string, unknown> = {}) {
  return notifications.normalizeNotificationPreferences({
    version: 1,
    enabled: true,
    categories: allNewCategoriesOn,
    scope: {
      schools: ["toledo"],
      sports: [],
      includeFollowed: false,
      conferenceWide: false,
      events: [],
    },
    frequency: "high",
    quietHours: { enabled: false, start: "22:00", end: "07:00", timeZone: "UTC" },
    ...overrides,
  });
}

function fakeSub(
  id: string,
  preferences: ReturnType<typeof makePrefs> | undefined,
  schools: string[] = ["toledo"],
) {
  return {
    id,
    platform: "ios" as const,
    token: `token-${id}-${"x".repeat(30)}`,
    schools,
    ...(preferences ? { preferences } : {}),
    createdAt: iso(BASE),
    updatedAt: iso(BASE),
  };
}

function makeGame(id: string, overrides: Partial<Game> = {}): Game {
  const start = overrides.startTime ?? iso(BASE - 30 * 60 * 1000);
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
    lastUpdated: iso(BASE),
    homeTeamScore: 0,
    awayTeamScore: 0,
    period: 1,
    clock: "15:00",
    dataSource: "espn",
    stale: false,
    ...overrides,
  } as Game;
}

async function run(): Promise<void> {
  // -------------------------------------------------------------------------
  // 1. Shared preference model and migration.
  // -------------------------------------------------------------------------
  const defaults = notifications.createDefaultNotificationPreferences();
  assert.equal(defaults.version, 1);
  assert.equal(defaults.enabled, false, "notifications are off by default");
  assert.equal(defaults.categories.game_start, true, "the existing game-start alert stays on");
  for (const category of notifications.NOTIFICATION_CATEGORIES) {
    if (category.id === "game_start") continue;
    assert.equal(category.newIn210, true);
    assert.equal(
      defaults.categories[category.id],
      false,
      `${category.id} is opt-in for every reader`,
    );
  }
  assert.equal(notifications.NOTIFICATION_CATEGORY_IDS.length, 11);
  assert.deepEqual(defaults.scope, {
    schools: [],
    sports: [],
    includeFollowed: true,
    conferenceWide: false,
    events: [],
  });
  assert.equal(defaults.frequency, "balanced");
  assert.equal(defaults.quietHours.enabled, false);
  assert.equal(notifications.isValidClockTime("23:59"), true);
  assert.equal(notifications.isValidClockTime("24:00"), false);
  assert.equal(notifications.isValidTimeZone("America/New_York"), true);
  assert.equal(notifications.isValidTimeZone("Not/AZone"), false);

  const partial = notifications.normalizeNotificationPreferences({
    enabled: "yes",
    categories: {
      game_start: false,
      team_news: true,
      bogus_category: true,
      live_scores: "true",
    },
    scope: {
      schools: ["toledo", "toledo", "", 7, "ohio"],
      sports: ["football"],
      includeFollowed: false,
      conferenceWide: true,
      events: ["g1"],
    },
    frequency: "turbo",
    quietHours: {
      enabled: true,
      start: "9:00",
      end: "06:30",
      timeZone: "Mars/Olympus",
    },
  });
  assert.equal(partial.enabled, false, "only a real true enables notifications");
  assert.equal(partial.categories.game_start, false);
  assert.equal(partial.categories.team_news, true);
  assert.equal(partial.categories.live_scores, false, "a string cannot turn on a category");
  assert.equal(partial.categories.final_scores, false);
  assert.equal("bogus_category" in partial.categories, false);
  assert.deepEqual(partial.scope.schools, ["toledo", "ohio"]);
  assert.deepEqual(partial.scope.sports, ["football"]);
  assert.equal(partial.scope.includeFollowed, false);
  assert.equal(partial.scope.conferenceWide, true);
  assert.deepEqual(partial.scope.events, ["g1"]);
  assert.equal(partial.frequency, "balanced");
  assert.equal(partial.quietHours.enabled, true);
  assert.equal(partial.quietHours.start, "22:00", "an invalid time falls back safely");
  assert.equal(partial.quietHours.end, "06:30");
  assert.equal(partial.quietHours.timeZone, "America/New_York");
  assert.equal(notifications.normalizeNotificationPreferences(null).enabled, false);
  assert.equal(notifications.normalizeNotificationPreferences("bad").version, 1);

  const migratedOn = notifications.migrateLegacyNotificationPreferences({
    enabled: true,
    schools: ["toledo", "buffalo", "toledo"],
    timeZone: "America/Detroit",
  });
  assert.equal(migratedOn.enabled, true);
  assert.equal(migratedOn.categories.game_start, true);
  for (const id of notifications.NOTIFICATION_CATEGORY_IDS) {
    if (id === "game_start") continue;
    assert.equal(migratedOn.categories[id], false, `migration leaves ${id} off`);
  }
  assert.deepEqual(migratedOn.scope.schools, ["toledo", "buffalo"]);
  assert.equal(migratedOn.scope.includeFollowed, true);
  assert.equal(migratedOn.quietHours.timeZone, "America/Detroit");
  const migratedOff = notifications.migrateLegacyNotificationPreferences({
    enabled: false,
    schools: ["ohio"],
  });
  assert.equal(migratedOff.enabled, false);
  assert.equal(migratedOff.categories.game_start, true);
  assert.notEqual(migratedOn.scope.events, migratedOff.scope.events);

  const legacyServer = notifications.preferencesForSubscription(undefined, ["buffalo", "ohio"]);
  assert.equal(legacyServer.enabled, true);
  assert.equal(legacyServer.categories.game_start, true);
  assert.equal(legacyServer.scope.includeFollowed, false, "old server records keep only explicit schools");
  assert.deepEqual(legacyServer.scope.schools, ["buffalo", "ohio"]);
  for (const id of notifications.NOTIFICATION_CATEGORY_IDS) {
    if (id === "game_start") continue;
    assert.equal(legacyServer.categories[id], false);
  }
  const upgradedServer = notifications.preferencesForSubscription(
    { ...migratedOn, enabled: true, categories: { ...migratedOn.categories, live_scores: true } },
    ["ignored"],
  );
  assert.equal(upgradedServer.categories.live_scores, true);
  assert.deepEqual(upgradedServer.scope.schools, ["toledo", "buffalo"]);
  console.log("ok - notification defaults, opt-in categories, normalization and beta migration");

  // -------------------------------------------------------------------------
  // 2. Scope matching.
  // -------------------------------------------------------------------------
  const teamEvent = {
    category: "team_news" as const,
    schoolIds: ["toledo"],
    sportId: "football",
    gameId: "g-team",
  };
  const toledo = makePrefs();
  assert.equal(notifications.notificationEventMatches(toledo, teamEvent), true);
  assert.equal(
    notifications.notificationEventMatches(makePrefs({ enabled: false }), teamEvent),
    false,
    "master switch stops every alert",
  );
  assert.equal(
    notifications.notificationEventMatches(
      makePrefs({ categories: { ...allNewCategoriesOn, team_news: false } }),
      teamEvent,
    ),
    false,
    "a disabled category does not send",
  );
  assert.equal(
    notifications.notificationEventMatches(makePrefs({ scope: { schools: ["ohio"], includeFollowed: false } }), teamEvent),
    false,
    "a school outside scope does not match",
  );
  assert.equal(
    notifications.notificationEventMatches(
      makePrefs({ scope: { schools: [], includeFollowed: false, conferenceWide: true } }),
      teamEvent,
    ),
    true,
    "conference-wide coverage matches any school",
  );
  assert.equal(
    notifications.notificationEventMatches(
      makePrefs({ scope: { schools: ["toledo"], sports: ["mbball"], includeFollowed: false, events: ["g-team"] } }),
      teamEvent,
    ),
    true,
    "a specifically followed game overrides the school and sport picks",
  );
  assert.equal(
    notifications.notificationEventMatches(
      makePrefs({ scope: { schools: ["toledo"], sports: ["mbball"], includeFollowed: false } }),
      teamEvent,
    ),
    false,
    "the sport filter narrows school coverage",
  );
  assert.equal(
    notifications.notificationEventMatches(
      makePrefs({ categories: { ...notifications.defaultNotificationCategories(), conference_news: true }, scope: { schools: [], includeFollowed: false } }),
      { category: "conference_news", schoolIds: [], sportId: "football" },
    ),
    true,
    "conference news works without a school pick",
  );
  assert.equal(
    notifications.notificationEventMatches(
      makePrefs({ scope: { schools: ["toledo"], includeFollowed: false } }),
      { category: "national_news", schoolIds: [] },
    ),
    false,
    "an unattributed story needs conference-wide coverage",
  );
  console.log("ok - school, sport, favorite, conference-wide and specific-game matching");

  // -------------------------------------------------------------------------
  // 3. Quiet hours, frequency and freshness.
  // -------------------------------------------------------------------------
  const quiet = makePrefs({
    quietHours: { enabled: true, start: "22:00", end: "07:00", timeZone: "America/New_York" },
  });
  // 04:30 UTC on Jan 15 is 23:30 EST on Jan 14.
  assert.equal(notifications.isWithinQuietHours(quiet, new Date("2026-01-15T04:30:00Z")), true);
  assert.equal(notifications.isWithinQuietHours(quiet, new Date("2026-01-15T11:59:00Z")), true, "06:59 EST");
  assert.equal(notifications.isWithinQuietHours(quiet, new Date("2026-01-15T12:00:00Z")), false, "07:00 EST");
  assert.equal(notifications.isWithinQuietHours(quiet, new Date("2026-01-15T17:00:00Z")), false, "noon EST");
  const daytimeQuiet = makePrefs({
    quietHours: { enabled: true, start: "09:00", end: "17:00", timeZone: "UTC" },
  });
  assert.equal(notifications.isWithinQuietHours(daytimeQuiet, new Date("2026-01-15T08:59:00Z")), false);
  assert.equal(notifications.isWithinQuietHours(daytimeQuiet, new Date("2026-01-15T09:00:00Z")), true);
  assert.equal(notifications.isWithinQuietHours(daytimeQuiet, new Date("2026-01-15T17:00:00Z")), false);
  assert.equal(
    notifications.isWithinQuietHours(makePrefs(), new Date("2026-01-15T04:30:00Z")),
    false,
    "disabled quiet hours never suppress",
  );
  const equalQuiet = makePrefs({ quietHours: { enabled: true, start: "08:00", end: "08:00", timeZone: "UTC" } });
  assert.equal(notifications.isWithinQuietHours(equalQuiet, new Date("2026-01-15T08:00:00Z")), false);

  const freqNow = 1_800_000_000_000;
  const min = 60 * 1000;
  const low = makePrefs({ frequency: "low" });
  const balanced = makePrefs({ frequency: "balanced" });
  const high = makePrefs({ frequency: "high" });
  assert.equal(low.frequency, "low");
  assert.equal(notifications.NOTIFICATION_FREQUENCY_INFO.low.maxPerHour, 4);
  assert.equal(notifications.NOTIFICATION_FREQUENCY_INFO.balanced.maxPerHour, 10);
  assert.equal(notifications.NOTIFICATION_FREQUENCY_INFO.high.maxPerHour, 20);

  const lowHistory = [10, 20, 30].map((m) => ({ sentAt: freqNow - m * min, category: "live_scores" as const }));
  assert.equal(
    notifications.checkNotificationFrequency(low, lowHistory, "final_scores", freqNow).allowed,
    true,
    "three sends in the hour allow a fourth",
  );
  assert.deepEqual(
    notifications.checkNotificationFrequency(
      low,
      [...lowHistory, { sentAt: freqNow - 40 * min, category: "final_scores" }],
      "final_scores",
      freqNow,
    ),
    { allowed: false, reason: "rate_limited" },
  );
  assert.deepEqual(
    notifications.checkNotificationFrequency(
      low,
      [{ sentAt: freqNow - 10 * min, category: "live_scores" }],
      "live_scores",
      freqNow,
    ),
    { allowed: false, reason: "category_gap" },
  );
  assert.equal(
    notifications.checkNotificationFrequency(
      low,
      [{ sentAt: freqNow - 10 * min, category: "live_scores" }],
      "period_updates",
      freqNow,
    ).allowed,
    true,
    "the short gap is per category",
  );
  assert.equal(
    notifications.checkNotificationFrequency(
      low,
      [{ sentAt: freqNow - 16 * min, category: "live_scores" }],
      "live_scores",
      freqNow,
    ).allowed,
    true,
  );
  assert.equal(
    notifications.checkNotificationFrequency(
      balanced,
      [{ sentAt: freqNow - 6 * min, category: "live_scores" }],
      "live_scores",
      freqNow,
    ).allowed,
    true,
  );
  assert.equal(
    notifications.checkNotificationFrequency(
      balanced,
      [{ sentAt: freqNow - 4 * min, category: "live_scores" }],
      "live_scores",
      freqNow,
    ).allowed,
    false,
  );
  assert.equal(
    notifications.checkNotificationFrequency(
      high,
      [{ sentAt: freqNow - 30 * 1000, category: "live_scores" }],
      "live_scores",
      freqNow,
    ).allowed,
    false,
  );
  assert.equal(
    notifications.checkNotificationFrequency(
      high,
      [{ sentAt: freqNow - 61 * 1000, category: "live_scores" }],
      "live_scores",
      freqNow,
    ).allowed,
    true,
  );
  assert.equal(
    notifications.checkNotificationFrequency(
      high,
      [{ sentAt: freqNow - 3 * 60 * min, category: "live_scores" }],
      "live_scores",
      freqNow,
    ).allowed,
    true,
    "entries older than an hour do not count",
  );

  const freshNow = BASE;
  const deployed = freshNow - 60 * 60 * 1000;
  const longDeployed = freshNow - 72 * 60 * 60 * 1000;
  assert.equal(
    notifications.isNotificationEventFresh(
      { category: "live_scores", occurredAt: iso(freshNow - 10 * min) },
      freshNow,
      deployed,
    ),
    true,
  );
  assert.equal(
    notifications.isNotificationEventFresh(
      { category: "live_scores", occurredAt: iso(freshNow - 20 * min) },
      freshNow,
      deployed,
    ),
    false,
    "a 20-minute-old score alert is stale",
  );
  assert.equal(
    notifications.isNotificationEventFresh(
      { category: "team_news", occurredAt: iso(freshNow - 23 * 60 * min) },
      freshNow,
      longDeployed,
    ),
    true,
    "a 23-hour-old story within the deployment window is still eligible",
  );
  assert.equal(
    notifications.isNotificationEventFresh(
      { category: "team_news", occurredAt: iso(freshNow - 25 * 60 * min) },
      freshNow,
      longDeployed,
    ),
    false,
    "a story older than a day is not pushed",
  );
  assert.equal(
    notifications.isNotificationEventFresh(
      { category: "final_scores", occurredAt: iso(freshNow - 30 * min) },
      freshNow,
      longDeployed,
    ),
    true,
  );
  assert.equal(
    notifications.isNotificationEventFresh(
      { category: "final_scores", occurredAt: iso(freshNow - 2 * 60 * min) },
      freshNow,
      longDeployed,
    ),
    false,
    "a final score older than an hour is not pushed",
  );
  assert.equal(
    notifications.isNotificationEventFresh(
      { category: "team_news", occurredAt: iso(freshNow - 23 * 60 * min) },
      freshNow,
      deployed,
    ),
    false,
    "a story that existed before deployment is never replayed",
  );
  assert.equal(
    notifications.isNotificationEventFresh(
      { category: "final_scores", occurredAt: iso(freshNow + 10 * min) },
      freshNow,
      deployed,
    ),
    false,
    "a source time far in the future is rejected",
  );
  assert.equal(
    notifications.isNotificationEventFresh(
      { category: "final_scores", occurredAt: iso(freshNow - 2 * min) },
      freshNow,
      freshNow,
    ),
    false,
    "an event before deployment is not replayed",
  );
  assert.equal(notifications.isNotificationEventFresh({ category: "final_scores" }, freshNow, deployed), false);
  console.log("ok - quiet hours, frequency limits and freshness gates");

  // -------------------------------------------------------------------------
  // 4. Safe tags and deep links.
  // -------------------------------------------------------------------------
  assert.equal(notifications.notificationTag("live_scores", "game/1 bad"), "live_scores-game-1-bad");
  for (const route of [
    "/games/abc",
    "/schools/toledo",
    "/news",
    "/news/article?url=https%3A%2F%2Fexample.com%2Fa",
    "/scores",
    "/standings",
    "/championships",
    "/settings",
    "/podcasts/feed",
    "/highlights/video",
  ]) {
    assert.equal(notifications.allowedNotificationAppPath(route), true, route);
  }
  for (const route of [
    "//evil.example/games/1",
    "javascript:alert(1)",
    "/news/article?url=javascript%3Aalert(1)",
    "/games/abc#frag",
    "/admin",
  ]) {
    assert.equal(notifications.allowedNotificationAppPath(route), false, route);
  }
  assert.equal(
    notifications.notificationUrlFor({
      category: "team_news",
      url: "https://utrockets.com/story",
    }),
    `/news/article?url=${encodeURIComponent("https://utrockets.com/story")}`,
  );
  assert.equal(
    notifications.notificationUrlFor({ category: "championship_updates", url: "bad" }),
    "/championships",
  );
  assert.equal(
    notifications.notificationUrlFor({ category: "final_scores", url: "", gameId: "g 1" }),
    "/games/g%201",
  );
  console.log("ok - notification tags, fallbacks and deep-link allowlist");

  // -------------------------------------------------------------------------
  // 5. Durable push store records.
  // -------------------------------------------------------------------------
  assert.equal(await sqlite.initDatabase(), true, "the test database opens");
  try {
    const storedLegacy = await pushStore.upsertSubscription({
      platform: "web",
      web: {
        endpoint: "https://push.example.test/store-legacy",
        keys: { p256dh: "p".repeat(32), auth: "a".repeat(24) },
      },
      schools: ["storetest"],
    });
    assert.ok(storedLegacy);
    assert.equal(
      storedLegacy.preferences,
      undefined,
      "a legacy subscription stays marked as legacy until the app sends preferences",
    );
    const storedWithPrefs = await pushStore.upsertSubscription({
      platform: "web",
      web: {
        endpoint: "https://push.example.test/store-legacy",
        keys: { p256dh: "p".repeat(32), auth: "a".repeat(24) },
      },
      preferences: {
        ...makePrefs({ categories: { ...allNewCategoriesOn, team_news: false } }),
        scope: {
          schools: ["toledo"],
          sports: ["football"],
          includeFollowed: false,
          conferenceWide: false,
          events: ["g1"],
        },
      },
    });
    assert.ok(storedWithPrefs);
    assert.equal(storedWithPrefs.id, storedLegacy.id, "the same browser endpoint keeps one record");
    assert.equal(storedWithPrefs.preferences?.categories.team_news, false);
    assert.equal(storedWithPrefs.preferences?.scope.sports[0], "football");
    assert.equal(storedWithPrefs.preferences?.quietHours.timeZone, "UTC");
    assert.equal(storedLegacy.createdAt, storedWithPrefs.createdAt);
    const reread = await pushStore.getSubscription("web", "https://push.example.test/store-legacy");
    assert.deepEqual(reread?.preferences?.scope.events, ["g1"]);

    // A renewed native token replaces the old row for the same installation.
    const installKey = "a".repeat(64);
    const oldToken = `rotated-old-${"x".repeat(30)}`;
    const newToken = `rotated-new-${"y".repeat(30)}`;
    const oldIos = await pushStore.upsertSubscription({
      platform: "ios",
      token: oldToken,
      installationId: installKey,
      preferences: makePrefs(),
    });
    const newIos = await pushStore.upsertSubscription({
      platform: "ios",
      token: newToken,
      installationId: installKey,
      preferences: makePrefs(),
    });
    assert.ok(oldIos && newIos);
    assert.equal(
      await pushStore.getSubscription("ios", oldToken),
      null,
      "a renewed device token replaces the older row for the same installation",
    );
    assert.equal(
      (await pushStore.getSubscription("ios", newToken))?.id,
      newIos.id,
      "the renewed device token stays registered",
    );

    const eventKey = "test:store:event:1";
    assert.equal(await pushStore.hasNotificationEvent(eventKey), false);
    await pushStore.markNotificationEventProcessed(eventKey, "live_scores", iso(BASE));
    assert.equal(await pushStore.hasNotificationEvent(eventKey), true);
    assert.equal(await pushStore.wasNotificationHandledFor(eventKey, storedLegacy.id), false);
    await pushStore.recordNotificationDelivery(eventKey, storedLegacy.id, "live_scores", "failed");
    assert.equal(
      await pushStore.wasNotificationHandledFor(eventKey, storedLegacy.id),
      false,
      "a failed send is not considered handled",
    );
    await pushStore.recordNotificationDelivery(eventKey, storedLegacy.id, "live_scores", "sent");
    assert.equal(await pushStore.wasNotificationHandledFor(eventKey, storedLegacy.id), true);
    const history = await pushStore.getRecentDeliveryHistory(storedLegacy.id, BASE - 60 * 60 * 1000);
    assert.ok(history.some((entry) => entry.category === "live_scores"));
    await pushStore.recordNotificationDelivery(eventKey, storedLegacy.id, "period_updates", "suppressed");
    const historyAfter = await pushStore.getRecentDeliveryHistory(storedLegacy.id, BASE - 60 * 60 * 1000);
    assert.equal(
      historyAfter.filter((entry) => entry.category === "period_updates").length,
      0,
      "suppressed alerts do not count toward frequency limits",
    );
    assert.equal(await pushStore.getNotificationDelivery(eventKey, storedLegacy.id) !== null, true);

    const pruneKey = "test:store:prune";
    await pushStore.markNotificationEventProcessed(pruneKey, "team_news", iso(BASE));
    await pushStore.recordNotificationDelivery(pruneKey, storedLegacy.id, "team_news", "gone");
    await pushStore.pruneNotificationData(BASE + 15 * 24 * 60 * 60 * 1000);
    assert.equal(await pushStore.hasNotificationEvent(pruneKey), false);
    assert.equal(await pushStore.getNotificationDelivery(pruneKey, storedLegacy.id), null);
    assert.equal(await pushStore.hasNotificationEvent(eventKey), false);
    console.log("ok - push store preferences, event dedupe, delivery history and pruning");

    // -----------------------------------------------------------------------
    // 6. Notification engine: score, period, final, schedule and reminder.
    // -----------------------------------------------------------------------
    const sent: Array<{ subId: string; message: import("../server/services/pushService").PushMessage }> = [];
    const sendAlert: import("../server/services/notificationEngine").NotificationSender = async (sub, message) => {
      sent.push({ subId: sub.id, message: { ...message } });
      return "sent";
    };
    const fullFan = fakeSub("full-fan", makePrefs(), ["toledo"]);
    const ohioFan = fakeSub(
      "ohio-fan",
      makePrefs({
        categories: { ...notifications.defaultNotificationCategories(), game_start: true },
        scope: { schools: ["ohio"], includeFollowed: false },
      }),
      ["ohio"],
    );
    const legacyFan = fakeSub("legacy-fan", undefined, ["toledo"]);
    const disabledFan = fakeSub("disabled-fan", makePrefs({ enabled: false }), ["toledo"]);
    const subs = [fullFan, ohioFan, legacyFan, disabledFan];

    engine.resetNotificationEngineForTests(BASE - 60_000);
    sent.length = 0;
    const scoreGameId = "mac-eng-score-1";
    // Started seven hours ago so the cached score game is outside the six-hour
    // game-start alert window checked later in this script.
    const start = iso(BASE - 7 * 60 * 60 * 1000);
    const initial = makeGame(scoreGameId, {
      startTime: start,
      scheduledTime: start,
      homeTeamScore: 0,
      awayTeamScore: 0,
      period: 1,
      clock: "15:00",
    });
    gameScheduleService.cacheGames([initial as never]);
    engine.primeNotificationGameState(initial);
    const scoreUpdate = { ...initial, homeTeamScore: 7, awayTeamScore: 0, clock: "09:12", lastUpdated: iso(BASE) };
    gameScheduleService.updateGame(scoreGameId, scoreUpdate);
    const liveResult = await engine.handleNotificationGameUpdate(scoreUpdate, BASE, {
      subscriptions: subs,
      sendAlert,
    });
    assert.equal(liveResult.sent, 1, "only the matching, opted-in device gets the score alert");
    assert.equal(sent.length, 1);
    assert.equal(sent[0].subId, fullFan.id);
    assert.equal(sent[0].message.category, "live_scores");
    assert.match(sent[0].message.title, /Ohio 0, Toledo 7/);
    assert.equal(sent[0].message.url, `/games/${scoreGameId}`);
    assert.ok(sent[0].message.tag?.startsWith("live_scores-"));

    // The same update again, then two concurrent copies, must not send again.
    const repeated = await engine.handleNotificationGameUpdate(scoreUpdate, BASE, {
      subscriptions: subs,
      sendAlert,
    });
    assert.equal(repeated.sent, 0, "the same score change is never sent twice");
    const concurrentId = "mac-eng-concurrent-1";
    const concurrentFan = fakeSub(
      "concurrent-fan",
      makePrefs({ scope: { schools: ["toledo"], includeFollowed: false } }),
      ["toledo"],
    );
    const concurrentInitial = makeGame(concurrentId, {
      startTime: start,
      scheduledTime: start,
      homeTeamScore: 0,
      awayTeamScore: 0,
    });
    engine.primeNotificationGameState(concurrentInitial);
    const concurrentUpdate = { ...concurrentInitial, homeTeamScore: 3, awayTeamScore: 0 };
    const [c1, c2] = await Promise.all([
      engine.handleNotificationGameUpdate(concurrentUpdate, BASE, {
        subscriptions: [concurrentFan],
        sendAlert,
      }),
      engine.handleNotificationGameUpdate(concurrentUpdate, BASE, {
        subscriptions: [concurrentFan],
        sendAlert,
      }),
    ]);
    assert.equal(c1.sent + c2.sent, 1, "a periodic scan and a score update racing still send once");

    // Period change: a different category, same game.
    sent.length = 0;
    const periodUpdate = { ...scoreUpdate, period: 2, clock: "15:00", lastUpdated: iso(BASE + 1000) };
    const periodResult = await engine.handleNotificationGameUpdate(periodUpdate, BASE + 1000, {
      subscriptions: subs,
      sendAlert,
    });
    assert.equal(periodResult.sent, 1);
    assert.equal(sent[0].message.category, "period_updates");
    assert.match(sent[0].message.title, /2nd Quarter/);

    // Stale score data never sends.
    sent.length = 0;
    const staleUpdate = { ...periodUpdate, homeTeamScore: 14, stale: true, lastUpdated: iso(BASE + 2000) };
    const staleResult = await engine.handleNotificationGameUpdate(staleUpdate, BASE + 2000, {
      subscriptions: subs,
      sendAlert,
    });
    assert.equal(staleResult.sent, 0, "unverified stale score data sends nothing");

    // Final result plus the factual conference result category.
    sent.length = 0;
    const finalGame = {
      ...periodUpdate,
      status: "final" as const,
      homeTeamScore: 24,
      awayTeamScore: 17,
      clock: undefined,
      period: 4,
      periodDetail: undefined,
      stale: false,
      lastUpdated: iso(BASE + 3000),
    };
    const finalResult = await engine.handleNotificationGameUpdate(finalGame, BASE + 3000, {
      subscriptions: subs,
      sendAlert,
    });
    assert.equal(finalResult.sent, 2, "final score and conference result each send once");
    assert.deepEqual(sent.map((entry) => entry.message.category).sort(), [
      "championship_updates",
      "final_scores",
    ]);
    const finalMessage = sent.find((entry) => entry.message.category === "final_scores")!.message;
    assert.match(finalMessage.title, /^Final: Ohio 17, Toledo 24/);
    const conferenceMessage = sent.find((entry) => entry.message.category === "championship_updates")!.message;
    assert.match(conferenceMessage.title, /^Conference result:/);
    assert.doesNotMatch(conferenceMessage.title, /won|champion|clinched/i);
    sent.length = 0;
    const finalAgain = await engine.handleNotificationGameUpdate(finalGame, BASE + 4000, {
      subscriptions: subs,
      sendAlert,
    });
    assert.equal(finalAgain.sent, 0, "a final result is not sent again");

    // Schedule change / cancellation.
    sent.length = 0;
    const schedId = "mac-eng-sched-1";
    const schedStart = iso(BASE + 2 * 60 * 60 * 1000);
    const schedInitial = makeGame(schedId, {
      status: "scheduled",
      startTime: schedStart,
      scheduledTime: schedStart,
      homeTeamScore: undefined,
      awayTeamScore: undefined,
      period: undefined,
      clock: undefined,
      lastUpdated: iso(BASE),
    });
    engine.primeNotificationGameState(schedInitial);
    const cancelled = {
      ...schedInitial,
      status: "cancelled" as const,
      statusDetail: "Canceled due to weather",
      lastUpdated: iso(BASE + 1000),
    };
    const cancelResult = await engine.handleNotificationGameUpdate(cancelled, BASE + 1000, {
      subscriptions: subs,
      sendAlert,
    });
    assert.equal(cancelResult.sent, 1);
    assert.equal(sent[0].message.category, "schedule_changes");
    assert.match(sent[0].message.title, /^Canceled: Ohio at Toledo/);

    // Reminder, 15 minutes before a scheduled game.
    sent.length = 0;
    engine.resetNotificationEngineForTests(BASE - 60_000);
    const reminderId = "mac-eng-reminder-1";
    const reminderStart = BASE + 15 * 60 * 1000;
    const reminderGame = makeGame(reminderId, {
      status: "scheduled",
      startTime: iso(reminderStart),
      scheduledTime: iso(reminderStart),
      homeTeamScore: undefined,
      awayTeamScore: undefined,
      period: undefined,
      clock: undefined,
      lastUpdated: iso(BASE),
    });
    const reminderSub = fakeSub(
      "reminder-fan",
      makePrefs({
        categories: { ...notifications.defaultNotificationCategories(), game_reminders: true },
        scope: { schools: ["toledo"], includeFollowed: false },
      }),
      ["toledo"],
    );
    const reminderResult = await engine.runNotificationEngineCheck(BASE, {
      subscriptions: [reminderSub],
      games: [reminderGame],
      sendAlert,
      watchBoards: false,
    });
    assert.equal(reminderResult.reminders, 1);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].message.category, "game_reminders");
    assert.match(sent[0].message.title, /^Starting soon: Ohio at Toledo/);
    sent.length = 0;
    await engine.runNotificationEngineCheck(BASE, {
      subscriptions: [reminderSub],
      games: [reminderGame],
      sendAlert,
      watchBoards: false,
    });
    assert.equal(sent.length, 0, "the same reminder is not sent twice");
    console.log("ok - engine score, period, stale, final, cancellation, reminder and duplicate gates");

    // -----------------------------------------------------------------------
    // 7. Quiet hours and per-device frequency in the engine.
    // -----------------------------------------------------------------------
    const quietNow = Date.parse("2026-12-30T23:30:00Z");
    engine.resetNotificationEngineForTests(quietNow - 60_000);
    const quietId = "mac-eng-quiet-1";
    const quietStart = iso(quietNow - 30 * 60 * 1000);
    const quietInitial = makeGame(quietId, {
      startTime: quietStart,
      scheduledTime: quietStart,
      lastUpdated: iso(quietNow),
    });
    engine.primeNotificationGameState(quietInitial);
    const quietFan = fakeSub(
      "quiet-fan",
      makePrefs({
        quietHours: { enabled: true, start: "22:00", end: "07:00", timeZone: "UTC" },
        scope: { schools: ["toledo"], includeFollowed: false },
      }),
      ["toledo"],
    );
    sent.length = 0;
    const quietUpdate = { ...quietInitial, homeTeamScore: 7, lastUpdated: iso(quietNow) };
    const quietResult = await engine.handleNotificationGameUpdate(quietUpdate, quietNow, {
      subscriptions: [quietFan],
      sendAlert,
    });
    assert.equal(quietResult.sent, 0, "quiet hours suppress a score alert");
    assert.equal(sent.length, 0);
    assert.equal(
      (await pushStore.getNotificationDelivery(`game:${quietId}:live:0-7:1|`, quietFan.id))?.status,
      "suppressed",
    );

    // Frequency: Low allows one score alert, then suppresses the next quick one.
    const freqBase = BASE + 20_000;
    engine.resetNotificationEngineForTests(freqBase - 60_000);
    const freqId = "mac-eng-freq-1";
    const freqStart = iso(freqBase - 30 * 60 * 1000);
    const freqInitial = makeGame(freqId, {
      startTime: freqStart,
      scheduledTime: freqStart,
      lastUpdated: iso(freqBase),
    });
    engine.primeNotificationGameState(freqInitial);
    const lowFan = fakeSub(
      "low-freak-fan",
      makePrefs({ frequency: "low", scope: { schools: ["toledo"], includeFollowed: false } }),
      ["toledo"],
    );
    sent.length = 0;
    await engine.handleNotificationGameUpdate({ ...freqInitial, homeTeamScore: 7, lastUpdated: iso(freqBase) }, freqBase, {
      subscriptions: [lowFan],
      sendAlert,
    });
    await engine.handleNotificationGameUpdate({ ...freqInitial, homeTeamScore: 14, lastUpdated: iso(freqBase + 1000) }, freqBase + 1000, {
      subscriptions: [lowFan],
      sendAlert,
    });
    const lowLive = sent.filter((entry) => entry.message.category === "live_scores");
    assert.equal(lowLive.length, 1, "Low frequency suppresses the second score alert within 15 minutes");
    assert.match(lowLive[0].message.title, /Ohio 0, Toledo 7/);
    console.log("ok - quiet hours and frequency limits apply in the engine");

    // -----------------------------------------------------------------------
    // 8. News, national and media baselines.
    // -----------------------------------------------------------------------
    sent.length = 0;
    engine.resetNotificationEngineForTests(BASE - 60_000);
    const newsSub = fakeSub(
      "news-fan",
      makePrefs({
        categories: {
          ...notifications.defaultNotificationCategories(),
          team_news: true,
          conference_news: true,
          national_news: true,
        },
        scope: { schools: ["toledo"], includeFollowed: false },
      }),
      ["toledo"],
    );
    const oldStory = {
      id: "old-story-1",
      title: "Old Toledo story",
      summary: "Already published.",
      url: "https://utrockets.com/old",
      source: "Toledo",
      schoolId: "toledo",
      sport: "Football",
      publishedAt: iso(BASE - 2 * 60 * 60 * 1000),
    } as unknown as NewsItem;
    const newTeamStory = {
      id: "new-team-story-1",
      title: "Toledo announces new facility",
      summary: "A fresh team story.",
      url: "https://utrockets.com/new",
      source: "Toledo",
      schoolId: "toledo",
      sport: "Football",
      publishedAt: iso(BASE + 1000),
    } as unknown as NewsItem;
    const newOhioStory = {
      id: "new-ohio-story-1",
      title: "Ohio story outside scope",
      summary: "Should not reach Toledo fans.",
      url: "https://ohiobobcats.com/new",
      source: "Ohio",
      schoolId: "ohio",
      sport: "Football",
      publishedAt: iso(BASE + 1000),
    } as unknown as NewsItem;
    const newConferenceStory = {
      id: "new-conf-story-1",
      title: "MAC announces schedule change",
      summary: "A conference update.",
      url: "https://getsomemaction.com/conf",
      source: "By The Belt",
      schoolId: "bythebelt",
      sport: "",
      publishedAt: iso(BASE + 1000),
    } as unknown as NewsItem;
    const newsOptions = {
      subscriptions: [newsSub],
      games: [] as Game[],
      sendAlert,
      watchBoards: false,
      forceProviders: true,
      fetchNationalNews: async () => [],
    };
    await engine.runNotificationEngineCheck(BASE, {
      ...newsOptions,
      fetchSchoolNews: async () => [oldStory],
    });
    assert.equal(sent.length, 0, "the first news poll is a baseline and sends nothing");
    sent.length = 0;
    await engine.runNotificationEngineCheck(BASE + 1000, {
      ...newsOptions,
      fetchSchoolNews: async () => [oldStory, newTeamStory, newOhioStory, newConferenceStory],
    });
    const newsMessages = sent.map((entry) => entry.message);
    assert.ok(newsMessages.some((m) => m.category === "team_news" && /Toledo announces/.test(m.title)));
    assert.ok(newsMessages.some((m) => m.category === "conference_news" && /MAC news: MAC announces/.test(m.title)));
    assert.equal(
      newsMessages.some((m) => /Ohio story outside scope/.test(m.title)),
      false,
      "a story about a school outside scope is not sent",
    );
    assert.equal(
      newsMessages.some((m) => /Old Toledo story/.test(m.title)),
      false,
      "a baseline story is never replayed",
    );
    assert.ok(
      newsMessages.every((m) => m.url.startsWith("/news/article?url=")),
      "news alerts open the in-app article reader",
    );
    // Same story on the next poll is deduplicated.
    sent.length = 0;
    await engine.runNotificationEngineCheck(BASE + 2000, {
      ...newsOptions,
      fetchSchoolNews: async () => [oldStory, newTeamStory, newOhioStory, newConferenceStory],
    });
    assert.equal(sent.length, 0, "seen stories are not sent again");

    // Media: a failed first highlights read does not turn old videos into new alerts.
    sent.length = 0;
    engine.resetNotificationEngineForTests(BASE - 60_000);
    const mediaSub = fakeSub(
      "media-fan",
      makePrefs({
        categories: { ...notifications.defaultNotificationCategories(), podcasts_videos: true },
        scope: { schools: ["toledo"], includeFollowed: false, conferenceWide: true },
      }),
      ["toledo"],
    );
    const oldPodcast = {
      feedId: "bobcattracks",
      key: "ep-old",
      title: "Old episode",
      publishedAt: iso(BASE - 60 * 60 * 1000),
    };
    const newPodcast = {
      feedId: "bobcattracks",
      key: "ep-new",
      title: "Fresh episode",
      publishedAt: iso(BASE + 1000),
    };
    const oldVideo = {
      videoId: "vid-old",
      title: "Old highlight",
      publishedAt: iso(BASE - 60 * 60 * 1000),
    };
    const newVideo = {
      videoId: "vid-new",
      title: "Fresh highlight",
      publishedAt: iso(BASE + 1000),
    };
    const mediaOptions = {
      subscriptions: [mediaSub],
      games: [] as Game[],
      sendAlert,
      watchBoards: false,
      forceProviders: true,
    };
    await engine.runNotificationEngineCheck(BASE, {
      ...mediaOptions,
      fetchHighlights: async () => {
        throw new Error("highlights down");
      },
      fetchPodcasts: async () => [oldPodcast],
    });
    assert.equal(sent.length, 0, "a failed first media read sends nothing");
    sent.length = 0;
    await engine.runNotificationEngineCheck(BASE + 1000, {
      ...mediaOptions,
      fetchHighlights: async () => [oldVideo],
      fetchPodcasts: async () => [oldPodcast],
    });
    assert.equal(sent.length, 0, "after a failed baseline, the first good video read is still a baseline");
    sent.length = 0;
    // Two minutes later the new highlight is due.
    await engine.runNotificationEngineCheck(BASE + 2 * 60 * 1000, {
      ...mediaOptions,
      fetchHighlights: async () => [oldVideo, newVideo],
      fetchPodcasts: async () => [oldPodcast],
    });
    assert.equal(sent.length, 1, "the new highlight is sent once");
    assert.match(sent[0].message.title, /New MAC highlights: Fresh highlight/);
    sent.length = 0;
    await engine.runNotificationEngineCheck(BASE + 4 * 60 * 1000, {
      ...mediaOptions,
      fetchHighlights: async () => [oldVideo, newVideo],
      fetchPodcasts: async () => [oldPodcast, newPodcast],
    });
    assert.equal(sent.length, 1, "the new podcast is sent after the category gap");
    assert.match(sent[0].message.title, /New episode: Bobcat Tracks/);
    sent.length = 0;
    await engine.runNotificationEngineCheck(BASE + 6 * 60 * 1000, {
      ...mediaOptions,
      fetchHighlights: async () => [oldVideo, newVideo],
      fetchPodcasts: async () => [oldPodcast, newPodcast],
    });
    assert.equal(sent.length, 0, "seen media is never sent again");
    console.log("ok - news, national/media baselines and new-story delivery");

    // -----------------------------------------------------------------------
    // 9. Game-start alerts keep beta behavior and ignore category opt-outs.
    // -----------------------------------------------------------------------
    engine.resetNotificationEngineForTests(BASE - 60_000);
    const startGameId = "mac-gsa-pref-1";
    const startGameStart = iso(BASE - 60 * 1000);
    gameScheduleService.cacheGames([
      {
        id: startGameId,
        sportId: "football",
        homeTeamId: "preftoledo",
        awayTeamId: "prefohio",
        homeTeamName: "Pref Toledo",
        awayTeamName: "Pref Ohio",
        status: "scheduled",
        startTime: startGameStart,
        scheduledTime: startGameStart,
        dataSource: "mac",
        lastUpdated: iso(BASE),
      } as never,
    ]);
    const optOut = await pushStore.upsertSubscription({
      platform: "ios",
      token: `optout-${"z".repeat(30)}`,
      schools: ["preftoledo"],
      preferences: {
        ...makePrefs({
          categories: { ...notifications.defaultNotificationCategories(), game_start: false, live_scores: true },
          scope: { schools: ["preftoledo"], includeFollowed: false },
        }),
      },
    });
    const legacyBeta = await pushStore.upsertSubscription({
      platform: "android",
      token: `legacy-${"y".repeat(30)}`,
      schools: ["preftoledo"],
    });
    assert.ok(optOut && legacyBeta);
    const startSends: string[] = [];
    const startResult = await gameStartAlerts.runGameStartAlertCheck(
      Date.now(),
      async (sub) => {
        startSends.push(sub.id);
        return "sent";
      },
      alwaysLive,
    );
    assert.equal(startResult.games, 1, "the due football game is checked");
    assert.ok(startSends.includes(legacyBeta.id), "an existing beta tester keeps game-start alerts");
    assert.equal(
      startSends.includes(optOut.id),
      false,
      "a reader who turned game-start off does not get it",
    );
    console.log("ok - game-start alerts respect opt-out and preserve legacy beta behavior");
  } finally {
    await gameScheduleService.flushWrites();
    await sqlite.closeDatabase();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  // Client lifecycle contracts: pending removals survive offline use, are
  // flushed on launch and reconnect, and do not delete a later re-subscribe.
  const pushAlertsSource = fs.readFileSync("client/src/lib/pushAlerts.ts", "utf8");
  assert.match(pushAlertsSource, /function removePendingUnsubscribe\(/);
  assert.match(pushAlertsSource, /removePendingUnsubscribe\(platform, \{ token \}\)/);
  assert.match(pushAlertsSource, /window\.addEventListener\("online"/);
  assert.match(pushAlertsSource, /await flushPendingUnsubscribes\(\);/);
  assert.match(pushAlertsSource, /withdrawNativePushSubscription/);
  assert.match(pushAlertsSource, /permission\.receive !== "granted"/);
  assert.match(pushAlertsSource, /permission\.receive === "denied"/);
  const pushCardSource = fs.readFileSync(
    "client/src/components/NotificationPreferencesCard.tsx",
    "utf8",
  );
  assert.match(pushCardSource, /document\.addEventListener\("visibilitychange"/);
  assert.match(pushCardSource, /window\.addEventListener\("focus"/);
  console.log("ok - offline removals, permission revocation and token rotation stay consistent");

  console.log("All notification checks passed.");
}

try {
  await run();
} catch (error) {
  console.error(error);
  process.exit(1);
}
