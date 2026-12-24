import { useQuery } from "@tanstack/react-query";
import { getSchoolStandings, getSports, getStandingsSnapshot } from "../lib/api";

// A separate key from the plain map used by #MSCnarios, so both shapes can
// share React Query's cache without colliding.
const STANDINGS_SNAPSHOT_KEY = ["/api/sheets/standings-full"];

/** Every standings table plus stale and last-updated details. */
export function useAllStandings() {
  const query = useQuery({
    queryKey: STANDINGS_SNAPSHOT_KEY,
    queryFn: getStandingsSnapshot,
    staleTime: 1000 * 60 * 5,
  });

  return {
    data: query.data?.data ?? {},
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    stale: query.data?.stale ?? false,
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

export function useSchoolStandings(schoolId: string) {
  const query = useQuery({
    queryKey: [`/api/schools/${schoolId}/standings`],
    queryFn: () => getSchoolStandings(schoolId),
  });

  return {
    data: query.data?.groups ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    stale: query.data?.stale ?? false,
    staleSports: query.data?.staleSports ?? [],
    unavailableSports: query.data?.unavailableSports ?? [],
    updatedAt: query.data?.updatedAt ?? null,
    sportUpdatedAt: query.data?.sportUpdatedAt ?? {},
    refetch: query.refetch,
  };
}

export function useMacSports() {
  return useQuery({
    queryKey: ['/api/sports'],
    queryFn: getSports,
  });
}
