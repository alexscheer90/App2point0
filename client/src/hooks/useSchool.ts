import { getSchools, getSchool } from "../lib/api";
import { useCachedQuery } from "./useCachedQuery";

export function useMacSchools(options: { enabled?: boolean } = {}) {
  return useCachedQuery<Awaited<ReturnType<typeof getSchools>>>({
    queryKey: ['/api/schools'],
    cacheKey: "schools",
    enabled: options.enabled ?? true,
    queryFn: getSchools,
  });
}

export function useSchool(id: string) {
  return useCachedQuery<Awaited<ReturnType<typeof getSchool>>>({
    queryKey: [`/api/schools/${id}`],
    cacheKey: `school:${id}`,
    queryFn: () => getSchool(id),
    enabled: !!id,
  });
}
