import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Game } from "@shared/schema";
import { useMacCalendar } from "./useMacCalendar";
import { useEspnRecentScores } from "./useEspnDailyScores";
import { useLiveBoardScores } from "./useLiveBoardScores";
import { mergeProviderData } from "../lib/providerScores";

// Helper to check if a date is today
function isGameToday(gameDate: string): boolean {
  const today = new Date();
  const gameDateTime = new Date(gameDate);
  
  return (
    today.getFullYear() === gameDateTime.getFullYear() &&
    today.getMonth() === gameDateTime.getMonth() &&
    today.getDate() === gameDateTime.getDate()
  );
}

// The calendar feed mixes id styles ("tennis" and "mtennis", "swimming" and "mswim"),
// so match on a shared base word rather than comparing ids exactly.
const SPORT_MATCH_BASES: Record<string, string[]> = {
  tennis: ["tennis"],
  golf: ["golf"],
  swimming: ["swim"],
  soccer: ["soccer"],
  basketball: ["bball"],
  "cross-country": ["cross", "country"],
  track: ["track"],
};

export function matchesSport(game: Game, sportId: string): boolean {
  if (!sportId || sportId === "all") return true;
  const gameSport = (game.sportId || "").toLowerCase();
  const requested = sportId.toLowerCase();
  const bases = SPORT_MATCH_BASES[requested] ?? [requested];
  return bases.some((base) => gameSport.includes(base));
}

export function useScores(sportId: string = "all") {
  // Use our MAC calendar API for real event data
  const { 
    data: macCalendarGames, 
    isLoading: macLoading,
    refreshCalendar 
  } = useMacCalendar(
    sportId !== "all" ? sportId : undefined
  );
  
  // Filter games to only show those for today and completed games from today
  const games = macCalendarGames || [];
  
  // Get today's games for the selected sport, including completed ones
  const todaysGames = games
    .filter((game) => isGameToday(game.scheduledTime || game.startTime))
    .filter((game) => matchesSport(game, sportId));
  
  const isLoading = macLoading;
  
  // Filter games by status
  const liveGames = todaysGames.filter(game => game.status === "live") || [];
  const upcomingGames = todaysGames.filter(game => game.status === "scheduled") || [];
  let recentGames = todaysGames.filter(game => game.status === "final") || [];

  // If nothing finished today, fall back to the most recent finals on the calendar
  // so the page still shows the latest score for each sport instead of an empty state.
  if (recentGames.length === 0) {
    const finals = games
      .filter((game) => matchesSport(game, sportId))
      .filter((game) => game.status === "final")
      .sort((a, b) => new Date(b.scheduledTime || b.startTime).getTime() - new Date(a.scheduledTime || a.startTime).getTime());
    recentGames = finals.slice(0, 6);
  }
  
  return {
    liveGames,
    upcomingGames,
    recentGames,
    isLoading,
    refreshScores: refreshCalendar
  };
}

// Helper function to merge game data from different sources,
// prioritizing ESPN data for live games
function mergeGameData(apiGames: Game[], espnGames: Game[]): Game[] {
  // Create a copy of API games to work with
  const result = [...apiGames];
  
  // Create a map of existing games by ID to make lookups faster
  const gameMap = new Map<string, number>();
  apiGames.forEach((game, index) => {
    gameMap.set(game.id, index);
  });
  
  // Process each ESPN game
  espnGames.forEach(espnGame => {
    // For games with ESPN IDs, update matching games
    if (espnGame.id.startsWith('espn-')) {
      // Try to find a matching game from our API
      const matchingGameIndex = apiGames.findIndex(
        apiGame => 
          // Match by teams and approximate time
          (apiGame.homeTeamId === espnGame.homeTeamId && 
           apiGame.awayTeamId === espnGame.awayTeamId) ||
          // Or by links if we have an ESPN link
          (apiGame.links?.s_video && 
           apiGame.links.s_video.includes(espnGame.id.replace('espn-', '')))
      );
      
      if (matchingGameIndex !== -1) {
        // Update existing game with ESPN data
        result[matchingGameIndex] = {
          ...result[matchingGameIndex],
          // Keep original ID and links
          id: result[matchingGameIndex].id,
          links: {
            ...result[matchingGameIndex].links,
            s_video: espnGame.links?.s_video || result[matchingGameIndex].links?.s_video
          },
          // Update live data
          status: espnGame.status,
          homeTeamScore: espnGame.homeTeamScore,
          awayTeamScore: espnGame.awayTeamScore,
          // Update metadata
          period: espnGame.period,
          clock: espnGame.clock,
          situation: espnGame.situation,
        };
      } else {
        // Add new game from ESPN
        result.push(espnGame);
      }
    }
  });
  
  return result;
}

export function useGames(sportId: string = "all") {
  // Use our MAC calendar API for real event data
  const { data: macCalendarGames, isLoading } = useMacCalendar(
    sportId !== "all" ? sportId : undefined
  );
  
  // Map data to include required fields for schedule
  const games = macCalendarGames?.map((game: Game) => {
    return {
      ...game,
      scheduledTime: game.startTime, // Use startTime as scheduledTime
      location: game.venue || "TBD", // Use venue as location
      homeScore: game.homeTeamScore, // Alias for homeTeamScore
      awayScore: game.awayTeamScore, // Alias for awayTeamScore
    };
  });
  
  return {
    data: games,
    isLoading,
  };
}

export function useSchoolGames(schoolId: string, options: { enabled?: boolean } = {}) {
  const enabled = options.enabled ?? true;
  // Use our MAC calendar API for real event data
  const { data: macCalendarGames, isLoading } = useMacCalendar(
    undefined, // all sports
    schoolId,  // for specific school
    { enabled },
  );
  // The score feeds carry verified live and final status; the calendar only
  // lists the schedule. Merge them so a school page matches Today, Scores and
  // MACtion Live. Live board updates flow into the same score cache.
  useLiveBoardScores();
  const { games: providerGames } = useEspnRecentScores("all", 8, [], { enabled });
  const schoolProviders = (providerGames || []).filter(
    (game) => game.homeTeamId === schoolId || game.awayTeamId === schoolId,
  );

  // Full season, oldest first, so a school page can show every game on the calendar
  // rather than only what happens to be today.
  const allGames = [...mergeProviderData(macCalendarGames || [], schoolProviders)].sort(
    (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
  );
  
  const liveGames = allGames.filter((game: Game) => game.status === "live");
  const upcomingGames = allGames.filter((game: Game) => game.status === "scheduled");
  const recentGames = allGames.filter((game: Game) => game.status === "final");
  
  return {
    allGames,
    liveGames,
    upcomingGames,
    recentGames,
    isLoading,
  };
}
