import type { Express } from "express";
import { createServer, type Server } from "http";
import { readFileSync } from "fs";
import { storage } from "./storage";
import { z } from "zod";
import { insertUserPreferencesSchema, Game, NewsItem, Player } from "@shared/schema";
import { macPlayers } from "./data/macPlayers";
import axios from "axios";
import { WebSocketServer, WebSocket } from "ws";
import importerRoutes from "./routes/importer";
import googleSheetsRoutes, { warmStandingsCache } from "./routes/googleSheets";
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
import { fetchNcaaScores, needsNcaaFallback } from "./services/ncaaScoreboardService";
import {
  followGame,
  unfollowGame,
  onLiveScoreUpdate,
  onBoardUpdate,
  watchScoreboards,
  refreshGame,
  enrichGameFromEspn,
  findEspnTwin,
  toLockScreenScore,
} from "./services/liveScoreService";
import { fetchEspnGameStats } from "./services/espnGameStatsService";
import { dataImporter } from "./services/dataImporter";
import { fetchNews, clearNewsCache } from "./services/newsService";
import { fetchSchoolSiteSchedule } from "./services/schoolScheduleService";
import { fetchArticle } from "./services/articleService";
import { fetchHighlights } from "./services/highlightsService";

function readVersion(): string {
  try {
    const file = readFileSync(new URL("../package.json", import.meta.url), "utf8");
    return String(JSON.parse(file).version ?? "0.0.0");
  } catch {
    return process.env.npm_package_version ?? "0.0.0";
  }
}

const APP_VERSION = readVersion();

