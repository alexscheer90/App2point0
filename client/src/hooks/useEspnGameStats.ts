import { apiUrl } from "../lib/apiBase";
import { fetchWithRetry } from "../lib/http";
import { useCachedQuery } from "./useCachedQuery";

export interface TeamGameStats {
  homeAway: "home" | "away";
  name: string;
  logo?: string;
  score?: number;
  stats: Array<{ name: string; value: string }>;
}

export interface PlayerGameLine {
  name: string;
  jersey?: string;
  position?: string;
  starter?: boolean;
  values: string[];
}

/** One table of player stats, for example one team's batting or shooting line. */
export interface PlayerStatGroup {
  homeAway: "home" | "away";
  teamName: string;
  title?: string;
  labels: string[];
  players: PlayerGameLine[];
}

export interface EspnGameStats {
  teams: TeamGameStats[] | null;
  players: PlayerStatGroup[];
}

interface Params {
  sportId?: string;
  eventId?: string;
  homeTeamName?: string;
  awayTeamName?: string;
  date?: string;
  enabled?: boolean;
  /** A game in progress gets fresh numbers; a finished game does not. */
  live?: boolean;
}

/**
 * Team and player box-score stats for one game. Prefers the ESPN event id; for
 * MAC games the server finds the matching ESPN game from the teams and date.
 * The last verified box score stays on screen while a new request runs.
 */
export function useEspnGameStats({
  sportId,
  eventId,
  homeTeamName,
  awayTeamName,
  date,
  enabled = true,
  live = false,
}: Params) {
  const canFetch = Boolean(
    enabled && sportId && (eventId || (homeTeamName && awayTeamName && date)),
  );
  const queryKey = ["espn-game-stats", sportId, eventId, homeTeamName, awayTeamName, date];
  const cacheKey = `espn-game-stats:${sportId ?? ""}:${eventId ?? ""}:${homeTeamName ?? ""}:${awayTeamName ?? ""}:${date ?? ""}`;

  return useCachedQuery<EspnGameStats>({
    queryKey,
    cacheKey,
    enabled: canFetch,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams();
      if (sportId) params.set("sportId", sportId);
      if (eventId) params.set("eventId", eventId);
      if (homeTeamName) params.set("homeTeamName", homeTeamName);
      if (awayTeamName) params.set("awayTeamName", awayTeamName);
      if (date) params.set("date", date);

      const response = await fetchWithRetry(apiUrl(`/api/espn/game-stats?${params.toString()}`), { signal });
      if (!response.ok) throw new Error(`Game stats request failed: ${response.status}`);
      const payload = await response.json();
      return {
        teams: Array.isArray(payload?.teams) ? payload.teams : null,
        players: Array.isArray(payload?.players) ? payload.players : [],
      };
    },
    staleTime: 30 * 1000,
    refetchInterval: live ? 60 * 1000 : false,
  });
}

export default useEspnGameStats;
