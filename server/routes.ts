import type { Express, Response } from "express";
import { createServer, type IncomingMessage, type Server } from "http";
import { readFileSync } from "fs";
import { Game, NewsItem, Player } from "@shared/schema";
import { macPlayers, macPlayersRefreshedAt, macPlayersUpdatedAt } from "./data/macPlayers";
import axios from "axios";
import { WebSocketServer, WebSocket } from "ws";
import importerRoutes, { getMacCalendarSnapshot } from "./routes/importer";
import googleSheetsRoutes, { getStandingsCache, warmStandingsCache } from "./routes/googleSheets";
import contentRoutes from "./routes/content";
import { getScenarioData } from "./services/scenarioService";
import { getScenarioRulesForSport } from "@shared/scenarioRules";
import liveStatsRoutes from "./routes/livestats";
import audioProxyRoutes from "./routes/audio";
import { registerPublicPages } from "./routes/publicPages";
import pushRoutes from "./routes/push";
import liveActivitiesRoutes from "./routes/liveActivities";
import securityRoutes from "./routes/security";
import { startGameStartAlertsWatcher } from "./services/gameStartAlerts";
import { startNotificationEngineWatcher, handleNotificationGameUpdate } from "./services/notificationEngine";
import { startLiveActivityService } from "./services/liveActivityService";
import {
  resolveGameMedia,
  buildWatchLinks,
  isGameMediaRefreshing,
  getCachedGameAudio,
} from "./services/gameMediaService";
import { shouldRefreshGameDetails } from "@shared/gamePolling";
import { filterAndPrioritizeNews } from "../client/src/lib/newsFilter";
import express from "express";
import path from "path";
import { gameScheduleService } from "./services/gameScheduleService";
import { fetchNcaaBoxscore } from "./services/ncaaService";
import { fetchEspnScores, espnSportPath } from "./services/espnScoreboardService";
import {
  onBoardUpdate,
  watchScoreboards,
  refreshGameDetailed,
  enrichGameFromEspn,
  findEspnTwin,
  toLockScreenScore,
} from "./services/liveScoreService";
import { getScoreboard } from "./services/scoreboardService";
import { getRecentErrors, getErrorCount, recordError } from "./services/errorMonitor";
import {
  getDatabaseOpenFailure,
  initDatabase,
  isDatabaseAvailable,
} from "./lib/sqliteDb";
import { getStartupStatus, recordStartupPhase } from "./lib/startupStatus";
import { getCurrentBoot, recordBoot } from "./services/bootHistoryStore";
import { createRateLimiter } from "./lib/rateLimit";
import { fetchEspnGameStats } from "./services/espnGameStatsService";
import { isSafePublisherUrl } from "@shared/newsReader";
import { NEWS_SOURCE_CONFIGS } from "@shared/newsSources";
import {
  fetchNews,
  clearNewsCache,
  isNewsStale,
  isNewsRefreshing,
  getNewsLastSuccessAt,
} from "./services/newsService";
import { getNationalNewsProviderStatus } from "./services/nationalNewsService";
import { fetchSchoolSiteSchedule } from "./services/schoolScheduleService";
import { fetchArticle } from "./services/articleService";
import { getHighlightsSnapshot } from "./services/highlightsService";
import { getKnownFeedHealth, recordFeedResult } from "./services/feedHealth";
import { getFanBlogPost, getFanBlogsFeed } from "./services/fanBlogService";
import {
  DEFAULT_PODCAST_ID,
  getPodcastFeed,
  isPodcastFeedId,
  type PodcastFeedId,
} from "./services/podcastFeedService";
import betaRoutes from "./routes/beta";
import operationsRoutes from "./routes/operations";
import privacyRoutes from "./routes/privacy";
import { buildAppUpdateNotice } from "@shared/appUpdate";

function readVersion(): string {
  try {
    const file = readFileSync(new URL("../package.json", import.meta.url), "utf8");
    return String(JSON.parse(file).version ?? "0.0.0");
  } catch {
    return process.env.npm_package_version ?? "0.0.0";
  }
}

const APP_VERSION = readVersion();
const boxscoreCache = new Map<string, { at: number; data: unknown }>();
const BOXSCORE_CACHE_MS = 5 * 60 * 1000;

