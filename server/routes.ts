import type { Express } from "express";
import { createServer, type Server } from "http";
import { readFileSync } from "fs";
import { Game, NewsItem, Player } from "@shared/schema";
import { macPlayers } from "./data/macPlayers";
import axios from "axios";
import { WebSocketServer, WebSocket } from "ws";
import importerRoutes from "./routes/importer";
import googleSheetsRoutes, { getStandingsCache, warmStandingsCache } from "./routes/googleSheets";
import { getScenarioData } from "./services/scenarioService";
import { getScenarioRulesForSport } from "@shared/scenarioRules";
import liveStatsRoutes from "./routes/livestats";
import audioProxyRoutes from "./routes/audio";
import { registerPublicPages } from "./routes/publicPages";
import pushRoutes from "./routes/push";
import { startGameStartAlertsWatcher } from "./services/gameStartAlerts";
import { resolveGameMedia } from "./services/gameMediaService";
import express from "express";
import path from "path";
import { gameScheduleService } from "./services/gameScheduleService";
import { fetchNcaaBoxscore } from "./services/ncaaService";
import { fetchEspnScores, espnSportPath } from "./services/espnScoreboardService";
import {
  followGame,
  unfollowGame,
  onLiveScoreUpdate,
  onBoardUpdate,
  watchScoreboards,
  refreshGameDetailed,
  enrichGameFromEspn,
  findEspnTwin,
  toLockScreenScore,
} from "./services/liveScoreService";
import { getScoreboard } from "./services/scoreboardService";
import { getRecentErrors, getErrorCount, recordError } from "./services/errorMonitor";
import { isDatabaseAvailable } from "./lib/sqliteDb";
import { createRateLimiter } from "./lib/rateLimit";
import { isAllowedNewsUrl } from "./lib/urlAllowlist";
import { fetchEspnGameStats } from "./services/espnGameStatsService";
import { dataImporter } from "./services/dataImporter";
import { fetchNews, clearNewsCache } from "./services/newsService";
import { fetchSchoolSiteSchedule } from "./services/schoolScheduleService";
import { fetchArticle } from "./services/articleService";
import { fetchHighlights } from "./services/highlightsService";
import { getKnownFeedHealth, recordFeedResult } from "./services/feedHealth";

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
let podcastCache: { at: number; data: string } | null = null;
const PODCAST_CACHE_MS = 10 * 60 * 1000;

