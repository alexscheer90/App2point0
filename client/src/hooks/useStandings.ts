import { getSchoolStandings, getSports, getStandingsSnapshot } from "../lib/api";
import { useCachedQuery } from "./useCachedQuery";

// A separate key from the plain map used by #MSCnarios, so both shapes can
// share React Query's cache without colliding.
const STANDINGS_SNAPSHOT_KEY = ["/api/sheets/standings-full"];

/** Every standings table plus stale and last-updated details. */
export function useAllStandings(options: { enabled?: boolean } = {}) {
  const query = useCachedQuery<Awaited<ReturnType<typeof getStandingsSnapshot>>>({
    queryKey: STANDINGS_SNAPSHOT_KEY,
    cacheKey: "standings:snapshot",
    enabled: options.enabled ?? true,
    queryFn: getStandingsSnapshot,
    staleTime: 1000 * 60 * 5,
    refetchInterval: (query) => (query.state.data?.refreshing ? 4000 : false),
  });

  return {
    data: query.data?.data ?? {},
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    stale: Boolean(query.data?.stale) || query.isError,
    refreshing: Boolean(query.data?.refreshing),
    staleSports: query.data?.staleSports ?? [],
    unavailableSports: query.data?.unavailableSports ?? [],
    updatedAt: query.data?.updatedAt ?? null,
    sportUpdatedAt: query.data?.sportUpdatedAt ?? {},
    refetch: query.refetch,
    isFetching: query.isFetching,
  };
}

export function useStandings(sportId: string) {
  const all = useAllStandings();
  return { ...all, data: all.data[sportId] ?? [] };
}

export function useSchoolStandings(schoolId: string, options: { enabled?: boolean } = {}) {
  const query = useCachedQuery<Awaited<ReturnType<typeof getSchoolStandings>>>({
    queryKey: [`/api/schools/${schoolId}/standings`],
    cacheKey: `school-standings:${schoolId}`,
    enabled: (options.enabled ?? true) && Boolean(schoolId),
    queryFn: () => getSchoolStandings(schoolId),
    refetchInterval: (query) => (query.state.data?.refreshing ? 4000 : false),
  });

  return {
    data: query.data?.groups ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    stale: Boolean(query.data?.stale) || query.isError,
    refreshing: Boolean(query.data?.refreshing),
    staleSports: query.data?.staleSports ?? [],
    unavailableSports: query.data?.unavailableSports ?? [],
    updatedAt: query.data?.updatedAt ?? null,
    sportUpdatedAt: query.data?.sportUpdatedAt ?? {},
    refetch: query.refetch,
  };
}

export function useMacSports() {
  return useCachedQuery<Awaited<ReturnType<typeof getSports>>>({
    queryKey: ['/api/sports'],
    cacheKey: "sports",
    queryFn: getSports,
  });
}
