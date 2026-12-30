import { getLocalEats, getLocalEat } from "@/lib/api";
import { useCachedQuery } from "./useCachedQuery";

export function useLocalEats(schoolId: string, options: { enabled?: boolean } = {}) {
  return useCachedQuery<Awaited<ReturnType<typeof getLocalEats>>>({
    queryKey: ["/api/schools", schoolId || "all", "local-eats"],
    cacheKey: `local-eats:${schoolId || "all"}`,
    queryFn: () => getLocalEats(schoolId),
    enabled: options.enabled ?? true,
  });
}

export function useLocalEat(id: string) {
  return useCachedQuery<Awaited<ReturnType<typeof getLocalEat>>>({
    queryKey: ["/api/local-eats", id],
    cacheKey: `local-eat:${id}`,
    queryFn: () => getLocalEat(id),
    enabled: !!id,
  });
}
