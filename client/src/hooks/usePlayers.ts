import { useQuery } from "@tanstack/react-query";
import { Player } from "@shared/schema";

/**
 * Players for one school, from the server.
 *
 * The full roster file is about 2.6 MB, so it is not part of the app bundle.
 * The server holds it and answers one school at a time.
 */
export function usePlayers(schoolId: string, sportId: string = "all") {
  return useQuery<Player[]>({
    queryKey: ["/api/schools", schoolId, "players", sportId],
    queryFn: async () => {
      const res = await fetch(
        `/api/schools/${encodeURIComponent(schoolId)}/players?sportId=${encodeURIComponent(sportId)}`,
      );
      if (!res.ok) throw new Error(`${res.status}: ${res.statusText}`);
      return (await res.json()) as Player[];
    },
    staleTime: 1000 * 60 * 30,
    enabled: !!schoolId,
  });
}
