import { useQuery } from "@tanstack/react-query";
import { Player } from "@shared/schema";
import { apiUrl } from "../lib/apiBase";
import { fetchWithRetry } from "../lib/http";

export interface SchoolPlayersResult {
  players: Player[];
  /** Time of the last successful source statistics update, when sent. */
  updatedAt: string | null;
  /** Time of the last completed refresh attempt, when sent. */
  refreshedAt: string | null;
}

/**
 * Players for one school, from the server.
 *
 * The full roster file is about 2.6 MB, so it is not part of the app bundle.
 * The server holds it and answers one school at a time. The response header
 * `X-Players-Updated-At` carries the last successful source update time, and
 * `X-Players-Refreshed-At` carries the last completed refresh attempt.
 */
export function usePlayers(
  schoolId: string,
  sportId: string = "all",
  options: { enabled?: boolean } = {},
) {
  return useQuery<SchoolPlayersResult>({
    queryKey: ["/api/schools", schoolId, "players", sportId],
    enabled: Boolean(schoolId) && (options.enabled ?? true),
    queryFn: async () => {
      const res = await fetchWithRetry(
        apiUrl(`/api/schools/${encodeURIComponent(schoolId)}/players?sportId=${encodeURIComponent(sportId)}`),
        { timeoutMs: 20_000 },
      );
      if (!res.ok) throw new Error(`${res.status}: ${res.statusText}`);
      const players = (await res.json()) as Player[];
      return {
        players,
        updatedAt: res.headers.get("X-Players-Updated-At") || null,
        refreshedAt: res.headers.get("X-Players-Refreshed-At") || null,
      };
    },
    staleTime: 1000 * 60 * 30,
  });
}
