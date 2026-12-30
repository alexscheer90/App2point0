import { getRivalries, getRivalry, getSchoolRivalries } from "@/lib/api";
import { useCachedQuery } from "./useCachedQuery";

export function useRivalries(options: { enabled?: boolean } = {}) {
  return useCachedQuery<Awaited<ReturnType<typeof getRivalries>>>({
    queryKey: ["/api/rivalries"],
    cacheKey: "rivalries",
    enabled: options.enabled ?? true,
    queryFn: () => getRivalries(),
  });
}

export function useRivalry(id: string) {
  return useCachedQuery<Awaited<ReturnType<typeof getRivalry>>>({
    queryKey: ["/api/rivalries", id],
    cacheKey: `rivalry:${id}`,
    queryFn: () => getRivalry(id),
    enabled: !!id,
  });
}

export function useSchoolRivalries(schoolId: string, options: { enabled?: boolean } = {}) {
  return useCachedQuery<Awaited<ReturnType<typeof getSchoolRivalries>>>({
    queryKey: ["/api/schools", schoolId, "rivalries"],
    cacheKey: `school-rivalries:${schoolId}`,
    queryFn: () => getSchoolRivalries(schoolId),
    enabled: Boolean(schoolId) && (options.enabled ?? true),
  });
}