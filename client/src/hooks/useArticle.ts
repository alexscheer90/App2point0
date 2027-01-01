import { apiUrl } from "../lib/apiBase";
import { fetchWithRetry } from "../lib/http";
import { useCachedQuery } from "./useCachedQuery";

/** One block of story text, as the site published it. */
export type ArticleBlock =
  | { type: "paragraph"; text: string }
  | { type: "heading"; text: string }
  | { type: "list"; items: string[] }
  | { type: "quote"; text: string }
  | { type: "image"; src: string; alt?: string };

/** The full story, read from the site that wrote it. */
export interface FullArticle {
  url: string;
  title: string;
  siteHost: string;
  /** Site name from the publisher, e.g. "By The Belt". */
  siteName?: string;
  /** Original author or byline, when available. */
  author?: string;
  publishedAt?: string;
  /** Lead image from the publisher page, when available. */
  imageUrl?: string;
  blocks: ArticleBlock[];
  summaryOnly?: boolean;
}

/**
 * The server reads the story from the school site and keeps it for a while.
 * It answers with an error when the real text is not on the page, so the app
 * never shows a partial story.
 */
export function useArticle(url: string | null) {
  return useCachedQuery<FullArticle>({
    queryKey: ["news-article", url],
    cacheKey: `article:${url ?? ""}`,
    enabled: Boolean(url),
    staleTime: 1000 * 60 * 30,
    retry: 0,
    queryFn: async ({ signal }) => {
      const response = await fetchWithRetry(
        apiUrl(`/api/news/article?url=${encodeURIComponent(url ?? "")}`),
        // Reading the publisher page can be slow. Two tries keep the fallback quick.
        { credentials: "include", signal, timeoutMs: 15_000, attempts: 2, retryDelayMs: 1_000, maxDelayMs: 3_000 },
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          typeof payload?.message === "string" ? payload.message : "The full story did not load.",
        );
      }
      return payload as FullArticle;
    },
  });
}
