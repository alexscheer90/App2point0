import type { FanBlogFeedResponse, FanBlogPost } from "@shared/fanBlogs";
import { apiUrl } from "../lib/apiBase";
import { fetchWithRetry } from "../lib/http";
import { useCachedQuery } from "./useCachedQuery";

/** Latest posts from the fan blogs that publish public RSS feeds. */
export function useFanBlogs() {
  return useCachedQuery<FanBlogFeedResponse>({
    queryKey: ["/api/fan-blogs"],
    cacheKey: "fan-blogs",
    staleTime: 10 * 60 * 1000,
    queryFn: async ({ signal }) => {
      const response = await fetchWithRetry(apiUrl("/api/fan-blogs"), { credentials: "include", signal });
      if (!response.ok) {
        throw new Error(`${response.status}: ${response.statusText}`);
      }
      const payload = (await response.json()) as FanBlogFeedResponse;
      return {
        sources: Array.isArray(payload?.sources) ? payload.sources : [],
        sourceStatus: Array.isArray(payload?.sourceStatus) ? payload.sourceStatus : [],
        posts: Array.isArray(payload?.posts) ? payload.posts : [],
        stale: Boolean(payload?.stale),
        unavailableSources: Array.isArray(payload?.unavailableSources)
          ? payload.unavailableSources
          : [],
      };
    },
  });
}

/** One post from a fan blog, with its text blocks for the in-app reader. */
export function useFanBlogPost(sourceId: string | undefined, slug: string | undefined) {
  return useCachedQuery<FanBlogPost>({
    queryKey: ["/api/fan-blogs", sourceId, slug],
    cacheKey: `fan-blog-post:${sourceId ?? ""}:${slug ?? ""}`,
    staleTime: 10 * 60 * 1000,
    enabled: Boolean(sourceId && slug),
    queryFn: async ({ signal }) => {
      const response = await fetchWithRetry(
        apiUrl(
          `/api/fan-blogs/${encodeURIComponent(sourceId ?? "")}/${encodeURIComponent(slug ?? "")}`,
        ),
        { credentials: "include", signal },
      );
      if (!response.ok) {
        throw new Error(`${response.status}: ${response.statusText}`);
      }
      const payload = (await response.json()) as { post?: FanBlogPost };
      if (!payload?.post) throw new Error("Fan blog post not found");
      return payload.post;
    },
  });
}
