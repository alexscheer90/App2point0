import { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Game } from "@shared/schema";
import { apiUrl } from "../lib/apiBase";

async function fetchEspnScores(
  sportId: string,
  date: string,
  signal?: AbortSignal,
): Promise<Game[]> {
  const params = new URLSearchParams({ sportId, date });
  const response = await fetch(apiUrl(`/api/espn/scores?${params.toString()}`), { signal });
  if (!response.ok) {
    throw new Error(`ESPN scores request failed: ${response.status}`);
  }
  const payload = await response.json();
  return Array.isArray(payload?.games) ? payload.games : [];
}

/**
 * Scores for the user's own calendar day, not the server's.
 *
 * The MAC calendar feed only lists games from its own "today" forward, so a
 * device that is still on yesterday's date would otherwise see no games. The
 * server turns our local date into an ESPN scoreboard lookup, which does not
 * depend on the feed's moving window.
 */
export function useEspnDailyScores(sportId: string, date: string) {
  return useQuery<Game[]>({
    queryKey: ["espn-daily-scores", sportId, date],
    queryFn: ({ signal }) => fetchEspnScores(sportId, date, signal),
    refetchInterval: 60 * 1000,
    staleTime: 30 * 1000,
  });
}

/** The device's own calendar day as YYYYMMDD. */
export function localDateKey(date = new Date()): string {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

/** The last `days` local calendar days, newest first. */
export function recentLocalDateKeys(days: number, end = new Date()): string[] {
  return Array.from({ length: days }, (_, offset) => {
    const day = new Date(end);
    day.setDate(end.getDate() - offset);
    return localDateKey(day);
  });
}

/**
 * Scores and results from the last few local days.
 *
 * These queries use the same keys as useEspnDailyScores, so a live score pushed
 * by the server's scoreboard watch updates the list with no extra request.
 */
export function useEspnRecentScores(sportId: string, days = 8, extraDates: string[] = []) {
  const todayKey = localDateKey();
  const recentDates = useMemo(() => recentLocalDateKeys(days), [days, todayKey]);
  // Dates after today (for example, the visible upcoming games) bring in the
  // provider copy of those games, which has team logos the calendar feed lacks.
  const extraKey = extraDates.join(",");
  const dates = useMemo(
    () => Array.from(new Set([...recentDates, ...extraKey.split(",").filter(Boolean)])),
    [recentDates, extraKey],
  );

  const queries = useQueries({
    queries: dates.map((date) => ({
      queryKey: ["espn-daily-scores", sportId, date],
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchEspnScores(sportId, date, signal),
      staleTime: date === todayKey ? 30 * 1000 : 5 * 60 * 1000,
      refetchInterval: date === todayKey ? 60 * 1000 : (false as const),
    })),
  });

  const seen = new Map<string, Game>();
  for (const query of queries) {
    for (const game of (query.data ?? []) as Game[]) {
      if (!seen.has(game.id)) seen.set(game.id, game);
    }
  }

  const games = Array.from(seen.values());
  const updatedAt = queries.reduce(
    (latest, query) => Math.max(latest, query.dataUpdatedAt ?? 0),
    0,
  );

  return {
    games,
    updatedAt: updatedAt > 0 ? new Date(updatedAt).toISOString() : null,
    // More dates load when the list grows. Keep the rows on screen while those
    // dates load, so the page does not collapse and jump to the top.
    isLoading: games.length === 0 && queries.some((query) => query.isLoading),
  };
}

export default useEspnDailyScores;