export async function registerRoutes(app: Express): Promise<Server> {
  // Public store-listing pages. They load without the app bundle and must be
  // registered before the app's catch-all route.
  registerPublicPages(app);

  // A fast answer for hosts and uptime checks. It touches no cache and no
  // outside site, so it stays up when a school site is slow.
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, uptime: Math.round(process.uptime()), version: APP_VERSION });
  });

  // Health and last update time for every outside data feed. The Settings
  // screen reads this to show a broken feed and its last good fetch.
  app.get("/api/status", (_req, res) => {
    const feeds = getKnownFeedHealth();
    const recentErrors = getRecentErrors(1);
    res.json({
      ok: true,
      now: new Date().toISOString(),
      uptime: Math.round(process.uptime()),
      feeds,
      broken: feeds.filter((feed) => feed.status === "down").length,
      errorCount: getErrorCount(),
      lastErrorAt: recentErrors[0]?.at ?? null,
      storage: { durable: isDatabaseAvailable() },
    });
  });

  // Tight limits protect outside providers as well as the server.
  const scoreLimiter = createRateLimiter({ scope: "scores", max: 120 });
  const liveWriteLimiter = createRateLimiter({ scope: "live-write", max: 90 });
  const gameLimiter = createRateLimiter({ scope: "game", max: 240 });
  const statsLimiter = createRateLimiter({ scope: "game-stats", max: 60 });
  const newsLimiter = createRateLimiter({ scope: "news", max: 60 });
  const newsRefreshLimiter = createRateLimiter({ scope: "news-refresh", max: 3 });
  const articleLimiter = createRateLimiter({ scope: "article", max: 60 });
  const podcastLimiter = createRateLimiter({ scope: "podcast", max: 20 });
  const importLimiter = createRateLimiter({ scope: "import", max: 60 });
  const audioLimiter = createRateLimiter({ scope: "audio", max: 60 });
  const pushLimiter = createRateLimiter({ scope: "push", max: 60 });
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
    res.json(players);
  });

  // Keep the calendar cache warm. The MAC feed drops games when the day changes,
  // so we remember today's games even if no client opens the app during them.
  const warmCalendar = async () => {
    try {
      const games = await dataImporter.importMacCalendar();
      gameScheduleService.cacheGames(games);
    } catch (error) {
      console.error("Calendar warm cache failed:", error);
    }
  };
  setTimeout(warmCalendar, 8000);
  const warmCalendarTimer = setInterval(warmCalendar, 10 * 60 * 1000);
  warmCalendarTimer.unref?.();

  // Check the calendar once a minute for games that are starting.
  startGameStartAlertsWatcher();
  
  // Register Google Sheets routes
  app.use('/api/sheets', googleSheetsRoutes);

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

  // Game-start alert subscriptions (Web Push, FCM and APNs).
  app.use('/api/push', pushLimiter, pushRoutes);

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
      recordFeedResult("school-schedule", "School schedules", season.games.length > 0, {
        startedAt,
        error: season.games.length > 0 ? undefined : `No schedule games came back for ${schoolId}/${sportId}.`,
      });
      res.json({
        schoolId,
        sportId,
        season: season.season,
        seasonStart: season.seasonStart,
        games: season.games,
      });
    } catch (error) {
      console.log(`Site schedule failed for ${schoolId}/${sportId}:`, error);
      recordFeedResult("school-schedule", "School schedules", false, {
        startedAt,
        error: error instanceof Error ? error.message : "Could not read the school schedule",
      });
      res.status(502).json({ error: "Could not read the school schedule" });
    }
  });

  // The MAC's newest highlight videos, read from the conference's YouTube
  // channel feed. See highlightsService for how the feed works.
  app.get("/api/highlights", async (req, res) => {
    const startedAt = Date.now();
    try {
      const videos = await fetchHighlights();
      recordFeedResult("highlights", "MAC highlights", videos.length > 0, {
        startedAt,
        error: videos.length > 0 ? undefined : "The highlights feed returned no videos.",
      });
      res.json({ videos, updatedAt: new Date().toISOString() });
    } catch (error) {
      console.log("Highlights feed failed:", error);
      recordFeedResult("highlights", "MAC highlights", false, {
        startedAt,
        error: error instanceof Error ? error.message : "Highlights request failed",
      });
      res.status(502).json({ error: "Could not read the MAC highlights feed" });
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

  // Follow one game so the live poller watches it and pushes changes over the
  // WebSocket. The reply is the small payload a phone lock screen needs.
  app.post("/api/live/follow", liveWriteLimiter, async (req, res) => {
    try {
      const gameId = typeof req.body?.gameId === "string" ? req.body.gameId : "";
      if (!gameId) {
        return res.status(400).json({ error: "gameId is required" });
      }
      const clientId = typeof req.body?.clientId === "string" ? req.body.clientId.trim() : "";
      if (!clientId) {
        return res.status(400).json({ error: "clientId is required" });
      }

      const game = gameScheduleService.getGameById(gameId);
      if (!game) {
        return res.status(404).json({ error: "Game not found" });
      }

      if (!followGame(gameId, clientId)) {
        return res.status(429).json({ error: "Too many games followed" });
      }

      return res.json({ score: toLockScreenScore(game) });
    } catch (error) {
      console.error("Error following game:", error);
      recordError("live-follow", error);
      return res.status(500).json({ error: "Failed to follow game" });
    }
  });

  app.post("/api/live/unfollow", liveWriteLimiter, (req, res) => {
    const gameId = typeof req.body?.gameId === "string" ? req.body.gameId : "";
    const clientId = typeof req.body?.clientId === "string" ? req.body.clientId.trim() : "";
    if (!gameId || !clientId) {
      return res.status(400).json({ error: "gameId and clientId are required" });
    }
    unfollowGame(gameId, clientId);
    return res.json({ ok: true });
  });

  // Current score in the compact shape a lock screen widget can render.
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
      console.error("Error fetching NCAA boxscore:", error);
      recordError("ncaa-boxscore", error, { gameId: req.params.gameId });
      return res.status(500).json({ error: "Failed to fetch NCAA boxscore" });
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
      const media = await resolveGameMedia(game);
      return res.json(media);
    } catch (error) {
      console.error(`Error getting media for game ${req.params.gameId}:`, error);
      return res.status(500).json({ error: 'Failed to get game media' });
    }
  });

  // API endpoint to get a game by ID
  app.get('/api/games/:gameId', gameLimiter, async (req, res) => {
    try {
      const { gameId } = req.params;
      
      // For other games, check if we have it in the game schedule service
      let game = gameScheduleService.getGameById(gameId);

      if (game) {
        // The cached copy is from the moment the list loaded. A game near this
        // time can start, change score or finish since then, so ask the provider
        // again before the details page shows a status.
        const start = new Date(game.startTime || game.scheduledTime || "").getTime();
        const nearNow = Number.isFinite(start) && Math.abs(Date.now() - start) < 12 * 60 * 60 * 1000;
        let refreshFailed = false;
        if (game.status === "live" || nearNow) {
          const refreshed = await refreshGameDetailed(gameId);
          if (refreshed.game) game = refreshed.game;
          refreshFailed = refreshed.attempted && !refreshed.refreshed && Boolean(refreshed.error);
        }
        // The calendar feed has no team logos and no watch link, so take them
        // from the ESPN copy of the game.
        game = (await enrichGameFromEspn(gameId)) ?? game;
        // A failed refresh keeps the last verified record and marks it stale.
        if (refreshFailed && game.status !== "final" && game.status !== "cancelled") {
          game = { ...game, stale: true };
        }
        return res.json(game);
      }
      
      // If we don't have the game, return a 404
      return res.status(404).json({ error: 'Game not found' });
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

  // Every article from every MAC athletics site, newest first.
  // The client asks for this once per school filter instead of parsing 12 feeds.
  app.get("/api/news", newsLimiter, (req, res, next) => {
    if (req.query.refresh === "1") return newsRefreshLimiter(req, res, next);
    next();
  }, async (req, res) => {
    try {
      const schoolId = typeof req.query.schoolId === "string" ? req.query.schoolId : undefined;
      if (req.query.refresh === "1") clearNewsCache();

      const items = await fetchNews(schoolId);
      recordFeedResult("news", "School news feeds", items.length > 0, {
        error: items.length > 0 ? undefined : "The news feeds returned no stories.",
      });
      res.json(items);
    } catch (error) {
      console.error("Error fetching news:", error);
      recordFeedResult("news", "School news feeds", false, {
        error: error instanceof Error ? error.message : "News request failed",
      });
      res.status(500).json({ message: "Failed to fetch news" });
    }
  });

  // The full text of one story, read from the site that published it. A null
  // answer means the real text was not on the page, so the app says so.
  app.get("/api/news/article", articleLimiter, async (req, res) => {
    try {
      const url = typeof req.query.url === "string" ? req.query.url : "";
      if (!isAllowedNewsUrl(url)) {
        res.status(403).json({ message: "This story link is not from a MAC news site." });
        return;
      }
      const article = await fetchArticle(url);
      if (!article) {
        res.status(422).json({ message: "The full story is not available from this site." });
        return;
      }
      res.json(article);
    } catch (error) {
      console.error("Error fetching article:", error);
      res.status(502).json({ message: "The full story did not load." });
    }
  });

  // API endpoint for fetching the podcast RSS feed
  app.get("/api/fetch-podcast-rss", podcastLimiter, async (_req, res) => {
    try {
      const url = "https://rss.art19.com/mac-sports-connection-podcast";
      res.set('Content-Type', 'application/xml');
      if (podcastCache && Date.now() - podcastCache.at < PODCAST_CACHE_MS) {
        res.send(podcastCache.data);
        return;
      }
      console.log(`Server fetching podcast RSS from: ${url}`);
      
      // Make the request to the podcast host, with a fixed timeout and response size cap.
      const response = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        },
        timeout: 15000,
        maxContentLength: 5 * 1024 * 1024,
        maxBodyLength: 5 * 1024 * 1024,
        maxRedirects: 5,
        validateStatus: function (status) {
          return status >= 200 && status < 300;
        }
      });
      const xml = typeof response.data === "string" ? response.data : String(response.data ?? "");
      if (xml.trim()) podcastCache = { at: Date.now(), data: xml };
      res.send(podcastCache?.data ?? xml);
    } catch (error) {
      console.error("Error fetching podcast RSS feed:", error);
      recordError("podcast-rss", error);
      if (podcastCache) {
        res.set('Content-Type', 'application/xml');
        res.send(podcastCache.data);
        return;
      }
      const errorMessage = error instanceof Error ? error.message : String(error);
      res.status(502).json({ message: "Failed to fetch podcast RSS feed", error: errorMessage });
    }
  });

  // Unknown API paths answer with JSON 404 instead of the app's HTML page.
  app.use("/api", (_req, res) => {
    res.status(404).json({ message: "API route not found" });
  });

  const httpServer = createServer(app);

  // Create WebSocket server on a distinct path
  const wss = new WebSocketServer({ 
    server: httpServer, 
    path: '/ws' 
  });
  
  console.log('WebSocket server initialized on path: /ws');

  // Store connected clients and their subscriptions
  const clients = new Set<WebSocket>();
  const gameSubscriptions = new Map<string, Set<WebSocket>>();

  // Helper function to broadcast to all connected clients
  const broadcast = (data: any) => {
    const message = JSON.stringify(data);
    clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    });
  };

  // Broadcast game update to subscribers of a specific game
  const broadcastGameUpdate = (gameId: string, game: Game, dataSource: 'espn' | 'sidearm' | 'mac' | 'ncaa') => {
    if (!gameSubscriptions.has(gameId)) return;
    
    const subscribers = gameSubscriptions.get(gameId);
    if (!subscribers) return;
    
    const message = JSON.stringify({
      type: 'gameUpdate',
      gameId,
      game,
      dataSource,
      timestamp: new Date().toISOString()
    });
    
    subscribers.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    });
    
    console.log(`Broadcasting game update for ${gameId} to ${subscribers.size} clients`);
  };

  // WebSocket connection handler
  wss.on('connection', (ws) => {
    console.log('WebSocket client connected');
    clients.add(ws);
    
    // Keep track of the games this client is subscribed to
    const clientSubscriptions = new Set<string>();

    // Handle incoming messages
    ws.on('message', (message) => {
      try {
        const data = JSON.parse(message.toString());
        console.log('Received message:', data);

        // Handle different message types
        switch (data.type) {
          case 'subscribe':
            // Client wants to subscribe to a game's updates
            if (typeof data.gameId === 'string' && data.gameId.length > 0 && data.gameId.length <= 128) {
              // Create a subscription set for this game if it doesn't exist
              if (!gameSubscriptions.has(data.gameId)) {
                gameSubscriptions.set(data.gameId, new Set<WebSocket>());
              }
              
              // Add this client to the game's subscribers
              const gameSubscribers = gameSubscriptions.get(data.gameId);
              if (gameSubscribers) {
                gameSubscribers.add(ws);
                clientSubscriptions.add(data.gameId);
                console.log(`Client subscribed to game ${data.gameId}, total subscribers: ${gameSubscribers.size}`);
                
                // Send an acknowledgment
                ws.send(JSON.stringify({
                  type: 'subscribed',
                  gameId: data.gameId
                }));

                // Send the current cached copy so a reconnect recovers at once.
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
            }
            break;
            
          case 'unsubscribe':
            // Client wants to unsubscribe from a game's updates
            if (data.gameId && gameSubscriptions.has(data.gameId)) {
              const gameSubscribers = gameSubscriptions.get(data.gameId);
              if (gameSubscribers) {
                gameSubscribers.delete(ws);
                clientSubscriptions.delete(data.gameId);
                console.log(`Client unsubscribed from game ${data.gameId}, remaining subscribers: ${gameSubscribers.size}`);
                
                // Clean up empty subscription sets
                if (gameSubscribers.size === 0) {
                  gameSubscriptions.delete(data.gameId);
                }
                
                // Send an acknowledgment
                ws.send(JSON.stringify({
                  type: 'unsubscribed',
                  gameId: data.gameId
                }));
              }
            }
            break;
            
          case 'PING':
            // Respond to keep-alive pings
            ws.send(JSON.stringify({ type: 'PONG', timestamp: new Date().toISOString() }));
            break;
            
          default:
            console.log('Unknown message type:', data.type);
        }
      } catch (error) {
        console.error('Error parsing WebSocket message:', error);
      }
    });

    // Handle client disconnection
    ws.on('close', () => {
      console.log('WebSocket client disconnected');
      
      // Remove this client from all game subscriptions
      clientSubscriptions.forEach(gameId => {
        const subscribers = gameSubscriptions.get(gameId);
        if (subscribers) {
          subscribers.delete(ws);
          
          // Clean up empty subscription sets
          if (subscribers.size === 0) {
            gameSubscriptions.delete(gameId);
          }
        }
      });
      
      // Remove from the clients set
      clients.delete(ws);
    });

    // Handle errors
    ws.on('error', (error) => {
      console.error('WebSocket error:', error);
      recordError('websocket', error);
      clients.delete(ws);
    });

    // Send a welcome message
    ws.send(JSON.stringify({ 
      type: 'info', 
      payload: { message: 'Connected to Mobile #MACtion WebSocket server' } 
    }));
  });

  // A pinned game is polled by the live score service. Send every change to
  // the pages that subscribed to that game over the WebSocket.
  onLiveScoreUpdate((gameId, game) => {
    broadcastGameUpdate(gameId, game, game.dataSource ?? 'espn');
  });

  // A game on a watched scoreboard changed. Every open page gets it, so its
  // Scores list shows the new score without a request to a provider.
  onBoardUpdate((game) => {
    broadcast({ type: 'scoresUpdate', game, timestamp: new Date().toISOString() });
  });


  return httpServer;
}
