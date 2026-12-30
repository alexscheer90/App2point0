import { getSchoolSounds, getSchoolSound, getSchoolSoundsByType } from "@/lib/api";
import { useCachedQuery } from "./useCachedQuery";

export function useSchoolSounds(schoolId: string, options: { enabled?: boolean } = {}) {
  return useCachedQuery<Awaited<ReturnType<typeof getSchoolSounds>>>({
    queryKey: ["/api/schools", schoolId || "all", "sounds"],
    cacheKey: `sounds:${schoolId || "all"}`,
    queryFn: () => getSchoolSounds(schoolId),
    enabled: options.enabled ?? true,
  });
}

export function useSchoolSound(id: string) {
  return useCachedQuery<Awaited<ReturnType<typeof getSchoolSound>>>({
    queryKey: ["/api/sounds", id],
    cacheKey: `sound:${id}`,
    queryFn: () => getSchoolSound(id),
    enabled: !!id,
  });
}

export function useSchoolSoundsByType(
  schoolId: string,
  type: "fight_song" | "alma_mater",
  options: { enabled?: boolean } = {},
) {
  return useCachedQuery<Awaited<ReturnType<typeof getSchoolSoundsByType>>>({
    queryKey: ["/api/schools", schoolId, "sounds", type],
    cacheKey: `sounds:${schoolId}:${type}`,
    queryFn: () => getSchoolSoundsByType(schoolId, type),
    enabled: options.enabled ?? true,
  });
}
