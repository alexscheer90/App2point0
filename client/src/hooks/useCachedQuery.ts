import { useState } from "react";
import {
  useQuery,
  type QueryFunction,
  type UseQueryOptions,
} from "@tanstack/react-query";
import { readCachedData, writeCachedData } from "../lib/persistentCache";

type CachedQueryOptions<T> = Omit<UseQueryOptions<T>, "initialData" | "initialDataUpdatedAt"> & {
  /** Stable key for the last-good local copy. */
  cacheKey: string;
  /** Set false for personal or rapidly changing data that must not be saved. */
  persist?: boolean;
};

/**
 * useQuery with a last-good local copy.
 *
 * A saved response shows at once while a fresh request runs in the background
 * (when the saved copy is older than staleTime). A failed request keeps the
 * saved data on screen; callers still see isError/isFetching so they can label
 * it as stale. A small request dedupe group stops two screens from fetching
 * the same endpoint at the same moment.
 */
export function useCachedQuery<T>({
  cacheKey,
  persist = true,
  queryFn,
  ...options
}: CachedQueryOptions<T>) {
  const [cached] = useState(() => (persist ? readCachedData<T>(cacheKey) : null));
  const wrappedQueryFn: QueryFunction<T> | undefined =
    typeof queryFn === "function"
      ? async (context) => {
          const data = await queryFn(context);
          if (persist) writeCachedData(cacheKey, data);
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
