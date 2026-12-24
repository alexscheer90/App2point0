import { useQuery } from "@tanstack/react-query";
import { Player } from "@shared/schema";
import { apiUrl } from "../lib/apiBase";

export interface SchoolPlayersResult {
  players: Player[];
  /** Time of the last successful roster/statistics data generation, when sent. */
  updatedAt: string | null;
}

/**
 * Players for one school, from the server.
 *
 * The full roster file is about 2.6 MB, so it is not part of the app bundle.
 * The server holds it and answers one school at a time. The response header
 * `X-Players-Updated-At` carries the last successful data update time.
 */
export function usePlayers(schoolId: string, sportId: string = "all") {
  return useQuery<SchoolPlayersResult>({
    queryKey: ["/api/schools", schoolId, "players", sportId],
    queryFn: async () => {
      const res = await fetch(
        apiUrl(`/api/schools/${encodeURIComponent(schoolId)}/players?sportId=${encodeURIComponent(sportId)}`),
      );
      if (!res.ok) throw new Error(`${res.status}: ${res.statusText}`);
      const players = (await res.json()) as Player[];
      return { players, updatedAt: res.headers.get("X-Players-Updated-At") || null };
    },
    staleTime: 1000 * 60 * 30,
    enabled: !!schoolId,
  });
}
