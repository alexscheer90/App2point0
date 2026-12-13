import { useQuery } from "@tanstack/react-query";
import { Game } from "@shared/schema";
import { apiUrl } from "../lib/apiBase";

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
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ sportId, date });
      const response = await fetch(apiUrl(`/api/espn/scores?${params.toString()}`), { signal });
      if (!response.ok) {
        throw new Error(`ESPN scores request failed: ${response.status}`);
      }
      const payload = await response.json();
      return Array.isArray(payload?.games) ? payload.games : [];
    },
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

export default useEspnDailyScores;
