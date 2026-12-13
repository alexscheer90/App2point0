import { apiRequest } from "./queryClient";
import { Game, School, Sport, StandingsEntry, Rivalry, SchoolSound, LocalEats } from "@shared/schema";
import { macSchools } from "../data/macSchools";
import { macSports } from "../data/macSports";
import { macRivalries } from "../data/macRivalries";
import { macSchoolSounds } from "../data/macSchoolSounds";
import { macLocalEats } from "../data/macLocalEats";
import {
  getFavoriteSchoolId,
  setFavoriteSchool as saveFavoriteSchool,
} from "./favoriteSchool";


// User preferences. The favourite school belongs to the reader, so it is kept
// on the device instead of on the shared server.
export async function getFavoriteSchool(): Promise<{ favoriteSchool: string | null }> {
  return { favoriteSchool: getFavoriteSchoolId() };
}

export async function setFavoriteSchool(
  schoolId: string | null,
): Promise<{ favoriteSchool: string | null }> {
  saveFavoriteSchool(schoolId);
  return { favoriteSchool: schoolId };
}

// Mock API functions - In a real app, these would call real endpoints
// Schools API
export async function getSchools(): Promise<School[]> {
  // For demo, return hardcoded data
  return macSchools;
}

export async function getSchool(id: string): Promise<School | undefined> {
  return macSchools.find(school => school.id === id);
}

// Sports API
export async function getSports(): Promise<Sport[]> {
  // For demo, return hardcoded data
  return macSports;
}

// Rivalries API
export async function getRivalries(): Promise<Rivalry[]> {
  return macRivalries;
}

export async function getRivalry(id: string): Promise<Rivalry | undefined> {
  return macRivalries.find(rivalry => rivalry.id === id);
}

export async function getSchoolRivalries(schoolId: string): Promise<Rivalry[]> {
  return macRivalries.filter(rivalry => 
    rivalry.team1Id === schoolId || rivalry.team2Id === schoolId
  );
}

// School Sounds API
export async function getSchoolSounds(schoolId: string): Promise<SchoolSound[]> {
  // If no schoolId is provided, return all sounds
  if (!schoolId) {
    return macSchoolSounds;
  }
  return macSchoolSounds.filter(sound => sound.schoolId === schoolId);
}

export async function getSchoolSound(id: string): Promise<SchoolSound | undefined> {
  return macSchoolSounds.find(sound => sound.id === id);
}

export async function getSchoolSoundsByType(schoolId: string, type: "fight_song" | "alma_mater"): Promise<SchoolSound[]> {
  // If no schoolId is provided, return all sounds of the specified type
  if (!schoolId) {
    return macSchoolSounds.filter(sound => sound.type === type);
  }
  return macSchoolSounds.filter(sound => 
    sound.schoolId === schoolId && sound.type === type
  );
}

// Local Eats API
export async function getLocalEats(schoolId: string): Promise<LocalEats[]> {
  // If no schoolId is provided, return all restaurants
  if (!schoolId) {
    return macLocalEats;
  }
  return macLocalEats.filter(restaurant => restaurant.schoolId === schoolId);
}

export async function getLocalEat(id: string): Promise<LocalEats | undefined> {
  return macLocalEats.find(restaurant => restaurant.id === id);
}

