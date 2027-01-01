import { useQueryClient } from "@tanstack/react-query";
import { Game } from "@shared/schema";
import { apiUrl } from "../lib/apiBase";
import { fetchWithRetry } from "../lib/http";
import { writeCachedData } from "../lib/persistentCache";
import { useCachedQuery } from "./useCachedQuery";

interface CalendarResponse {
  games: Game[];
  updatedAt: string | null;
  lastSuccessAt: string | null;
  stale: boolean;
  unavailable: boolean;
  refreshing?: boolean;
}

async function fetchMacCalendar(
  schoolId: string | undefined,
  forceRefresh: boolean,
  signal?: AbortSignal,
): Promise<CalendarResponse> {
  const queryParams = new URLSearchParams();
  if (schoolId && schoolId !== "all") {
    queryParams.append("schoolId", schoolId);
  }
  // Refresh only asks the server to skip its own copy for this one request.
  // It is never part of the stable query key or the saved cache key.
  if (forceRefresh) {
    queryParams.append("refresh", "1");
  }
  const url = `/api/import/mac-calendar${
    queryParams.toString() ? `?${queryParams.toString()}` : ""
  }`;
  const response = await fetchWithRetry(apiUrl(url), { credentials: "include", signal });
  if (!response.ok) {
    throw new Error(`${response.status}: ${response.statusText}`);
  }
  const payload = await response.json();
  return {
    games: Array.isArray(payload?.data) ? payload.data : [],
    updatedAt: typeof payload?.updatedAt === "string" ? payload.updatedAt : null,
    lastSuccessAt:
      typeof payload?.lastSuccessAt === "string"
        ? payload.lastSuccessAt
        : typeof payload?.updatedAt === "string"
          ? payload.updatedAt
          : null,
    stale: Boolean(payload?.stale),
    unavailable: Boolean(payload?.unavailable),
    refreshing: Boolean(payload?.refreshing),
  };
}

/**
 * Custom hook to fetch MAC calendar data from the official MAC website.
 *
 * The response carries its own freshness data. An unavailable feed keeps the
 * last good schedule with a stale flag, while a successful empty calendar
 * means there are no events.
 *
 * The query key is stable for a school, so a manual refresh updates the same
 * cached query instead of creating new cache entries or leaving a permanent
 * force-refresh URL behind.
 *
 * @param sportId Optional sport ID (filtering is done in the components)
 * @param schoolId Optional school ID to filter events by school
 * @returns Query object with calendar data and refresh function
 */
export const useMacCalendar = (
  sportId?: string,
  schoolId?: string,
  options: { enabled?: boolean } = {},
) => {
  const queryClient = useQueryClient();
  const schoolKey = schoolId ?? "all";
  const queryKey = ["/api/import/mac-calendar", schoolKey];
  const cacheKey = `calendar:${schoolKey}`;

  const query = useCachedQuery<CalendarResponse>({
    queryKey,
    cacheKey,
    enabled: options.enabled ?? true,
    queryFn: ({ signal }) => fetchMacCalendar(schoolId, false, signal),
    // Don't refresh too frequently since this is external data. While the
    // server is refreshing an expired or saved snapshot, poll briefly so the
    // stale/refreshing label clears once verification finishes.
    staleTime: 1000 * 60 * 5,
    refetchInterval: (query) => (query.state.data?.refreshing ? 4000 : false),
  });

  // Manual refresh: bypass the server cache once, update the same query key,
  // and keep the fresh copy in the local last-good cache.
  const refreshCalendar = async () => {
    await queryClient.cancelQueries({ queryKey });
    try {
      const fresh = await queryClient.fetchQuery({
        queryKey,
        queryFn: ({ signal }) => fetchMacCalendar(schoolId, true, signal),
        staleTime: 0,
      });
      writeCachedData(cacheKey, fresh);
      return fresh;
    } catch (error) {
      // A failed manual refresh keeps the saved copy visible.
      return query.data ?? null;
    }
  };

  return {
    ...query,
    data: query.data?.games,
    meta: query.data,
    updatedAt: query.data?.updatedAt ?? null,
    lastSuccessAt: query.data?.lastSuccessAt ?? null,
    stale: Boolean(query.data?.stale) || query.isError,
    unavailable: Boolean(query.data?.unavailable) || query.isError,
    refreshing: Boolean(query.data?.refreshing),
    refreshCalendar,
  };
};
