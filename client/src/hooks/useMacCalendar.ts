import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Game } from "@shared/schema";
import { apiUrl } from "../lib/apiBase";

/**
 * Custom hook to fetch MAC calendar data from the official MAC website
 *
 * @param sportId Optional sport ID to filter events by sport
 * @param schoolId Optional school ID to filter events by school
 * @returns Query object with calendar data and refresh function
 */
export const useMacCalendar = (sportId?: string, schoolId?: string) => {
  const queryClient = useQueryClient();
  // Bumped when the reader presses Refresh, so the server skips its cache.
  const [refreshCount, setRefreshCount] = useState(0);

  // Only the school filter is sent to the server, because it is an exact id match.
  // The sport filter is applied in the components, which already know the id aliases
  // the feed mixes together ("tennis" vs "mtennis", "swimming" vs "mswim", …).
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

  // Key on the school only: the sport filter is applied locally, so every sport shares
  // one cached response instead of refetching the whole calendar on each selection.
  // Keep the array prefix so invalidation with `queryKey: ['/api/import/mac-calendar']`
  // still matches every school variant.
  const queryKey = ["/api/import/mac-calendar", schoolId ?? "all"];

  const query = useQuery<Game[]>({
    queryKey,
    queryFn: async ({ signal }) => {
      const response = await fetch(apiUrl(url), { credentials: "include", signal });
      if (!response.ok) {
        throw new Error(`${response.status}: ${response.statusText}`);
      }
      const payload = await response.json();
      return Array.isArray(payload?.data) ? payload.data : [];
    },
    // Don't refresh too frequently since this is external data
    staleTime: 1000 * 60 * 5, // 5 minutes
  });

  // Function to manually refresh the data
  const refreshCalendar = () => {
    setRefreshCount((count) => count + 1);
    return queryClient.invalidateQueries({ queryKey });
  };

  return {
    ...query,
    refreshCalendar,
  };
};
