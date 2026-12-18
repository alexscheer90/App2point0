import { useQuery } from "@tanstack/react-query";
import { apiUrl } from "../lib/apiBase";

/** One game from a school's own athletics site. */
export interface SchoolSiteGame {
  date: string;
  sportId: string;
  opponent: string;
  home: boolean;
  venue: string | null;
  result: string | null;
}

/** A whole season for one sport, with the name the school gives it. */
export interface SchoolSiteSeason {
  games: SchoolSiteGame[];
  /** "2026" or "2026-27" */
  season: string;
}

const EMPTY: SchoolSiteSeason = { games: [], season: "" };

/**
 * Season schedule for one sport, read from the school's athletics site. Used
 * when the MAC calendar no longer lists the games.
 */
export const useSchoolSiteSchedule = (schoolId?: string, sportId?: string) => {
  return useQuery<SchoolSiteSeason>({
    queryKey: [`/api/schools/${schoolId}/site-schedule`, sportId],
    enabled: Boolean(schoolId && sportId && sportId !== "all"),
    staleTime: 1000 * 60 * 30,
    queryFn: async ({ signal }) => {
      const response = await fetch(
        apiUrl(`/api/schools/${schoolId}/site-schedule?sportId=${encodeURIComponent(sportId ?? "")}`),
        { credentials: "include", signal },
      );
      if (!response.ok) {
        throw new Error(`${response.status}: ${response.statusText}`);
      }
      const payload = await response.json();
      return {
        games: Array.isArray(payload?.games) ? payload.games : [],
        season: typeof payload?.season === "string" ? payload.season : "",
      };
    },
    placeholderData: EMPTY,
  });
};
