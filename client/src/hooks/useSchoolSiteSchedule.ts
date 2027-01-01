import { apiUrl } from "../lib/apiBase";
import { fetchWithRetry } from "../lib/http";
import { useCachedQuery } from "./useCachedQuery";

/** One game from a school's own athletics site. */
export interface SchoolSiteGame {
  date: string;
  sportId: string;
  opponent: string;
  home: boolean;
  venue: string | null;
  result: string | null;
  /** ESPN game id when the school page links to the event; not always present. */
  eventId?: string | null;
}

/** A whole season for one sport, with the name the school gives it. */
export interface SchoolSiteSeason {
  games: SchoolSiteGame[];
  /** "2026" or "2026-27" */
  season: string;
  stale: boolean;
  unavailable: boolean;
  refreshing?: boolean;
  lastSuccessAt: string | null;
}

/**
 * Season schedule for one sport, read from the school's athletics site. Used
 * when the MAC calendar no longer lists the games. No placeholder data, so a
 * slow lookup shows a loading skeleton instead of a false "no games" message.
 */
export const useSchoolSiteSchedule = (
  schoolId?: string,
  sportId?: string,
  options: { enabled?: boolean } = {},
) => {
  return useCachedQuery<SchoolSiteSeason>({
    queryKey: [`/api/schools/${schoolId}/site-schedule`, sportId],
    cacheKey: `school-site:${schoolId ?? ""}:${sportId ?? ""}`,
    enabled: Boolean(schoolId && sportId && sportId !== "all") && (options.enabled ?? true),
    staleTime: 1000 * 60 * 30,
    refetchInterval: (query) => (query.state.data?.refreshing ? 4000 : false),
    queryFn: async ({ signal }) => {
      const response = await fetchWithRetry(
        apiUrl(`/api/schools/${schoolId}/site-schedule?sportId=${encodeURIComponent(sportId ?? "")}`),
        { credentials: "include", signal },
      );
      if (!response.ok) {
        let detail = "";
        try {
          const errorBody = await response.json();
          detail = typeof errorBody?.message === "string" ? errorBody.message : "";
        } catch {
          // Keep the status code message.
        }
        throw new Error(detail || `School schedule request failed (${response.status}).`);
      }
      const payload = await response.json();
      return {
        games: Array.isArray(payload?.games) ? payload.games : [],
        season: typeof payload?.season === "string" ? payload.season : "",
        stale: Boolean(payload?.stale),
        unavailable: Boolean(payload?.unavailable),
        refreshing: Boolean(payload?.refreshing),
        lastSuccessAt:
          typeof payload?.lastSuccessAt === "string" ? payload.lastSuccessAt : null,
      };
    },
  });
};
