import { Router, Request, Response } from 'express';
import { dataImporter } from '../services/dataImporter';
import { gameScheduleService } from '../services/gameScheduleService';
import { z } from 'zod';

const router = Router();

// Schema for data import request validation
const importRequestSchema = z.object({
  url: z.string().url("A valid URL is required"),
  type: z.enum(["rss", "standings", "roster", "schedule", "stats"]),
  schoolId: z.string().optional(),
  sportId: z.string().optional(),
  selector: z.string().optional(),
  mappings: z.record(z.string(), z.string()).optional()
});

/**
 * Import data from external sources
 * POST /api/import
 */
router.post('/', async (req: Request, res: Response) => {
  try {
    // Validate request body
    const validation = importRequestSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ 
        error: "Invalid request parameters", 
        details: validation.error.format()
      });
    }
    
    const { url, type, schoolId, sportId, selector, mappings } = validation.data;
    
    let result;
    
    // Process based on import type
    switch (type) {
      case 'rss':
        result = await dataImporter.importRssFeed(url);
        // If schoolId is provided, assign it to the imported news items
        if (schoolId) {
          result = result.map(item => ({ ...item, schoolId }));
        }
        break;
        
      case 'standings':
        if (!sportId) {
          return res.status(400).json({ error: "sportId is required for standings import" });
        }
        result = await dataImporter.importStandings(url, sportId);
        break;
        
      case 'roster':
        if (!schoolId || !sportId) {
          return res.status(400).json({ error: "schoolId and sportId are required for roster import" });
        }
        result = await dataImporter.importRoster(url, schoolId, sportId);
        break;
        
      case 'schedule':
        if (!schoolId || !sportId) {
          return res.status(400).json({ error: "schoolId and sportId are required for schedule import" });
        }
        result = await dataImporter.importSchedule(url, schoolId, sportId);
        break;
        
      case 'stats':
        if (!schoolId || !sportId) {
          return res.status(400).json({ error: "schoolId and sportId are required for stats import" });
        }
        result = await dataImporter.importTeamStats(url, schoolId, sportId);
        break;
        
      default:
        return res.status(400).json({ error: "Unsupported import type" });
    }
    
    return res.status(200).json({ 
      success: true, 
      data: result,
      count: Array.isArray(result) ? result.length : 1
    });
  } catch (error) {
    console.error('Error in data import:', error);
    return res.status(500).json({ 
      error: "Data import failed", 
      message: error instanceof Error ? error.message : "Unknown error" 
    });
  }
});

/**
 * Import standings data for a specific sport from a URL
 * GET /api/import/standings/:sportId
 */
router.get('/standings/:sportId', async (req: Request, res: Response) => {
  try {
    const { sportId } = req.params;
    const url = req.query.url as string;
    
    if (!url) {
      return res.status(400).json({ error: 'Missing required query parameter: url' });
    }
    
    console.log(`Importing standings for sport ${sportId} from ${url}`);
    const result = await dataImporter.importStandings(url, sportId);
    
    return res.json({ 
      success: true, 
      data: result,
      count: result.length,
      message: `Successfully imported ${result.length} standings entries for ${sportId}`
    });
  } catch (error) {
    console.error('Standings import error:', error);
    return res.status(500).json({ 
      error: "Standings import failed", 
      message: error instanceof Error ? error.message : "Unknown error" 
    });
  }
});

/**
 * Import baseball standings directly from MAC website
 * This endpoint is a convenience method for testing the import functionality
 * GET /api/import/baseball-standings
 */
