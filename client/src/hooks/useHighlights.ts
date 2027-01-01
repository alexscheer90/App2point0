import { apiUrl } from "../lib/apiBase";
import { fetchWithRetry } from "../lib/http";
import { useCachedQuery } from "./useCachedQuery";

/** One highlight video from the conference's YouTube channel. */
export interface HighlightVideo {
  videoId: string;
  title: string;
  publishedAt: string;
  url: string;
  thumbnailUrl: string;
}

/**
 * The MAC's newest highlight videos, from the server's read of the
 * conference's YouTube channel feed ("Get Some MACtion").
 */
interface HighlightsPayload {
  videos: HighlightVideo[];
  updatedAt: string | null;
  lastSuccessAt: string | null;
  stale: boolean;
  unavailable: boolean;
  refreshing?: boolean;
}

export const useHighlights = (options: { enabled?: boolean } = {}) => {
  const query = useCachedQuery<HighlightsPayload>({
    queryKey: ["/api/highlights"],
    cacheKey: "highlights",
    enabled: options.enabled ?? true,
    staleTime: 1000 * 60 * 30,
    refetchInterval: (query) => (query.state.data?.refreshing ? 4000 : false),
    queryFn: async ({ signal }) => {
      const response = await fetchWithRetry(apiUrl("/api/highlights"), { credentials: "include", signal });
      if (!response.ok) {
        let detail = "";
        try {
          const errorBody = await response.json();
          detail = typeof errorBody?.message === "string" ? errorBody.message : "";
        } catch {
          // Keep the status code message.
        }
        throw new Error(detail || `Highlights request failed (${response.status}).`);
      }
      const payload = await response.json();
      return {
        videos: Array.isArray(payload?.videos) ? payload.videos : [],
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
    },
  });
  return {
    ...query,
    data: query.data?.videos,
    meta: query.data,
    stale: Boolean(query.data?.stale) || query.isError,
    unavailable: Boolean(query.data?.unavailable) || query.isError,
    refreshing: Boolean(query.data?.refreshing),
    lastSuccessAt: query.data?.lastSuccessAt ?? query.data?.updatedAt ?? null,
  };
};
