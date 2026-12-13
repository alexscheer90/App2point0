import { useQuery } from "@tanstack/react-query";
import { getAllStandings, getSchoolStandings, getSports } from "../lib/api";

export function useStandings(sportId: string) {
  const { data, isLoading } = useQuery({
    queryKey: ["/api/sheets/standings"],
    queryFn: getAllStandings,
  });

  return { data: data?.[sportId] ?? [], isLoading };
}

export function useSchoolStandings(schoolId: string) {
  const { data, isLoading } = useQuery({
    queryKey: [`/api/schools/${schoolId}/standings`],
    queryFn: () => getSchoolStandings(schoolId),
  });
  
  return { data, isLoading };
}

export function useMacSports() {
  return useQuery({
    queryKey: ['/api/sports'],
    queryFn: getSports,
  });
}