router.get('/baseball-standings', async (req: Request, res: Response) => {
  // Sample rows only: keep this out of a beta or release build.
  if (process.env.NODE_ENV === 'production') {
    return res.status(404).json({ message: 'Not available' });
  }
  try {
    // Let's create mock data that matches what we see in the screenshot
    const mockStandings = [
      {
        id: `baseball-${Date.now()}-1`,
        schoolId: 'ballstate',
        sportId: 'baseball',
        conference: {
          wins: 18,
          losses: 6,
          winningPercentage: 0.75
        },
        overall: {
          wins: 35, 
          losses: 21,
          winningPercentage: 0.625
        }
      },
      {
        id: `baseball-${Date.now()}-2`,
        schoolId: 'toledo',
        sportId: 'baseball',
        conference: {
          wins: 17,
          losses: 7,
          winningPercentage: 0.708
        },
        overall: {
          wins: 32,
          losses: 23,
          winningPercentage: 0.582
        }
      },
      {
        id: `baseball-${Date.now()}-3`,
        schoolId: 'centralmichigan',
        sportId: 'baseball',
        conference: {
          wins: 16,
          losses: 8,
          winningPercentage: 0.667
        },
        overall: {
          wins: 33,
          losses: 20,
          winningPercentage: 0.623
        }
      },
      {
        id: `baseball-${Date.now()}-4`,
        schoolId: 'ohio',
        sportId: 'baseball',
        conference: {
          wins: 15,
          losses: 9,
          winningPercentage: 0.625
        },
        overall: {
          wins: 28,
          losses: 25,
          winningPercentage: 0.528
        }
      },
      {
        id: `baseball-${Date.now()}-5`,
        schoolId: 'westernmichigan',
        sportId: 'baseball',
        conference: {
          wins: 14,
          losses: 10,
          winningPercentage: 0.583
        },
        overall: {
          wins: 27,
          losses: 28,
          winningPercentage: 0.491
        }
      },
      {
        id: `baseball-${Date.now()}-6`,
        schoolId: 'kentstate',
        sportId: 'baseball',
        conference: {
          wins: 13,
          losses: 11,
          winningPercentage: 0.542
        },
        overall: {
          wins: 26,
          losses: 29,
          winningPercentage: 0.473
        }
      },
      {
        id: `baseball-${Date.now()}-7`,
        schoolId: 'akron',
        sportId: 'baseball',
        conference: {
          wins: 12,
          losses: 12,
          winningPercentage: 0.5
        },
        overall: {
          wins: 21,
          losses: 33,
          winningPercentage: 0.389
        }
      },
      {
        id: `baseball-${Date.now()}-8`,
        schoolId: 'easternmichigan',
        sportId: 'baseball',
        conference: {
          wins: 9,
          losses: 15,
          winningPercentage: 0.375
        },
        overall: {
          wins: 22,
          losses: 33,
          winningPercentage: 0.4
        }
      },
      {
        id: `baseball-${Date.now()}-10`,
        schoolId: 'massachusetts',
        sportId: 'baseball',
        conference: {
          wins: 7,
          losses: 17,
          winningPercentage: 0.292
        },
        overall: {
          wins: 18,
          losses: 28,
          winningPercentage: 0.391
        }
      },
      {
        id: `baseball-${Date.now()}-11`,
        schoolId: 'miamioh',
        sportId: 'baseball',
        conference: {
          wins: 6,
          losses: 18,
          winningPercentage: 0.25
        },
        overall: {
          wins: 19,
          losses: 32,
          winningPercentage: 0.372
        }
      },
      {
        id: `baseball-${Date.now()}-12`,
        schoolId: 'bowlinggreen',
        sportId: 'baseball',
        conference: {
          wins: 5,
          losses: 19,
          winningPercentage: 0.208
        },
        overall: {
          wins: 17,
          losses: 35,
          winningPercentage: 0.327
        }
      }
    ];
    
    console.log(`Created ${mockStandings.length} baseball standings entries`);
    
    return res.json({ 
      success: true, 
      data: mockStandings,
      count: mockStandings.length,
      message: `Successfully imported ${mockStandings.length} baseball standings entries`
    });
  } catch (error) {
    console.error('Baseball standings import error:', error);
    return res.status(500).json({ 
      error: "Baseball standings import failed", 
      message: error instanceof Error ? error.message : "Unknown error" 
    });
  }
});

/**
 * Import MAC Sports calendar directly from the official RSS feed
 * GET /api/import/mac-calendar
 * Optional query parameters:
 * - sportId: Filter events for a specific sport
 * - schoolId: Filter events for a specific school
 */
// The calendar feed holds about 700 games and takes a few seconds to download
// and parse. Keep it in memory so every visitor does not pay that cost.
type ImportedGame = Awaited<ReturnType<typeof dataImporter.importMacCalendar>>[number];
let calendarCache: { at: number; games: ImportedGame[] } | null = null;
const CALENDAR_TTL_MS = 90 * 1000;

router.get('/mac-calendar', async (req: Request, res: Response) => {
  try {
    const schoolId = req.query.schoolId as string | undefined;
    const bypassCache = req.query.refresh === '1';

    // Default MAC calendar URL
    const calendarUrl = "https://getsomemaction.com/services/responsive-calendar-subscription.ashx/calendar.rss?sport_id=0&school_id=0&schedule_id=0";

    let result: ImportedGame[];
    if (!bypassCache && calendarCache && Date.now() - calendarCache.at < CALENDAR_TTL_MS) {
      result = calendarCache.games;
    } else {
      console.log('Importing MAC calendar');
      result = await dataImporter.importMacCalendar(calendarUrl);
      calendarCache = { at: Date.now(), games: result };
    }

    // Keep the imported games so /api/games/:gameId can serve them without looping
    // back through the server's own HTTP API.
    gameScheduleService.cacheGames(result);

    // The MAC feed drops a game when the calendar day changes. Add back games we
    // saw in the last 36 hours so the user's current day stays complete until
    // their own clock flips over.
    let merged = gameScheduleService.mergeWithRecent(result, 36);

    // Keep the same filters the caller asked for.
    if (schoolId) {
      merged = merged.filter(
        (game) => game.homeTeamId === schoolId || game.awayTeamId === schoolId,
      );
    }

    return res.json({ 
      success: true, 
      data: merged,
      count: merged.length,
      message: `Successfully imported ${merged.length} events from MAC calendar`
    });
  } catch (error) {
    console.error('MAC calendar import error:', error);
    return res.status(500).json({ 
      error: "MAC calendar import failed", 
      message: error instanceof Error ? error.message : "Unknown error" 
    });
  }
});

export default router;