// Games API - Uses mock data for demonstration
export async function getGames(sportId?: string): Promise<Game[]> {
  // Generate some mock games for demonstration
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  
  // We need to cast our mock games to Game type to ensure they match the schema
  const mockGames = [
    // Live games happening NOW
    {
      id: "game1",
      sportId: "mbball",
      homeTeamId: "toledo",
      awayTeamId: "bowlinggreen",
      homeTeamScore: 64,
      awayTeamScore: 58,
      startTime: now.toISOString(),
      scheduledTime: now.toISOString(),
      status: "live" as const,
      period: 2,
      clock: "4:22",
      situation: "Toledo timeout • Under 5 TV timeout",
      location: "Savage Arena, Toledo OH",
      homeScore: 64,
      awayScore: 58,
      liveStatsUrl: "https://utrockets.com/sidearmstats/mbball/summary",
    },
    {
      id: "game2",
      sportId: "wbball",
      homeTeamId: "ohio",
      awayTeamId: "kentstate",
      homeTeamScore: 56,
      awayTeamScore: 42,
      startTime: now.toISOString(),
      scheduledTime: now.toISOString(),
      status: "live" as const,
      period: 3,
      clock: "1:56",
      situation: "3rd Quarter • Kent St. possession",
      location: "Convocation Center, Athens OH",
      homeScore: 56,
      awayScore: 42,
      liveStatsUrl: "https://ohiobobcats.com/sidearmstats/wbball/summary",
    },
    // Today's games (upcoming)
    {
      id: "game-today-1",
      sportId: "baseball",
      homeTeamId: "kentstate",
      awayTeamId: "akron",
      homeTeamScore: 0,
      awayTeamScore: 0,
      startTime: new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString(), // 3 hours from now
      scheduledTime: now.toISOString(),
      status: "scheduled" as const,
      venue: "Schoonover Stadium",
      location: "Kent, OH",
      homeScore: 0,
      awayScore: 0,
      links: {
        s_livestats: "https://kentstatesports.com/sidearmstats/baseball/summary",
        s_audio: "https://kentstatesports.com/showcase?Live=193",
        s_video: "https://espnplus.com/watch/player/_/id/xyz123"
      }
    },
    {
      id: "game-today-2",
      sportId: "softball",
      homeTeamId: "ballstate",
      awayTeamId: "westernmichigan",
      homeTeamScore: 0,
      awayTeamScore: 0,
      startTime: new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString(), // 2 hours from now
      scheduledTime: now.toISOString(),
      status: "scheduled" as const,
      venue: "Softball Field at First Merchants Ballpark Complex",
      location: "Muncie, IN",
      homeScore: 0,
      awayScore: 0,
    },
    // Today's completed games
    {
      id: "game-today-3",
      sportId: "baseball",
      homeTeamId: "miamioh",
      awayTeamId: "centralmichigan",
      homeTeamName: "Miami",
      awayTeamName: "Central Michigan",
      homeTeamScore: 7,
      awayTeamScore: 3,
      startTime: new Date(now.getTime() - 6 * 60 * 60 * 1000).toISOString(), // 6 hours ago
      scheduledTime: now.toISOString(),
      status: "final" as const,
      venue: "McKie Field at Hayden Park",
      location: "Oxford, OH",
      homeScore: 7,
      awayScore: 3,
      links: {
        s_livestats: "https://miamiredhawks.com/sidearmstats/baseball/summary",
        s_audio: "https://redhawkradio.com/listen-live/",
        s_video: "https://espn.com/watch/player/_/id/abc123"
      }
    },
    {
      id: "game-today-4",
      sportId: "mtennis",
      homeTeamId: "bowlinggreen",
      awayTeamId: "michigan",
      homeTeamName: "Bowling Green",
      awayTeamName: "Michigan",
      homeTeamScore: 1,
      awayTeamScore: 6,
      startTime: new Date(now.getTime() - 5 * 60 * 60 * 1000).toISOString(), // 5 hours ago
      scheduledTime: now.toISOString(),
      status: "final" as const,
      venue: "Keefe Courts",
      location: "Bowling Green, OH",
      homeScore: 1,
      awayScore: 6,
    },
    // Upcoming games for tomorrow
    {
      id: "game3",
      sportId: "baseball",
      homeTeamId: "miamioh",
      awayTeamId: "ballstate",
      startTime: tomorrow.toISOString(),
      scheduledTime: tomorrow.toISOString(),
      status: "scheduled" as const,
      venue: "McKie Field at Hayden Park, Oxford OH",
      location: "McKie Field at Hayden Park, Oxford OH",
      homeTeamScore: 0,
      awayTeamScore: 0,
      homeScore: 0,
      awayScore: 0,
    },
    {
      id: "game4",
      sportId: "softball",
      homeTeamId: "akron",
      awayTeamId: "massachusetts",
      startTime: tomorrow.toISOString(),
      scheduledTime: tomorrow.toISOString(),
      status: "scheduled" as const,
      venue: "Lee R. Jackson Field, Akron OH",
      location: "Lee R. Jackson Field, Akron OH",
      homeTeamScore: 0,
      awayTeamScore: 0,
      homeScore: 0,
      awayScore: 0,
    },
    // Completed games from yesterday
    {
      id: "game5",
      sportId: "baseball",
      homeTeamId: "westernmichigan",
      awayTeamId: "centralmichigan",
      homeTeamScore: 5,
      awayTeamScore: 3,
      startTime: yesterday.toISOString(),
      scheduledTime: yesterday.toISOString(),
      status: "final" as const,
      location: "Hyames Field, Kalamazoo MI",
      homeScore: 5,
      awayScore: 3,
    },
    {
      id: "game6",
      sportId: "msoc",
      homeTeamId: "easternmichigan",
      awayTeamId: "buffalo",
      homeTeamScore: 1,
      awayTeamScore: 2,
      startTime: yesterday.toISOString(),
      scheduledTime: yesterday.toISOString(),
      status: "final" as const,
      location: "Scicluna Field, Ypsilanti MI",
      homeScore: 1,
      awayScore: 2,
    },
  ];
  
  // Filter by sport if needed
  if (sportId && sportId !== "all") {
    return mockGames.filter(game => game.sportId === sportId);
  }
  
  return mockGames;
}

export async function getSchoolGames(schoolId: string): Promise<Game[]> {
  const allGames = await getGames();
  return allGames.filter(game => 
    game.homeTeamId === schoolId || game.awayTeamId === schoolId
  );
}

// Get a specific game by ID
export async function getGame(gameId: string): Promise<Game | null> {
  try {
    const allGames = await getGames();
    return allGames.find(game => game.id === gameId) || null;
  } catch (error) {
    console.error(`Error fetching game with ID ${gameId}:`, error);
    return null;
  }
}

// Standings API - one request for every sport, cached on the server
export async function getAllStandings(): Promise<Record<string, StandingsEntry[]>> {
  try {
    const response = await apiRequest("GET", "/api/sheets/standings");
    const result = await response.json();
    return result?.success && result.data ? result.data : {};
  } catch (error) {
    console.error("Error fetching standings:", error);
    return {};
  }
}

// Standings for one sport, from the same bulk response
export async function getStandings(sportId: string): Promise<StandingsEntry[]> {
  const allStandings = await getAllStandings();
  return allStandings[sportId] ?? [];
}

// Get all standings for a specific school
export async function getSchoolStandings(_schoolId: string): Promise<{ sportId: string, entries: StandingsEntry[] }[]> {
  const allStandings = await getAllStandings();
  const sports = ["football", "mbball", "baseball"];

  return sports
    .map((sport) => ({ sportId: sport, entries: allStandings[sport] ?? [] }))
    .filter((item) => item.entries.length > 0);
}
