import { QueryClient, QueryFunction } from "@tanstack/react-query";
import { apiUrl } from "./apiBase";
import { fetchWithRetry } from "./http";

// Cache constants
const CACHE_TIME = 1000 * 60 * 30; // 30 minutes
const STALE_TIME = 1000 * 60 * 5; // 5 minutes
const SHORT_CACHE_TIME = 1000 * 60 * 10; // 10 minutes
const SHORT_STALE_TIME = 1000 * 60 * 2; // 2 minutes

// For checking if online
const isOnline = (): boolean => typeof navigator !== "undefined" && navigator.onLine;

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

    // Check for cached response in sessionStorage for certain endpoints.
    // Large player payloads are left out so the storage quota stays free.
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

    const readCached = (): { data: unknown; timestamp: number } | null => {
      if (!shouldCacheLocally || typeof sessionStorage === "undefined") return null;
      try {
        const raw = sessionStorage.getItem(`cache:${url}`);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || !("data" in parsed)) return null;
        return parsed as { data: unknown; timestamp: number };
      } catch {
        return null;
      }
    };

    const cached = readCached();
    if (cached) {
      const age = Date.now() - (Number(cached.timestamp) || 0);

      // Return cached data if it's fresh enough
      if (age < SHORT_STALE_TIME) {
        console.log(`Using cached data for ${url}, age: ${Math.round(age / 1000)}s`);
        return cached.data;
      }
    }

    // Fetch fresh data with timeouts and cold-start retries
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

      // Cache the response in sessionStorage if appropriate
      if (shouldCacheLocally && isOnline() && typeof sessionStorage !== "undefined") {
        const cacheEntry = {
          data,
          timestamp: Date.now(),
        };

        try {
          sessionStorage.setItem(`cache:${url}`, JSON.stringify(cacheEntry));
        } catch (e) {
          // Handle storage quota exceeded or other issues
          console.warn("Failed to cache data in sessionStorage:", e);
        }
      }

      return data;
    } catch (error) {
      // Fall back to the saved copy after a timeout, gateway error or outage.
      if (shouldCacheLocally) {
        const fallback = readCached();
        if (fallback) {
          console.log(`Request failed, using cached data for ${url}`);
          return fallback.data;
        }
      }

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

export { SHORT_CACHE_TIME };
