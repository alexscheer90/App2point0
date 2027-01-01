import { QueryClient, QueryFunction } from "@tanstack/react-query";
import { apiUrl } from "./apiBase";
import { fetchWithRetry } from "./http";
import { readCachedData, writeCachedData } from "./persistentCache";

// Cache constants
const CACHE_TIME = 1000 * 60 * 30; // 30 minutes
const STALE_TIME = 1000 * 60 * 5; // 5 minutes
const SHORT_CACHE_TIME = 1000 * 60 * 10; // 10 minutes
const SHORT_STALE_TIME = 1000 * 60 * 2; // 2 minutes

async function throwIfResNotOk(res: Response) {
  if (!res.ok) {
    const text = (await res.text()) || res.statusText;
    throw new Error(`${res.status}: ${text}`);
  }
}

export async function apiRequest(
  method: string,
  url: string,
  data?: unknown | undefined,
): Promise<Response> {
  const res = await fetchWithRetry(apiUrl(url), {
    method,
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
    credentials: "include",
    // Add cache control for GET requests
    cache: method.toLowerCase() === "get" ? "default" : "no-store",
  });

  await throwIfResNotOk(res);
  return res;
}

// Enhanced query function with caching improvements
type UnauthorizedBehavior = "returnNull" | "throw";
export const getQueryFn: <T>(options: {
  on401: UnauthorizedBehavior;
}) => QueryFunction<T> =
  ({ on401: unauthorizedBehavior }) =>
  async ({ queryKey, signal }) => {
    // Get cache key from query key
    const url = queryKey[0] as string;

    // Keep last-good copies for public sports endpoints. Large player payloads
    // and forced refresh URLs stay out of the cache.
    const shouldCacheLocally =
      (url.includes("/api/scores") ||
        url.includes("/api/games") ||
        url.includes("/api/schools") ||
        url.includes("/api/news") ||
        url.includes("/api/highlights") ||
        url.includes("/api/sheets/standings") ||
        url.includes("/api/import/mac-calendar")) &&
      !url.includes("/players") &&
      !url.includes("refresh=1");

    const cached = shouldCacheLocally ? readCachedData<unknown>(url) : null;
    if (cached) {
      // Return any verified local copy immediately. React Query refreshes it
      // in the background when its age is past the query's staleTime. The
      // only exception is a short fresh window that avoids a needless call
      // when the same response was just verified.
      const age = Date.now() - cached.timestamp;
      const serverVerifiedAge =
        cached.verifiedAt !== undefined ? Date.now() - cached.verifiedAt : Infinity;
      if (age < SHORT_STALE_TIME && serverVerifiedAge < SHORT_STALE_TIME) {
        return cached.data;
      }
    }

    // Fetch fresh data with the foreground deadline and bounded retries.
    try {
      const res = await fetchWithRetry(apiUrl(url), {
        credentials: "include",
        signal,
        // Helps the browser know this resource can be cached
        cache: "default",
      });

      if (unauthorizedBehavior === "returnNull" && res.status === 401) {
        return null;
      }

      await throwIfResNotOk(res);
      const data = await res.json();

      if (shouldCacheLocally) writeCachedData(url, data, { staleAfterMs: SHORT_STALE_TIME });

      return data;
    } catch (error) {
      // Fall back to the saved copy after a timeout, gateway error or outage.
      const fallback = shouldCacheLocally ? readCachedData<unknown>(url) : null;
      if (fallback) return fallback.data;

      throw error;
    }
  };

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "throw" }),
      refetchInterval: false, // Default to no auto-refresh
      refetchOnWindowFocus: false, // Default to no refetch on window focus
      staleTime: STALE_TIME, // Default stale time
      gcTime: CACHE_TIME, // Default cache time
      // fetchWithRetry already retries safe requests during a cold start.
      // A second React Query loop would triple the wait for a sleeping server.
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});

export { SHORT_CACHE_TIME, SHORT_STALE_TIME };