export async function registerRoutes(app: Express): Promise<Server> {
  // Public store-listing pages. They load without the app bundle and must be
  // registered before the app's catch-all route.
  registerPublicPages(app);

  // A fast answer for hosts and uptime checks. It touches no cache and no
  // outside site, so it stays up when a school site is slow.
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, uptime: Math.round(process.uptime()), version: APP_VERSION });
  });

  // Serve static files from the public directory
  app.use(express.static(path.join(process.cwd(), 'public')));
  
  // Register data importer routes
  app.use('/api/import', importerRoutes);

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
  
  // Register live stats routes
  app.use('/api/live-stats', liveStatsRoutes);

  // Relay the few audio streams the browser cannot fetch directly (HTTP streams
  // and hosts that block media requests). Only allowlisted hosts are accepted.
  app.use('/api/audio', audioProxyRoutes);

  // Game-start alert subscriptions (Web Push, FCM and APNs).
  app.use('/api/push', pushRoutes);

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
    try {
      const season = await fetchSchoolSiteSchedule(schoolId, sportId);
      res.json({
        schoolId,
        sportId,
        season: season.season,
        seasonStart: season.seasonStart,
        games: season.games,
      });
    } catch (error) {
      console.log(`Site schedule failed for ${schoolId}/${sportId}:`, error);
      res.status(502).json({ error: "Could not read the school schedule" });
    }
  });

  // The MAC's newest highlight videos, read from the conference's YouTube
  // channel feed. See highlightsService for how the feed works.
  app.get("/api/highlights", async (req, res) => {
    try {
      const videos = await fetchHighlights();
      res.json({ videos });
    } catch (error) {
      console.log("Highlights feed failed:", error);
      res.status(502).json({ error: "Could not read the MAC highlights feed" });
    }
  });

  app.get("/api/espn/scores", async (req, res) => {
    try {
      const sportId = String(req.query.sportId || "all");
      const date = typeof req.query.date === "string" ? req.query.date : undefined;

      // For "all", only ask about sports that have a game near this date. This
      // keeps a normal page load to a couple of calls, not every sport.
      let sports: string[];
      if (sportId === "all") {
        const active = date ? gameScheduleService.getSportsNearDate(date) : [];
        sports = (active.length > 0 ? active : ["football", "mbball", "wbball"]).slice(0, 6);
      } else {
        sports = [sportId];
      }

      const espnSports = sports.filter((sport) => espnSportPath(sport));
      const ncaaSports = sports.filter((sport) => needsNcaaFallback(sport));

      const [espnGames, ncaaGames] = await Promise.all([
        espnSports.length ? fetchEspnScores(espnSports, date) : Promise.resolve([]),
        ncaaSports.length ? fetchNcaaScores(ncaaSports, date) : Promise.resolve([]),
      ]);

      const games = [...espnGames, ...ncaaGames];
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
      return res.json({ games });
    } catch (error) {
      console.error("Error fetching daily scores:", error);
      return res.status(500).json({ error: "Failed to fetch scores" });
    }
  });

  // Follow one game so the live poller watches it and pushes changes over the
  // WebSocket. The reply is the small payload a phone lock screen needs.
  app.post("/api/live/follow", async (req, res) => {
    try {
      const gameId = typeof req.body?.gameId === "string" ? req.body.gameId : "";
      if (!gameId) {
        return res.status(400).json({ error: "gameId is required" });
      }

      const game = gameScheduleService.getGameById(gameId);
      if (!game) {
        return res.status(404).json({ error: "Game not found" });
      }

      if (!followGame(gameId)) {
        return res.status(429).json({ error: "Too many games followed" });
      }

      return res.json({ score: toLockScreenScore(game) });
    } catch (error) {
      console.error("Error following game:", error);
      return res.status(500).json({ error: "Failed to follow game" });
    }
  });

  app.post("/api/live/unfollow", (req, res) => {
    const gameId = typeof req.body?.gameId === "string" ? req.body.gameId : "";
    if (gameId) unfollowGame(gameId);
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
  app.get("/api/espn/game-stats", async (req, res) => {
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
        const twin = findEspnTwin({ homeTeamName, awayTeamName }, games);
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

  app.get("/api/ncaa/game/:gameId/boxscore", async (req, res) => {
    try {
      const { gameId } = req.params;
      const data = await fetchNcaaBoxscore(gameId);
      return res.json(data);
    } catch (error) {
      console.error("Error fetching NCAA boxscore:", error);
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
  app.get('/api/games/:gameId', async (req, res) => {
    try {
      const { gameId } = req.params;
      
      // For other games, check if we have it in the game schedule service
      let game = await gameScheduleService.getGameById(gameId);

      if (game) {
        // The cached copy is from the moment the list loaded. A game near this
        // time can start, change score or finish since then, so ask the provider
        // again before the details page shows a status.
        const start = new Date(game.startTime || game.scheduledTime || "").getTime();
        const nearNow = Number.isFinite(start) && Math.abs(Date.now() - start) < 12 * 60 * 60 * 1000;
        if (game.status === "live" || nearNow) {
          game = (await refreshGame(gameId)) ?? game;
        }
        // The calendar feed has no team logos and no watch link, so take them
        // from the ESPN copy of the game.
        game = (await enrichGameFromEspn(gameId)) ?? game;
        return res.json(game);
      }
      
      // If we don't have the game, return a 404
      return res.status(404).json({ error: 'Game not found' });
    } catch (error) {
      console.error(`Error getting game ${req.params.gameId}:`, error);
      res.status(500).json({ error: 'Failed to get game' });
    }
  });
  
  // API endpoints for user preferences
  app.get("/api/preferences", async (req, res) => {
    try {
      // For simplicity, we're using a fixed userId for the demo
      // In a real app, this would come from authenticated user session
      const userId = 1;
      
      let preferences = await storage.getUserPreferences(userId);
      
      // If no preferences exist, create a default one
      if (!preferences) {
        preferences = await storage.updateUserPreferences({
          userId,
          favoriteSchool: null,
        });
      }
      
      res.json(preferences);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch user preferences" });
    }
  });

  app.post("/api/preferences", async (req, res) => {
    try {
      // Validate the incoming data
      const prefsData = insertUserPreferencesSchema.parse(req.body);
      
      // Update preferences in storage
      const updatedPrefs = await storage.updateUserPreferences(prefsData);
      
      res.json(updatedPrefs);
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ message: "Invalid data format", errors: error.errors });
      } else {
        res.status(500).json({ message: "Failed to update user preferences" });
      }
    }
  });

  // API endpoint for getting favorite school
  app.get("/api/preferences/favorite-school", async (req, res) => {
    try {
      // For simplicity, we're using a fixed userId for the demo
      const userId = 1;
      
      const preferences = await storage.getUserPreferences(userId);
      
      res.json({ favoriteSchool: preferences?.favoriteSchool || null });
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch favorite school" });
    }
  });

  // API endpoint for updating favorite school
  app.post("/api/preferences/favorite-school", async (req, res) => {
    try {
      // Validate the incoming data
      const favoriteSchoolSchema = z.object({
        favoriteSchool: z.string().nullable(),
      });
      
      const { favoriteSchool } = favoriteSchoolSchema.parse(req.body);
      
      // For simplicity, we're using a fixed userId for the demo
      const userId = 1;
      
      // Update preferences in storage
      const updatedPrefs = await storage.updateUserPreferences({
        userId,
        favoriteSchool,
      });
      
      res.json({ favoriteSchool: updatedPrefs.favoriteSchool });
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ message: "Invalid data format", errors: error.errors });
      } else {
        res.status(500).json({ message: "Failed to update favorite school" });
      }
    }
  });

  // API endpoint for scraping standings data
  // This endpoint acts as a proxy to avoid CORS issues when fetching from the MAC website
  app.get("/api/scrape-standings", async (req, res) => {
    try {
      const url = req.query.url as string;
      
      if (!url) {
        return res.status(400).json({ message: "URL parameter is required" });
      }
      
      // Validate that the URL is from a trusted domain (MAC website)
      const validDomains = ['getsomemaction.com', 'mac-sports.com'];
      const urlObj = new URL(url);
      const isDomainValid = validDomains.some(domain => urlObj.hostname.includes(domain));
      
      if (!isDomainValid) {
        return res.status(403).json({ message: "URL domain not allowed" });
      }
      
      console.log(`Server scraping data from: ${url}`);
      
      // Make the request to the MAC website
      const response = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        }
      });
      
      // Return the HTML content to the client
      res.send(response.data);
    } catch (error) {
      console.error("Error scraping standings:", error);
      res.status(500).json({ message: "Failed to scrape standings data" });
    }
  });

  // API endpoint for fetching RSS feeds
  // This endpoint acts as a proxy to avoid CORS issues when fetching from school websites
  app.get("/api/fetch-rss", async (req, res) => {
    try {
      const url = req.query.url as string;
      
      if (!url) {
        return res.status(400).json({ message: "URL parameter is required" });
      }
      
      // Validate that the URL is from a trusted domain (MAC school websites)
      const validDomains = [
        'utrockets.com', // Toledo
        'bgsufalcons.com', // Bowling Green
        'emueagles.com', // Eastern Michigan
        'gozips.com', // Akron
        'cmuchippewas.com', // Central Michigan
        'bsubsports.com', // Ball State
        'ballstatesports.com', // Ball State (new URL)
        'ohiobobcats.com', // Ohio
        'kentstatesports.com', // Kent State
        'miamiredhawks.com', // Miami
        'wmubroncos.com', // Western Michigan
        'ubbulls.com', // Buffalo
        'umassathletics.com', // Massachusetts
      ];
      
      const urlObj = new URL(url);
      const isDomainValid = validDomains.some(domain => urlObj.hostname.includes(domain));
      
      if (!isDomainValid) {
        return res.status(403).json({ message: "URL domain not allowed" });
      }
      
      console.log(`Server fetching RSS from: ${url}`);
      
      // Make the request to the school website with automatic redirect following
      const response = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
          'Accept': 'application/rss+xml, application/xml, text/xml, */*'
        },
        maxRedirects: 5, // Allow up to 5 redirects
        validateStatus: function (status) {
          return status >= 200 && status < 400; // Accept 2xx and 3xx status codes
        },
        // Don't transform the response to avoid XML parsing issues
        transformResponse: [(data) => data],
        // Handle XML response with no content type
        responseType: 'text'
      });
      
      // Log response info for debugging
      const schoolName = url.includes('ballstatesports.com') ? 'Ball State' : 
                         url.includes('utrockets.com') ? 'Toledo' : 
                         url.includes('bgsufalcons.com') ? 'BGSU' : 
                         url.includes('ubbulls.com') ? 'Buffalo' : 'Other School';
                         
      console.log(`${schoolName} RSS response type: ${typeof response.data}`);
      console.log(`${schoolName} RSS starts with: ${response.data.substring(0, 100)}`);
      
      // Set the appropriate content type for XML
      res.set('Content-Type', 'application/xml');
      
      // Return the XML content to the client
      res.send(response.data);
    } catch (error) {
      console.error("Error fetching RSS feed:", error);
      const errorMessage = error instanceof Error ? error.message : String(error);
      res.status(500).json({ message: "Failed to fetch RSS feed", error: errorMessage });
    }
  });

  // Every article from every MAC athletics site, newest first.
  // The client asks for this once per school filter instead of parsing 12 feeds.
  app.get("/api/news", async (req, res) => {
    try {
      const schoolId = typeof req.query.schoolId === "string" ? req.query.schoolId : undefined;
      if (req.query.refresh === "1") clearNewsCache();

      const items = await fetchNews(schoolId);
      res.json(items);
    } catch (error) {
      console.error("Error fetching news:", error);
      res.status(500).json({ message: "Failed to fetch news" });
    }
  });

  // The full text of one story, read from the site that published it. A null
  // answer means the real text was not on the page, so the app says so.
  app.get("/api/news/article", async (req, res) => {
    try {
      const url = typeof req.query.url === "string" ? req.query.url : "";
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
  app.get("/api/fetch-podcast-rss", async (req, res) => {
    try {
      const url = "https://rss.art19.com/mac-sports-connection-podcast";
      
      console.log(`Server fetching podcast RSS from: ${url}`);
      
      // Make the request to the podcast host
      const response = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        },
        maxRedirects: 5, // Allow up to 5 redirects
        validateStatus: function (status) {
          return status >= 200 && status < 400; // Accept 2xx and 3xx status codes
        }
      });
      
      // Set the appropriate content type for XML
      res.set('Content-Type', 'application/xml');
      
      // Return the XML content to the client
      res.send(response.data);
    } catch (error) {
      console.error("Error fetching podcast RSS feed:", error);
      const errorMessage = error instanceof Error ? error.message : String(error);
      res.status(500).json({ message: "Failed to fetch podcast RSS feed", error: errorMessage });
    }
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
            if (data.gameId) {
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
            ws.send(JSON.stringify({ type: 'PING' }));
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
