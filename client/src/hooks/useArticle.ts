import type { ArticleBlock, FullArticle } from "@shared/newsArticle";
import { apiUrl } from "../lib/apiBase";
import { fetchWithRetry } from "../lib/http";
import { useCachedQuery } from "./useCachedQuery";

export type { ArticleBlock, FullArticle };

/**
 * Load one native-reader payload from the server.
 *
 * A saved copy under the versioned cache key renders immediately while a fresh
 * request runs. The server returns permitted feed content even when full text
 * is not available, so the reader never needs to open a publisher page.
 */
export function useArticle(url: string | null) {
  return useCachedQuery<FullArticle>({
    queryKey: ["news-article", url],
    // Versioned key: older cached payloads came from the preview/browser flow
    // and do not carry the native-reader policy and fullText metadata.
    cacheKey: `article:v2:${url ?? ""}`,
    enabled: Boolean(url),
    staleTime: 1000 * 60 * 30,
    retry: 0,
    queryFn: async ({ signal }) => {
      const response = await fetchWithRetry(
        apiUrl(`/api/news/article?url=${encodeURIComponent(url ?? "")}`),
        // The server may read a permitted Sidearm story API or source page.
        { credentials: "include", signal, timeoutMs: 15_000, attempts: 2, retryDelayMs: 1_000, maxDelayMs: 3_000 },
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          typeof payload?.message === "string"
            ? payload.message
            : "The story could not be loaded right now.",
        );
      }
      return payload as FullArticle;
    },
  });
}