export async function registerRoutes(app: Express): Promise<Server> {
  // Open the durable store in its worker and restore saved games before any
  // route reads the cache. Neither call blocks the event loop. Startup time
  // is measured per step so cold-start diagnostics show the real bottleneck.
  const databaseStartedAt = Date.now();
  const dbReady = await initDatabase();
  recordStartupPhase("databaseOpenMs", databaseStartedAt);
  const hydrationStartedAt = Date.now();
  await gameScheduleService.initialize();
  recordStartupPhase("gameCacheHydrationMs", hydrationStartedAt);
  if (dbReady) await recordBoot(APP_VERSION);

  // Public store-listing pages. They load without the app bundle and must be
  // registered before the app's catch-all route.
  registerPublicPages(app);

  // A fast answer for hosts and uptime checks. It touches no cache and no
  // outside site, so it stays up when a school site is slow. The storage flag
  // lets the uptime check alert when the durable database is unavailable even
  // though this endpoint still answers HTTP 200.
  app.get("/api/health", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const failure = getDatabaseOpenFailure();
    const storage = isDatabaseAvailable()
      ? { durable: true }
      : {
          durable: false,
          ...(failure
            ? {
                failureKind: failure.kind,
                automaticRecovery: false,
                recoveryRequired: failure.requiresAdminAuthorization,
              }
            : {}),
        };
    res.json({
      ok: true,
      uptime: Math.round(process.uptime()),
      version: APP_VERSION,
      startupMs: getStartupStatus().startupToReadyMs,
      storage,
      bootCount: getCurrentBoot()?.bootCount ?? null,
    });
  });

  // The app checks this to show an update notice. During beta, only the new
  // client that sends ?channel=beta can receive APP_TESTER_VERSION. Legacy
  // builds get latestVersion: null so they never open an unavailable public
  // App Store page. minVersion is always null in beta. See docs/app-updates.md.
  app.get("/api/app-version", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const testerRequest = req.query.channel === "beta";
    const platform =
      req.query.platform === "ios" ||
      req.query.platform === "android" ||
      req.query.platform === "web"
        ? req.query.platform
        : null;
    res.json(buildAppUpdateNotice(process.env, APP_VERSION, { testerRequest, platform }));
  });

  // Health and last update time for every outside data feed. The Settings
  // screen reads this to show a broken feed and its last good fetch.
  app.get("/api/status", async (_req, res, next) => {
    try {
      const [feeds, recentErrors, errorCount] = await Promise.all([
        getKnownFeedHealth(),
        getRecentErrors(1),
        getErrorCount(),
      ]);
      res.json({
        ok: true,
        now: new Date().toISOString(),
        uptime: Math.round(process.uptime()),
        feeds,
        playersUpdatedAt: macPlayersUpdatedAt,
        playersRefreshedAt: macPlayersRefreshedAt,
        broken: feeds.filter((feed) => feed.status === "down").length,
        errorCount,
        lastErrorAt: recentErrors[0]?.at ?? null,
        storage: { durable: isDatabaseAvailable() },
      });
    } catch (error) {
      next(error);
    }
  });

  // Tight limits protect outside providers as well as the server.
  const scoreLimiter = createRateLimiter({ scope: "scores", max: 120 });
  const gameLimiter = createRateLimiter({ scope: "game", max: 240 });
  const statsLimiter = createRateLimiter({ scope: "game-stats", max: 60 });
  const newsLimiter = createRateLimiter({ scope: "news", max: 60 });
  const newsRefreshLimiter = createRateLimiter({ scope: "news-refresh", max: 3 });
  const articleLimiter = createRateLimiter({ scope: "article", max: 60 });
  const podcastLimiter = createRateLimiter({ scope: "podcast", max: 20 });
  const fanBlogLimiter = createRateLimiter({ scope: "fan-blogs", max: 60 });
  const importLimiter = createRateLimiter({ scope: "import", max: 60 });
  const audioLimiter = createRateLimiter({ scope: "audio", max: 60 });
  const pushLimiter = createRateLimiter({ scope: "push", max: 60 });
  const liveActivityLimiter = createRateLimiter({ scope: "live-activities", max: 120 });
  const securityLimiter = createRateLimiter({ scope: "security-flags", max: 30 });
  const betaLimiter = createRateLimiter({ scope: "beta-monitoring", max: 180 });
  const privacyLimiter = createRateLimiter({ scope: "privacy", max: 20 });
  const operationsLimiter = createRateLimiter({ scope: "operations", max: 60 });
  const scenarioLimiter = createRateLimiter({ scope: "scenarios", max: 60 });

  // Serve static files from the public directory
  app.use(express.static(path.join(process.cwd(), 'public')));
  
  // Register data importer routes
  app.use('/api/import', importLimiter, importerRoutes);

  // Rosters are large (about 4,600 players), so they stay on the server. The
  // school page asks only for the school it shows, which keeps the app bundle
  // small.
  const playersBySchool = new Map<string, Player[]>();
  for (const player of macPlayers as Player[]) {
    const list = playersBySchool.get(player.schoolId) ?? [];
    list.push(player);
    playersBySchool.set(player.schoolId, list);
  }

  app.get("/api/schools/:schoolId/players", (req, res) => {
    const { schoolId } = req.params;
    const sportId = typeof req.query.sportId === "string" ? req.query.sportId : undefined;
    let players = playersBySchool.get(schoolId) ?? [];
    if (sportId && sportId !== "all") {
      players = players.filter((player) => player.sportId === sportId);
    }
    // Last successful source update time and last completed refresh attempt.
    res.setHeader("X-Players-Updated-At", macPlayersUpdatedAt);
    res.setHeader("X-Players-Refreshed-At", macPlayersRefreshedAt);
    res.json(players);
  });

  // Keep the calendar cache warm. The MAC feed drops games when the day changes,
  // so we remember today's games even if no client opens the app during them.
  // This shares the route's in-flight request, cache and failure backoff.
  const warmCalendar = async () => {
    try {
      const snapshot = await getMacCalendarSnapshot();
      if (snapshot.games.length > 0) gameScheduleService.cacheGames(snapshot.games);
    } catch (error) {
      console.error("Calendar warm cache failed:", error);
    }
  };
  setTimeout(warmCalendar, 8000);
  const warmCalendarTimer = setInterval(warmCalendar, 10 * 60 * 1000);
  warmCalendarTimer.unref?.();

  // Check the calendar once a minute for games that are starting, for all
  // personalized notification categories, and for active Live Activities.
  startGameStartAlertsWatcher();
  startNotificationEngineWatcher();
  startLiveActivityService();
  
  // Register Google Sheets routes
  app.use('/api/sheets', googleSheetsRoutes);

  // Live content that can change without a new app build: current champions,
  // the championship tracker and the Hall of Fame.
  app.use('/api/content', contentRoutes);

  // Fill the standings cache in the background so the first visit does not wait.
  void warmStandingsCache();

  // #MSCnarios: complete regular-season conference games and the official
  // tiebreaker sources for the selected sport.
  app.get("/api/scenarios/:sportId", scenarioLimiter, async (req, res) => {
    const { sportId } = req.params;
    const rules = getScenarioRulesForSport(sportId);
    if (!rules) {
      return res.status(404).json({
        success: false,
        error: "Official scenario rules are not loaded for this sport.",
      });
    }
    const startedAt = Date.now();
    try {
      let cache = getStandingsCache();
      if (!cache?.data?.[rules.sportId]?.length) {
        await warmStandingsCache();
        cache = getStandingsCache();
      }
      const standings = cache?.data?.[rules.sportId] ?? [];
      if (standings.length === 0) {
        return res.status(503).json({
          success: false,
          error: "MAC standings are not available right now.",
        });
      }
      const data = await getScenarioData(rules.sportId, standings);
      recordFeedResult("scenarios", "Conference game results", true, { startedAt });
      return res.json({ success: true, ...data });
    } catch (error) {
      console.error(`Scenario data failed for ${sportId}:`, error);
      recordError("scenarios-route", error, { sportId });
      recordFeedResult("scenarios", "Conference game results", false, {
        startedAt,
        error: error instanceof Error ? error.message : "Could not load conference game results",
      });
      return res.status(502).json({
        success: false,
        error: "Could not load conference game results from the provider. Try again in a moment.",
      });
    }
  });
  
  // Register live stats routes
  app.use('/api/live-stats', liveStatsRoutes);

  // Relay the few audio streams the browser cannot fetch directly (HTTP streams
  // and hosts that block media requests). Only allowlisted hosts are accepted.
  app.use('/api/audio', audioLimiter, audioProxyRoutes);

  // Notification subscriptions and preferences (Web Push, FCM and APNs).
  app.use('/api/push', pushLimiter, pushRoutes);

  // Follow Live activities. Tokens live in their own table and never mix
  // with notification subscriptions.
  app.use('/api/live-activities', liveActivityLimiter, liveActivitiesRoutes);

  // Flags from the phone apps' jailbreak, root and debugger checks.
  app.use('/api/security', securityLimiter, securityRoutes);

  // Opt-in beta monitoring, crash reports and in-app feedback.
  app.use('/api/beta', betaLimiter, betaRoutes);

  // Installation-scoped server data deletion (no account needed).
  app.use('/api/privacy', privacyLimiter, privacyRoutes);

  // Admin-only sanitized operations diagnostics (timings, storage, push, Live Activities).
  app.use('/api/operations', operationsLimiter, operationsRoutes);

  // Scores for the user's own calendar day. When the MAC feed has already
  // moved on to tomorrow, this still returns the day they are still in.
  // ESPN answers for the sports it still publishes; the NCAA scoreboard answers
  // for the rest (softball, for example, is no longer in the ESPN API).
  // Season schedule for one sport from the school's own athletics site. The MAC
  // calendar drops games once they are a few days old, so this fills the gap.
  app.get("/api/schools/:schoolId/site-schedule", async (req, res) => {
    const { schoolId } = req.params;
    const sportId = typeof req.query.sportId === "string" ? req.query.sportId : "";
    if (!sportId) {
      res.status(400).json({ error: "sportId is required" });
      return;
    }
    const startedAt = Date.now();
    try {
      const season = await fetchSchoolSiteSchedule(schoolId, sportId);
      // A cached season returned while refreshing was not a provider attempt;
      // do not mark the feed unhealthy just because it is being verified.
      if (!season.refreshing) {
        const ok = season.games.length > 0 && !season.unavailable;
        recordFeedResult("school-schedule", "School schedules", ok, {
          startedAt,
          error: ok ? undefined : `No schedule games came back for ${schoolId}/${sportId}.`,
        });
      }
      if (season.retryAfterSeconds) {
        res.setHeader("Retry-After", String(season.retryAfterSeconds));
      }
      res.json({
        schoolId,
        sportId,
        season: season.season,
        seasonStart: season.seasonStart,
        games: season.games,
        stale: Boolean(season.stale),
        unavailable: Boolean(season.unavailable),
        refreshing: Boolean(season.refreshing),
        lastSuccessAt: season.lastSuccessAt ?? null,
        ...(season.retryAfterSeconds ? { retryAfterSeconds: season.retryAfterSeconds } : {}),
      });
    } catch (error) {
      console.log(`Site schedule failed for ${schoolId}/${sportId}:`, error instanceof Error ? error.message : error);
      recordFeedResult("school-schedule", "School schedules", false, {
        startedAt,
        error: error instanceof Error ? error.message : "Could not read the school schedule",
      });
      res.setHeader("Retry-After", "15");
      res.status(502).json({
        error: "Could not read the school schedule",
        message: error instanceof Error ? error.message : "School schedule lookup failed.",
        games: [],
        stale: false,
        unavailable: true,
        retryAfterSeconds: 15,
      });
    }
  });

  // The MAC's newest highlight videos, read from the conference's YouTube
  // channel feed. See highlightsService for how the feed works.
  app.get("/api/highlights", async (req, res) => {
    const startedAt = Date.now();
    try {
      const snapshot = await getHighlightsSnapshot({ refresh: req.query.refresh === "1" });
      // The service records feed health for every provider attempt, including
      // background verification of a saved list after a restart.
      if (snapshot.unavailable && snapshot.lastSuccessAt === null) {
        if (snapshot.retryAfterSeconds) {
          res.setHeader("Retry-After", String(snapshot.retryAfterSeconds));
        }
        return res.status(503).json({
          error: "The MAC highlights feed is not available right now. Try again in a moment.",
          message: snapshot.error,
          videos: [],
          updatedAt: null,
          lastSuccessAt: null,
          stale: true,
          unavailable: true,
          ...(snapshot.retryAfterSeconds ? { retryAfterSeconds: snapshot.retryAfterSeconds } : {}),
        });
      }
      if (snapshot.unavailable && snapshot.retryAfterSeconds) {
        res.setHeader("Retry-After", String(snapshot.retryAfterSeconds));
      }
      res.json({
        videos: snapshot.videos,
        updatedAt: snapshot.updatedAt,
        lastSuccessAt: snapshot.lastSuccessAt,
        stale: snapshot.stale,
        unavailable: snapshot.unavailable,
        refreshing: Boolean(snapshot.refreshing),
        ...(snapshot.error ? { error: snapshot.error } : {}),
        ...(snapshot.retryAfterSeconds ? { retryAfterSeconds: snapshot.retryAfterSeconds } : {}),
      });
    } catch (error) {
      console.error("Highlights route failed:", error);
      recordFeedResult("highlights", "MAC highlights", false, {
        startedAt,
        error: error instanceof Error ? error.message : "Highlights request failed",
      });
      res.status(503).json({
        error: "The MAC highlights feed is not available right now. Try again in a moment.",
        unavailable: true,
        stale: true,
        videos: [],
      });
    }
  });

  app.get("/api/espn/scores", scoreLimiter, async (req, res) => {
    try {
      const sportId = String(req.query.sportId || "all");
      const date =
        typeof req.query.date === "string" && /^\d{8}$/.test(req.query.date)
          ? req.query.date
          : undefined;

      // For "all", ask about every sport that has a game near this date. There
      // is no cap on the number of sports.
      let sports: string[];
      if (sportId === "all") {
        const active = date ? gameScheduleService.getSportsNearDate(date) : [];
        sports = active.length > 0 ? active : ["football", "mbball", "wbball"];
      } else {
        sports = [sportId];
      }

      const result = await getScoreboard(sports, date);
      const games = result.games;
      if (games.length > 0) {
        // Keep watching the boards that hold a live game, so the Scores list can
        // refresh itself without the page asking again every few seconds.
        watchScoreboards(games, date);
        // Cache them so /api/games/:id can open the game details page. A missing
        // score is undefined in a Game, not null.
        gameScheduleService.cacheGames(
          games.map((game) => ({
            ...game,
            homeTeamScore: game.homeTeamScore ?? undefined,
            awayTeamScore: game.awayTeamScore ?? undefined,
          })),
        );
      }
      return res.json(result);
    } catch (error) {
      console.error("Error fetching daily scores:", error);
      recordError("scores-route", error);
      return res.status(500).json({
        error: "Failed to fetch scores",
        games: [],
        updatedAt: null,
        lastSuccessAt: null,
        stale: true,
        unavailable: true,
        feeds: [],
      });
    }
  });

  // Current score in the compact shape a widget or notification can render.
  app.get("/api/live/score/:gameId", (req, res) => {
    const game = gameScheduleService.getGameById(req.params.gameId);
    if (!game) {
      return res.status(404).json({ error: "Game not found" });
    }
    return res.json({ score: toLockScreenScore(game) });
  });

  // Team stats for one game. The client knows the ESPN id for ESPN games; for
  // MAC games it sends the teams and date so we can find the ESPN twin.
  app.get("/api/espn/game-stats", statsLimiter, async (req, res) => {
    try {
      const sportId = String(req.query.sportId || "");
      const date = typeof req.query.date === "string" ? req.query.date : undefined;
      const homeTeamName = typeof req.query.homeTeamName === "string" ? req.query.homeTeamName : "";
      const awayTeamName = typeof req.query.awayTeamName === "string" ? req.query.awayTeamName : "";
      let eventId = typeof req.query.eventId === "string" ? req.query.eventId.replace(/^espn-/, "") : "";

      if (!eventId && sportId && date && homeTeamName && awayTeamName) {
        const games = await fetchEspnScores([sportId], date);
        // Same matching the live score uses, so a MAC game finds its ESPN twin
        // even when the feeds spell an opponent name differently.
        const twin = findEspnTwin({ sportId, homeTeamName, awayTeamName }, games);
        eventId = twin ? twin.game.id.replace(/^espn-/, "") : "";
      }

      if (!eventId || !sportId) {
        return res.json({ teams: null, players: [] });
      }

      const { teams, players } = await fetchEspnGameStats(sportId, eventId);
      return res.json({ teams, players });
    } catch (error) {
      console.error("Error fetching ESPN game stats:", error);
      return res.status(500).json({ error: "Failed to fetch game stats" });
    }
  });

  app.get("/api/ncaa/game/:gameId/boxscore", statsLimiter, async (req, res) => {
    try {
      const { gameId } = req.params;
      const cached = boxscoreCache.get(gameId);
      if (cached && Date.now() - cached.at < BOXSCORE_CACHE_MS) {
        return res.json(cached.data);
      }
      const data = await fetchNcaaBoxscore(gameId);
      if (boxscoreCache.size > 100) boxscoreCache.clear();
      boxscoreCache.set(gameId, { at: Date.now(), data });
      return res.json(data);
    } catch (error) {
      const statusCode =
        typeof (error as { statusCode?: unknown })?.statusCode === "number"
          ? (error as { statusCode: number }).statusCode
          : 502;
      if (statusCode >= 500) {
        console.error("Error fetching NCAA boxscore:", error);
        recordError("ncaa-boxscore", error, { gameId: req.params.gameId });
      }
      return res.status(statusCode).json({
        error:
          statusCode === 400
            ? "A valid NCAA game id is required."
            : statusCode === 404
              ? "NCAA game box score not found."
              : "Failed to fetch NCAA boxscore",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    }
  });
  
  // Playable audio and real watch destinations for one game. The calendar's raw
  // links are often a provider home or search page, so the server classifies
  // them and resolves known audio providers to a stream.
  app.get('/api/games/:gameId/media', async (req, res) => {
    try {
      const game = gameScheduleService.getGameById(req.params.gameId);
      if (!game) {
        return res.status(404).json({ error: 'Game not found' });
      }
      // Watch links are cheap to classify from the known game record and are
      // returned immediately. Audio provider probing gets at most 4.5 seconds
      // on this foreground request; its in-flight work continues and fills the
      // audio cache for the next request.
      const mediaPromise = resolveGameMedia(game);
      void mediaPromise.catch(() => {});
      let timer: NodeJS.Timeout | undefined;
      const media = await Promise.race([
        mediaPromise,
        new Promise<null>((resolve) => {
          timer = setTimeout(() => {
            resolve(null);
          }, 4500);
        }),
      ]).finally(() => {
        if (timer) clearTimeout(timer);
      });
      if (media) {
        return res.json(isGameMediaRefreshing(game) ? { ...media, refreshing: true } : media);
      }
      return res.json({
        gameId: game.id,
        audio: getCachedGameAudio(game),
        watch: buildWatchLinks(game),
        refreshing: true,
      });
    } catch (error) {
      console.error(`Error getting media for game ${req.params.gameId}:`, error);
      return res.status(500).json({ error: 'Failed to get game media' });
    }
  });

  // API endpoint to get a game by ID. The known record is returned at once;
  // provider scoring refresh and logo/watch enrichment run in the background.
  // Box score stats and media have their own endpoints and refresh separately.
  app.get('/api/games/:gameId', gameLimiter, async (req, res) => {
    try {
      const { gameId } = req.params;

      const game = gameScheduleService.getGameById(gameId);
      if (!game) {
        return res.status(404).json({ error: 'Game not found' });
      }

      // Only a live, delayed, suspended or soon-to-start game asks the provider
      // for an update. Final and cancelled games stop refreshing at once.
      const shouldRefresh = shouldRefreshGameDetails(game);
      const needsEnrich =
        !game.id.startsWith("espn-") &&
        !game.id.startsWith("ncaa-") &&
        (!game.homeTeamLogo || !game.awayTeamLogo || !game.links?.espn);

      if (shouldRefresh) {
        // Shared/throttled inside liveScoreService; failures keep the last
        // verified record and mark unfinished games stale for the next poll.
        void refreshGameDetailed(gameId).catch(() => {});
      }
      if (needsEnrich) {
        void enrichGameFromEspn(gameId).catch(() => {});
      }

      const responseGame: Game & { refreshing?: boolean } = { ...game };
      if (shouldRefresh) responseGame.refreshing = true;
      return res.json(responseGame);
    } catch (error) {
      console.error(`Error getting game ${req.params.gameId}:`, error);
      recordError("game-details", error, { gameId: req.params.gameId });
      res.status(500).json({ error: 'Failed to get game' });
    }
  });
  
  // Reader preferences live on the device. The old shared demo-user routes
  // were removed so no reader can read or change another reader's settings.

  // The old open URL proxy routes for standings and RSS were removed. The app
  // reads those sources through the fixed feeds in newsService and
  // googleSheetsService, so no caller can ask the server to fetch an arbitrary
  // address.

  // Old builds asked for one global reader mode before a tap. Every story now
  // opens in the native reader and permissions are set per source in
  // shared/newsSources.ts. This endpoint stays for compatibility and reports
  // the source policies for diagnostics.
  app.get("/api/news/reader-mode", newsLimiter, (_req, res) => {
    res.setHeader("Cache-Control", "private, max-age=60");
    res.json({
      mode: "native",
      legacySummaryCap:
        String(process.env.NEWS_READER_MODE ?? "").trim().toLowerCase() === "summary",
      sources: NEWS_SOURCE_CONFIGS.map((source) => ({
        id: source.id,
        name: source.name,
        policy: source.policy,
        rssContent: source.rssContent,
        articleSource: source.articleSource,
      })),
    });
  });

  // Every article from every MAC athletics site, newest first.
  // The client asks for this once per school filter instead of parsing 12 feeds.
  app.get("/api/news", newsLimiter, (req, res, next) => {
    if (req.query.refresh === "1") return newsRefreshLimiter(req, res, next);
    next();
  }, async (req, res) => {
    try {
      const schoolId = typeof req.query.schoolId === "string" ? req.query.schoolId : undefined;
      if (req.query.refresh === "1") clearNewsCache();
      const parseIdList = (value: unknown): string[] =>
        typeof value === "string"
          ? Array.from(
              new Set(
                value
                  .split(",")
                  .map((entry) => entry.trim())
                  .filter(Boolean),
              ),
            ).slice(0, 40)
          : [];
      const schools = parseIdList(req.query.schools);
      const sports = parseIdList(req.query.sports);
      const favoriteSchoolId =
        typeof req.query.favorite === "string" ? req.query.favorite.trim() : undefined;

      const wantsPage =
        req.query.limit !== undefined ||
        req.query.offset !== undefined ||
        req.query.page !== undefined;
      const rawLimit = Number(req.query.limit);
      const rawOffset =
        req.query.offset !== undefined
          ? Number(req.query.offset)
          : req.query.page !== undefined
            ? (Math.max(1, Math.floor(Number(req.query.page) || 1)) - 1) * Math.max(1, Math.floor(rawLimit) || 30)
            : 0;
      const limit = wantsPage
        ? Math.min(100, Math.max(1, Number.isFinite(rawLimit) && rawLimit > 0 ? Math.floor(rawLimit) : 30))
        : 30;
      const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.floor(rawOffset) : 0;

      // The provider fetches share in-flight work and use saved snapshots, so
      // a slow provider never delays a request that already has verified data.
      // A cold request gets at most a 4.5 second foreground wait; provider work
      // continues in the background and fills the cache for the next request.
      let timer: NodeJS.Timeout | undefined;
      const items = await Promise.race([
        fetchNews(schoolId),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(new Error("The news feed is still loading. Cached headlines will appear when ready."));
          }, 4500);
        }),
      ]).finally(() => {
        if (timer) clearTimeout(timer);
      });

      // Filtering, favorite-school priority and de-duplication run on the full
      // feed before pagination. Every matching story keeps its place on the
      // page where it belongs instead of disappearing behind page 1.
      const feedItems = filterAndPrioritizeNews(items, {
        schools,
        sports,
        favoriteSchoolId: !schoolId || schoolId === "all" ? favoriteSchoolId || null : null,
      });

      const stale = isNewsStale(schoolId);
      const refreshing = isNewsRefreshing(schoolId);
      const lastSuccessAt = getNewsLastSuccessAt(schoolId);
      // The service records news feed health for every provider attempt,
      // including background verification of saved stories after a restart.
      if (stale) res.setHeader("X-Data-Stale", "1");
      if (!wantsPage) {
        // Older app builds expect a plain array from /api/news.
        res.json(feedItems);
        return;
      }
      const page = feedItems.slice(offset, offset + limit);
      const hasMore = offset + page.length < feedItems.length;
      res.json({
        items: page,
        total: feedItems.length,
        offset,
        limit,
        hasMore,
        nextOffset: hasMore ? offset + page.length : null,
        updatedAt: lastSuccessAt,
        lastSuccessAt,
        stale,
        refreshing,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "News request failed";
      console.error("Error fetching news:", message);
      res.setHeader("Retry-After", "15");
      res.status(503).json({
        message: "News feeds are not available right now. Try again in a moment.",
        error: message,
        unavailable: true,
        retryAfterSeconds: 15,
      });
    }
  });

  // Per-provider health for National Media. Shows which outlet feed or Google
  // News search answered on the latest fetch without exposing credentials.
  app.get("/api/national-news/providers", newsLimiter, (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      stale: isNewsStale("national"),
      providers: getNationalNewsProviderStatus(),
    });
  });

  // One story for the native reader. Full text is returned only for
  // authorized-full sources; every other source gets its permitted feed
  // excerpt or summary so the reader can show it with a link to the original.
  app.get("/api/news/article", articleLimiter, async (req, res) => {
    try {
      const rawUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
      if (!isSafePublisherUrl(rawUrl)) {
        res.status(400).json({ message: "This story link is not a valid web address." });
        return;
      }
      const article = await fetchArticle(rawUrl);
      if (!article) {
        res.status(422).json({ message: "This story is not available right now." });
        return;
      }
      res.setHeader("Cache-Control", "private, max-age=60");
      res.json(article);
    } catch (error) {
      console.error("Error fetching article:", error);
      res.status(502).json({ message: "The story could not load right now." });
    }
  });

  // Fan blogs from outside sites, read from their public RSS feeds. The list
  // holds post details. The reader asks for one post when a fan opens it.
  app.get("/api/fan-blogs", fanBlogLimiter, async (_req, res) => {
    try {
      res.json(await getFanBlogsFeed());
    } catch (error) {
      console.error("Error fetching fan blogs:", error);
      res.status(502).json({ message: "Fan blogs did not load." });
    }
  });

  app.get("/api/fan-blogs/:sourceId/:slug", fanBlogLimiter, async (req, res) => {
    try {
      const post = await getFanBlogPost(req.params.sourceId, req.params.slug);
      if (!post) {
        res.status(404).json({ message: "Fan blog post not found." });
        return;
      }
      res.json({ post });
    } catch (error) {
      console.error("Error fetching fan blog post:", error);
      res.status(502).json({ message: "Fan blog post did not load." });
    }
  });

  // Public podcast RSS feeds. Only shows listed in shared/podcasts.ts can be
  // requested; the old MAC Sports Connection route stays for older app builds.
  const sendPodcastFeed = async (podcastId: PodcastFeedId, res: Response) => {
    try {
      const { xml, stale, refreshing, lastSuccessAt } = await getPodcastFeed(podcastId);
      res.set("Content-Type", "application/xml; charset=utf-8");
      if (stale) res.set("X-Feed-Stale", "true");
      if (refreshing) res.set("X-Data-Refreshing", "1");
      if (lastSuccessAt) res.set("X-Data-Updated-At", lastSuccessAt);
      res.send(xml);
    } catch (error) {
      console.error("Error fetching podcast RSS feed:", error);
      const errorMessage = error instanceof Error ? error.message : String(error);
      res.status(502).json({ message: "Failed to fetch podcast RSS feed", error: errorMessage });
    }
  };

  app.get("/api/fetch-podcast-rss", podcastLimiter, async (_req, res) => {
    await sendPodcastFeed(DEFAULT_PODCAST_ID, res);
  });

  app.get("/api/podcasts/:podcastId/feed", podcastLimiter, async (req, res) => {
    const { podcastId } = req.params;
    if (!isPodcastFeedId(podcastId)) {
      res.status(404).json({ message: "Podcast not found" });
      return;
    }
    await sendPodcastFeed(podcastId, res);
  });

  // Unknown API paths answer with JSON 404 instead of the app's HTML page.
  app.use("/api", (_req, res) => {
    res.status(404).json({ message: "API route not found" });
  });

  const httpServer = createServer(app);

  // WebSocket safety limits. Values can be lowered for checks, never raised
  // past the hard caps below.
  const readLimit = (name: string, fallback: number, min: number, max: number): number => {
    const value = Number(process.env[name]);
    if (!Number.isFinite(value) || value < min) return fallback;
    return Math.min(Math.floor(value), max);
  };
  const wsMaxPayloadBytes = readLimit('WS_MAX_PAYLOAD_BYTES', 16 * 1024, 256, 1024 * 1024);
  const wsMaxConnections = readLimit('WS_MAX_CONNECTIONS', 2000, 1, 10000);
  const wsMaxConnectionsPerIp = readLimit('WS_MAX_CONNECTIONS_PER_IP', 100, 1, 1000);
  const wsMaxConnectAttempts = readLimit('WS_MAX_CONNECT_ATTEMPTS', 180, 1, 5000);
  const wsConnectWindowMs = 10_000;
  const wsMaxMessages = readLimit('WS_MAX_MESSAGES_PER_WINDOW', 60, 1, 10000);
  const wsMessageWindowMs = 10_000;
  const wsMaxSubscriptions = readLimit('WS_MAX_SUBSCRIPTIONS', 20, 1, 500);
  const wsMaxInvalidMessages = readLimit('WS_MAX_INVALID_MESSAGES', 10, 1, 1000);
  const wsHeartbeatIntervalMs = readLimit('WS_HEARTBEAT_INTERVAL_MS', 30_000, 500, 300_000);
  const wsIdleTimeoutMs = readLimit('WS_IDLE_TIMEOUT_MS', 300_000, 1_000, 3_600_000);

  const clients = new Set<WebSocket>();
  const wsStates = new Map<WebSocket, { alive: boolean; ip: string; lastMessageAt: number }>();
  const activeByIp = new Map<string, number>();
  const connectAttempts = new Map<string, { windowStart: number; count: number }>();
  const admittedIps = new WeakMap<object, string>();
  const connectedRequests = new WeakSet<object>();

  const clientIp = (req: IncomingMessage): string => {
    const raw = req.headers['x-forwarded-for'];
    const header = Array.isArray(raw) ? raw[0] : raw;
    const first = typeof header === 'string' ? header.split(',')[0]?.trim() : '';
    const ip = first || req.socket.remoteAddress || 'unknown';
    return ip.slice(0, 64);
  };

  const releaseIp = (ip: string) => {
    const current = activeByIp.get(ip) ?? 0;
    if (current <= 1) activeByIp.delete(ip);
    else activeByIp.set(ip, current - 1);
  };

  const closeWithError = (ws: WebSocket, code: string, message: string) => {
    try {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'error', code, message }));
      }
    } catch {
      // The socket is already closing.
    }
    try {
      ws.close(1008, message.slice(0, 100));
    } catch {
      ws.terminate();
      return;
    }
    const timer = setTimeout(() => {
      if (ws.readyState !== WebSocket.CLOSED) ws.terminate();
    }, 1000);
    timer.unref?.();
  };

  // Connection limits are checked before the handshake is accepted.
  const verifyClient = (
    info: { req: IncomingMessage },
    done: (accepted: boolean, code?: number, message?: string) => void,
  ) => {
    const ip = clientIp(info.req);
    const now = Date.now();
    if (clients.size >= wsMaxConnections) {
      done(false, 503, 'Server connection limit reached');
      return;
    }
    if ((activeByIp.get(ip) ?? 0) >= wsMaxConnectionsPerIp) {
      done(false, 429, 'Too many connections from this address');
      return;
    }
    let attempt = connectAttempts.get(ip);
    if (!attempt || now - attempt.windowStart >= wsConnectWindowMs) {
      attempt = { windowStart: now, count: 0 };
      connectAttempts.set(ip, attempt);
      if (connectAttempts.size > 5000) {
        for (const [key, entry] of Array.from(connectAttempts.entries())) {
          if (now - entry.windowStart >= wsConnectWindowMs) connectAttempts.delete(key);
        }
      }
    }
    attempt.count += 1;
    if (attempt.count > wsMaxConnectAttempts) {
      done(false, 429, 'Too many connection attempts');
      return;
    }
    activeByIp.set(ip, (activeByIp.get(ip) ?? 0) + 1);
    admittedIps.set(info.req, ip);
    info.req.once('close', () => {
      if (!connectedRequests.has(info.req)) releaseIp(ip);
    });
    done(true);
  };

  // Create WebSocket server on a distinct path. The payload cap closes larger
  // frames with code 1009 before they reach the app. verifyClient enforces the
  // connection limits before the handshake is accepted.
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    maxPayload: wsMaxPayloadBytes,
    verifyClient,
  });

  console.log('WebSocket server initialized on path: /ws');

  // Helper function to broadcast to all connected clients
  const broadcast = (data: any) => {
    const message = JSON.stringify(data);
    clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.send(message);
        } catch {
          // A socket that failed mid-send is cleaned up by its close handler.
        }
      }
    });
  };

  let lastWsErrorRecordAt = 0;
  let wsErrorsSinceRecord = 0;

  // WebSocket connection handler
  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    const ip = admittedIps.get(req) ?? clientIp(req);
    connectedRequests.add(req);
    clients.add(ws);
    const state = { alive: true, ip, released: false, lastMessageAt: Date.now() };
    wsStates.set(ws, state);

    let windowStart = Date.now();
    let windowCount = 0;
    let invalidCount = 0;
    let rateClosed = false;
    let lastInvalidNoticeAt = 0;
    const subscriptions = new Set<string>();

    ws.on('pong', () => {
      state.alive = true;
    });

    // Handle incoming messages
    ws.on('message', (raw, isBinary) => {
      state.alive = true;
      state.lastMessageAt = Date.now();
      if (rateClosed) return;

      const now = Date.now();
      if (now - windowStart >= wsMessageWindowMs) {
        windowStart = now;
        windowCount = 0;
      }
      windowCount += 1;
      if (windowCount > wsMaxMessages) {
        rateClosed = true;
        closeWithError(ws, 'rate_limited', 'Too many messages. Slow down.');
        return;
      }

      let data: any;
      try {
        if (isBinary) throw new Error('binary frame');
        data = JSON.parse(raw.toString());
        if (!data || typeof data !== 'object') throw new Error('not an object');
      } catch {
        invalidCount += 1;
        if (invalidCount > wsMaxInvalidMessages) {
          rateClosed = true;
          closeWithError(ws, 'invalid_json', 'Too many invalid messages.');
          return;
        }
        if (now - lastInvalidNoticeAt > 5000) {
          lastInvalidNoticeAt = now;
          try {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({
                type: 'error',
                code: 'invalid_json',
                message: 'Message must be a JSON object.',
              }));
            }
          } catch {
            // The socket is already closing.
          }
        }
        return;
      }

      // Handle different message types
      switch (data.type) {
        case 'subscribe':
          // Confirm the subscription and send the current cached copy so a
          // page or reconnect can draw the game at once.
          if (typeof data.gameId === 'string' && data.gameId.length > 0 && data.gameId.length <= 128) {
            if (!subscriptions.has(data.gameId) && subscriptions.size >= wsMaxSubscriptions) {
              try {
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({
                    type: 'error',
                    code: 'subscription_limit',
                    message: 'Too many game subscriptions on this connection.',
                  }));
                }
              } catch {
                // The socket is already closing.
              }
              break;
            }
            subscriptions.add(data.gameId);
            ws.send(JSON.stringify({
              type: 'subscribed',
              gameId: data.gameId
            }));
            const current = gameScheduleService.getGameById(data.gameId);
            if (current) {
              ws.send(JSON.stringify({
                type: 'gameUpdate',
                gameId: data.gameId,
                game: current,
                dataSource: current.dataSource ?? 'espn',
                timestamp: new Date().toISOString(),
              }));
            }
          }
          break;

        case 'unsubscribe':
          if (typeof data.gameId === 'string' && data.gameId.length > 0 && data.gameId.length <= 128) {
            subscriptions.delete(data.gameId);
            ws.send(JSON.stringify({
              type: 'unsubscribed',
              gameId: data.gameId
            }));
          }
          break;

        case 'PING':
          // Respond to keep-alive pings
          ws.send(JSON.stringify({ type: 'PONG', timestamp: new Date().toISOString() }));
          break;

        default:
          // Unknown message types are ignored without logging their contents.
          break;
      }
    });

    // Handle client disconnection
    ws.on('close', () => {
      if (state.released) return;
      state.released = true;
      clients.delete(ws);
      wsStates.delete(ws);
      releaseIp(state.ip);
    });

    // Handle errors
    ws.on('error', (error) => {
      wsErrorsSinceRecord += 1;
      const now = Date.now();
      // One stored error per minute under a connection storm. No payload or
      // per-message logging here.
      if (now - lastWsErrorRecordAt >= 60_000) {
        const count = wsErrorsSinceRecord;
        wsErrorsSinceRecord = 0;
        lastWsErrorRecordAt = now;
        void recordError('websocket', error, { count });
      }
    });

    // Send a welcome message
    ws.send(JSON.stringify({ 
      type: 'info', 
      payload: { message: 'Connected to Mobile #MACtion WebSocket server' } 
    }));
  });

  wss.on('error', (error) => {
    void recordError('websocket-server', error);
  });

  // Heartbeat: ping open sockets and drop the ones that stop answering. A
  // socket that answers pings but sends no application messages for the idle
  // timeout is closed too, so abandoned pages and half-open mobile sockets do
  // not hold resources. Clients send PING every 25 seconds while they are open.
  const heartbeatTimer = setInterval(() => {
    const now = Date.now();
    for (const [ws, state] of Array.from(wsStates.entries())) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      if (!state.alive) {
        ws.terminate();
        continue;
      }
      if (now - state.lastMessageAt >= wsIdleTimeoutMs) {
        try {
          ws.close(1000, 'Idle timeout');
        } catch {
          ws.terminate();
          continue;
        }
        const closeTimer = setTimeout(() => {
          if (ws.readyState !== WebSocket.CLOSED) ws.terminate();
        }, 1_000);
        closeTimer.unref?.();
        continue;
      }
      state.alive = false;
      try {
        ws.ping();
      } catch {
        ws.terminate();
      }
    }
  }, wsHeartbeatIntervalMs);
  heartbeatTimer.unref?.();

  httpServer.on('close', () => {
    clearInterval(heartbeatTimer);
    for (const ws of Array.from(clients)) {
      try {
        ws.terminate();
      } catch {
        // The socket is already closed.
      }
    }
    clients.clear();
    wsStates.clear();
  });

  // A game on a watched scoreboard changed. Every open page gets it, so its
  // Scores list shows the new score without a request to a provider.
  onBoardUpdate((game) => {
    broadcast({ type: 'scoresUpdate', game, timestamp: new Date().toISOString() });
    void handleNotificationGameUpdate(game).catch((error) => {
      console.error(
        "Notification score update failed:",
        error instanceof Error ? error.message : error,
      );
    });
  });


  return httpServer;
}
