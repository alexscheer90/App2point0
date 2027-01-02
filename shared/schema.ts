import { pgTable, text, serial, integer, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
});

// User preferences table to store favorite school
export const userPreferences = pgTable("user_preferences", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  favoriteSchool: text("favorite_school"),
});

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
});

export const insertUserPreferencesSchema = createInsertSchema(userPreferences).pick({
  userId: true,
  favoriteSchool: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
export type UserPreferences = typeof userPreferences.$inferSelect;
export type InsertUserPreferences = z.infer<typeof insertUserPreferencesSchema>;

// Schemas for API responses
export const schoolSchema = z.object({
  id: z.string(),
  name: z.string(),
  shortName: z.string(),
  mascot: z.string(),
  primaryColor: z.string(),
  secondaryColor: z.string(),
  logoUrl: z.any(), // Changed to any to support imported images
  city: z.string().optional(),
  state: z.string().optional(),
  affiliate: z.boolean().optional(), // To mark schools that are MAC affiliates
  sidearmUrl: z.string().optional(), // URL to the school's Sidearm sports website
  sidearmScoresApi: z.string().optional(), // URL to the school's Sidearm scores API endpoint
});

export const sportSchema = z.object({
  id: z.string(),
  name: z.string(),
  gender: z.enum(["men", "women", "mixed"]),
  officialUrl: z.string().optional(),
  scheduleOnly: z.boolean().optional(), // Used to mark sports that should only appear in schedule views
  displayName: z.string().optional(), // Display name for the sport in dropdowns
  showInStandings: z.boolean().optional(), // Used to mark sports that should not appear in standings views
});

export const gameStatusSchema = z.enum([
  "scheduled",
  "live",
  "final",
  "postponed",
  "cancelled",
  "delayed",
  "suspended",
]);

export const gameSchema = z.object({
  // Additional fields for data handling
  lastUpdated: z.string().optional(),
  statusDetail: z.string().optional(),
  /** True when a live feed failed and the app is showing the last verified copy. */
  stale: z.boolean().optional(),
  id: z.string(),
  sportId: z.string(),
  sport: z.string().optional(), // Sport name (baseball, basketball, etc.)
  homeTeamId: z.string(),
  awayTeamId: z.string(),
  homeTeam: z.string().optional(), // Team name (e.g., "Miami")
  awayTeam: z.string().optional(), // Team name (e.g., "Kent State")
  homeTeamScore: z.number().optional(),
  awayTeamScore: z.number().optional(),
  startTime: z.string(),
  date: z.string().optional(), // For display formatting - can be derived from startTime
  scheduledTime: z.string(),  // Added for schedule view
  status: gameStatusSchema,
  period: z.union([z.number(), z.string()]).optional(),
  periodDetail: z.string().optional(), // Additional details about the period (top/bottom inning, etc.)
  clock: z.string().optional(),
  situation: z.string().optional(),
  possession: z.enum(["home", "away"]).nullable().optional(), // Football team with the ball, by this game's home/away side
  homeTimeouts: z.number().nullable().optional(), // Football timeouts left for the home team, from the feed
  awayTimeouts: z.number().nullable().optional(), // Football timeouts left for the away team, from the feed
  venue: z.string().optional(),
  location: z.string().optional(),  // Added for full location name
  ticketUrl: z.string().optional(), // Added for ticket purchase link
  liveStatsUrl: z.string().optional(), // Added for Sidearm live stats link
  videoUrl: z.string().optional(),    // Added for direct video broadcast link
  isRivalry: z.boolean().optional(), // Flag for rivalry games
  homeScore: z.number().optional(), // Alias for homeTeamScore for consistency
  awayScore: z.number().optional(), // Alias for awayTeamScore for consistency
  homeTeamName: z.string().optional(), // For teams not in our database
  awayTeamName: z.string().optional(), // For teams not in our database
  homeTeamSchoolName: z.string().optional(), // School name without the mascot, e.g. "Cleveland State"
  awayTeamSchoolName: z.string().optional(),
  homeTeamLogo: z.string().optional(), // Remote logo for teams not in our logo library
  awayTeamLogo: z.string().optional(),
  dataSource: z.enum(["espn", "sidearm", "mac", "ncaa"]).optional(), // Source of game data
  // Final scores from other providers that disagreed with the shown score.
  scoreConflicts: z
    .array(
      z.object({
        source: z.string().optional(),
        status: z.string().optional(),
        homeScore: z.number(),
        awayScore: z.number(),
      }),
    )
    .optional(),
  links: z.object({
    s_livestats: z.string().optional(), // Sidearm live stats URL
    s_audio: z.string().optional(), // Audio broadcast URL
    s_video: z.string().optional(), // Video broadcast URL
    s_boxscore: z.string().optional(), // Box score URL for completed games
    espn: z.string().optional(), // ESPN API endpoint URL
    ncaa: z.string().optional(), // NCAA game ID or endpoint URL
  }).optional(),
});

export const standingsEntrySchema = z.object({
  id: z.string(),
  schoolId: z.string(),
  sportId: z.string(),
  /** Official MAC season label from the source page, e.g. "2026" or "2026-27". */
  season: z.string().optional(),
  division: z.enum(["East", "West"]).optional(),
  conference: z.object({
    wins: z.number(),
    losses: z.number(),
    ties: z.number().optional(),
    winningPercentage: z.number(),
  }),
  overall: z.object({
    wins: z.number(),
    losses: z.number(),
    ties: z.number().optional(),
    winningPercentage: z.number(),
  }),
});

export const newsItemSchema = z.object({
  id: z.string(),
  schoolId: z.string(),
  title: z.string(),
  summary: z.string(),
  content: z.string().optional(),
  imageUrl: z.string().optional(),
  publishedAt: z.string(),
  url: z.string().optional(),
  /** Original author or byline, when the provider gives one. */
  author: z.string().optional(),
  /** Sport or category the school filed the article under, e.g. "Football". */
  sport: z.string().optional(),
  /** Set when a site other than a MAC school wrote the article, e.g. "By The Belt". */
  source: z.string().optional(),
  /** True when the full story must open on the outlet's own site, not in the app reader. */
  external: z.boolean().optional(),
});

export const rivalrySourceSchema = z.object({
  title: z.string(),
  url: z.string(),
  verifiedAt: z.string(),
});

export const rivalryScopeSchema = z.enum(["mac", "non-conference"]);
export const rivalryStatusSchema = z.enum(["active", "intermittent", "dormant", "historical"]);
export const rivalryCategorySchema = z.enum(["trophy", "regional", "historical", "former-conference"]);
export const rivalryRecordStatusSchema = z.enum(["complete", "partial", "conflicting", "unavailable"]);

export const rivalrySchema = z.object({
  id: z.string(),
  name: z.string(),
  team1Id: z.string(),
  team2Id: z.string(),
  team3Id: z.string().optional(),
  /**
   * All-time series wins. Omit this when no single official all-time total is
   * verified, so missing history is never displayed as 0 wins or 0 losses.
   */
  series: z.object({
    team1Wins: z.number(),
    team2Wins: z.number(),
    team3Wins: z.number().optional(),
    ties: z.number(),
  }).optional(),
  trophyName: z.string().optional(),
  firstGame: z.string().optional(),
  lastPlayed: z.string().optional(),
  description: z.string().optional(),
  lastGameId: z.string().optional(),
  /** Sport for archive matching and the sport filter. Defaults to football. */
  sportId: z.string().optional(),
  /** MAC conference rivalry or non-conference rivalry. Derived when omitted. */
  scope: rivalryScopeSchema.optional(),
  status: rivalryStatusSchema.optional(),
  category: rivalryCategorySchema.optional(),
  /**
   * complete: all-time total verified; partial: only some meetings verified;
   * conflicting: official schools disagree; unavailable: no reliable total.
   */
  recordStatus: rivalryRecordStatusSchema.optional(),
  recordNote: z.string().optional(),
  verifiedAt: z.string().optional(),
  sources: z.array(rivalrySourceSchema).optional(),
});

export const schoolSoundSchema = z.object({
  id: z.string(),
  schoolId: z.string(),
  type: z.enum(["fight_song", "alma_mater"]),
  title: z.string(),
  audioUrl: z.string().optional(),
  lyrics: z.string().optional(),
  description: z.string().optional(),
});

export const localEatsSchema = z.object({
  id: z.string(),
  schoolId: z.string(),
  name: z.string(),
  cuisine: z.string(),
  description: z.string(),
  address: z.string().optional(),
  websiteUrl: z.string().optional(),
  imageUrl: z.string().optional(),
  distanceFromCampus: z.string().optional(),
  priceRange: z.enum(["$", "$$", "$$$", "$$$$"]).optional(),
});

export type School = z.infer<typeof schoolSchema>;
export type Sport = z.infer<typeof sportSchema>;
export type Game = z.infer<typeof gameSchema>;
export type GameStatus = z.infer<typeof gameStatusSchema>;
export type StandingsEntry = z.infer<typeof standingsEntrySchema>;
export type NewsItem = z.infer<typeof newsItemSchema>;
export type Rivalry = z.infer<typeof rivalrySchema>;
export type RivalrySource = z.infer<typeof rivalrySourceSchema>;
export const playerSchema = z.object({
  id: z.string(),
  schoolId: z.string(),
  name: z.string(),
  number: z.string().optional(),
  position: z.string().optional(),
  year: z.enum(["FR", "SO", "JR", "SR", "GR"]).optional(),
  height: z.string().optional(),
  weight: z.string().optional(),
  hometown: z.string().optional(),
  previousSchool: z.string().optional(),
  bio: z.string().optional(),
  imageUrl: z.string().optional(),
  sportId: z.string(),
  // Sidearm roster bio id (the trailing number on the athlete's bio URL), used
  // to tie statistics to the right athlete across seasons.
  rosterBioId: z.string().optional(),
  // Permanent per-provider athlete identifiers (for example TFRRS athlete id
  // or SwimCloud swimmer id), stored only to cross-reference the same
  // athlete across seasons and never shown in the app.
  providerIds: z
    .object({
      tfrrs: z.string().min(1).optional(),
      swimcloud: z.string().min(1).optional(),
      flowrestling: z.string().min(1).optional(),
    })
    .optional(),
  stats: z.record(z.string(), z.number()).optional(),
  // One entry per season, newest first: the current season and earlier ones
  // from the school's own cumulative stats pages, filled by the current NCAA
  // leaderboards when a school page is not published yet.
  // updatedAt on a season line is the time that source last supplied numbers
  // for it (ISO 8601). Preserved numbers keep their original timestamp.
  seasonStats: z
    .array(
      z.object({
        season: z.string(),
        stats: z.record(z.string(), z.number()),
        updatedAt: z.string().optional(),
      })
    )
    .optional(),
});

export const teamStatSchema = z.object({
  id: z.string(),
  schoolId: z.string(),
  sportId: z.string(),
  season: z.string().optional(),
  stats: z.record(z.string(), z.number()),
  lastUpdated: z.string().optional(),
});

export type SchoolSound = z.infer<typeof schoolSoundSchema>;
export type LocalEats = z.infer<typeof localEatsSchema>;
export type Player = z.infer<typeof playerSchema>;
export type TeamStat = z.infer<typeof teamStatSchema>;
