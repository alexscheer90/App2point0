import { useQuery } from "@tanstack/react-query";
import { apiUrl } from "../lib/apiBase";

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
export const useHighlights = () => {
  return useQuery<HighlightVideo[]>({
    queryKey: ["/api/highlights"],
    staleTime: 1000 * 60 * 30,
    retry: 1,
    queryFn: async ({ signal }) => {
      const response = await fetch(apiUrl("/api/highlights"), { credentials: "include", signal });
      if (!response.ok) {
        throw new Error(`${response.status}: ${response.statusText}`);
      }
      const payload = await response.json();
      return Array.isArray(payload?.videos) ? payload.videos : [];
    },
  });
};
