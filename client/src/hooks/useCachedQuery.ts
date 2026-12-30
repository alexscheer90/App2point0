import { useMemo } from "react";
import {
  useQuery,
  type QueryFunction,
  type UseQueryOptions,
} from "@tanstack/react-query";
import {
  isPersistableCachedData,
  readCachedData,
  writeCachedData,
} from "../lib/persistentCache";

type CachedQueryOptions<T> = Omit<UseQueryOptions<T>, "initialData" | "initialDataUpdatedAt"> & {
  /** Stable key for the last-good local copy. */
  cacheKey: string;
  /** Set false for personal or rapidly changing data that must not be saved. */
  persist?: boolean;
  /** Optional smaller copy for the local cache (large feeds stay usable offline). */
  forCache?: (data: T) => T;
};

/**
 * useQuery with a last-good local copy.
 *
 * A saved response shows at once while a fresh request runs in the background
 * (when the saved copy is older than staleTime). A failed request keeps the
 * saved data on screen; callers still see isError/isFetching so they can label
 * it as stale. A small request dedupe group stops two screens from fetching
 * the same endpoint at the same moment.
 *
 * The saved copy is always read for the current cacheKey. When a screen
 * switches school, sport, podcast or another parameter, the new key can never
 * inherit the previous selection's data. Each request writes only to the key
 * that belongs to that request, and only when the response is a real success.
 */
export function useCachedQuery<T>({
  cacheKey,
  persist = true,
  forCache,
  queryFn,
  ...options
}: CachedQueryOptions<T>) {
  // Re-read for the current key on every key change. A saved copy from a
  // previous selection must not become the initial data of the next query.
  const cached = useMemo(
    () => (persist ? readCachedData<T>(cacheKey) : null),
    [cacheKey, persist],
  );
  const requestCacheKey = cacheKey;
  const shouldPersist = persist;
  const wrappedQueryFn: QueryFunction<T> | undefined =
    typeof queryFn === "function"
      ? async (context) => {
          const data = await queryFn(context);
          // The closure belongs to this request, so a slow response can never
          // write into the cache entry of a newer selection.
          if (shouldPersist) {
            const cachedCopy = forCache ? forCache(data) : data;
            if (isPersistableCachedData(cachedCopy)) {
              writeCachedData(requestCacheKey, cachedCopy);
            }
          }
          return data;
        }
      : undefined;

  return useQuery<T>({
    ...options,
    queryFn: wrappedQueryFn,
    initialData: cached?.data,
    initialDataUpdatedAt: cached?.timestamp,
  });
}
