import { Player } from "@shared/schema";
import { apiUrl } from "../lib/apiBase";
import { fetchWithRetry } from "../lib/http";
import { useCachedQuery } from "./useCachedQuery";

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
 * The server holds it and answers one school at a time. The last verified
 * roster is kept on the device, so it shows at once while a new request runs.
 */
export function usePlayers(
  schoolId: string,
  sportId: string = "all",
  options: { enabled?: boolean } = {},
) {
  const url = `/api/schools/${encodeURIComponent(schoolId)}/players?sportId=${encodeURIComponent(sportId)}`;
  return useCachedQuery<SchoolPlayersResult>({
    queryKey: ["/api/schools", schoolId, "players", sportId],
    cacheKey: url,
    enabled: Boolean(schoolId) && (options.enabled ?? true),
    queryFn: async () => {
      const res = await fetchWithRetry(apiUrl(url), { timeoutMs: 20_000 });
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
