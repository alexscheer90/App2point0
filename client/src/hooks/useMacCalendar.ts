import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Game } from "@shared/schema";
import { apiUrl } from "../lib/apiBase";
import { fetchWithRetry } from "../lib/http";

interface CalendarResponse {
  games: Game[];
  updatedAt: string | null;
  lastSuccessAt: string | null;
  stale: boolean;
  unavailable: boolean;
}

/**
 * Custom hook to fetch MAC calendar data from the official MAC website.
 *
 * The response carries its own freshness data. An unavailable feed keeps the
 * last good schedule with a stale flag, while a successful empty calendar
 * means there are no events.
 *
 * @param sportId Optional sport ID (filtering is done in the components)
 * @param schoolId Optional school ID to filter events by school
 * @returns Query object with calendar data and refresh function
 */
export const useMacCalendar = (sportId?: string, schoolId?: string) => {
  const queryClient = useQueryClient();
  // Bumped when the reader presses Refresh, so the server skips its cache.
  const [refreshCount, setRefreshCount] = useState(0);

  const queryParams = new URLSearchParams();
  if (schoolId && schoolId !== "all") {
    queryParams.append("schoolId", schoolId);
  }
  if (refreshCount > 0) {
    queryParams.append("refresh", "1");
  }
  const url = `/api/import/mac-calendar${
    queryParams.toString() ? `?${queryParams.toString()}` : ""
  }`;

  // Key on the school and refresh count: the sport filter is applied locally,
  // so every sport shares one cached response instead of refetching the whole
  // calendar on each selection. Keep the array prefix so invalidation still
  // matches every school variant.
  const queryKey = ["/api/import/mac-calendar", schoolId ?? "all", refreshCount];

  const query = useQuery<CalendarResponse>({
    queryKey,
    queryFn: async ({ signal }) => {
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
      };
    },
    // Don't refresh too frequently since this is external data
    staleTime: 1000 * 60 * 5,
  });

  // Function to manually refresh the data
  const refreshCalendar = () => {
    setRefreshCount((count) => count + 1);
    return queryClient.invalidateQueries({
      queryKey: ["/api/import/mac-calendar", schoolId ?? "all"],
    });
  };

  return {
    ...query,
    data: query.data?.games,
    meta: query.data,
    updatedAt: query.data?.updatedAt ?? null,
    lastSuccessAt: query.data?.lastSuccessAt ?? null,
    stale: Boolean(query.data?.stale),
    unavailable: query.data?.unavailable ?? query.isError,
    refreshCalendar,
  };
};
