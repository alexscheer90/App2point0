import { NewsItem } from '@shared/schema';
import { newsStoryKey } from '@shared/newsIdentity';
import { fetchNewsPage, type NewsPageResponse } from '../services/newsFeedParser';
import { favoriteFirstNews } from '../lib/favoritePriority';
import { useState, useCallback, useMemo, useRef } from 'react';
import { useCachedQuery } from './useCachedQuery';

// One page is enough for the first screen and the offline copy. Older stories
// are requested only when the reader asks for more, so the app no longer
// downloads the whole ~950-story all-schools feed at launch.
const PAGE_SIZE = 30;
const DISPLAY_STEP = 5;

export interface NewsFollowingFilters {
  schools?: string[];
  sports?: string[];
}

interface ExtraState {
  key: string;
  items: NewsItem[];
  hasMore: boolean;
  nextOffset: number | null;
}

const EMPTY_EXTRA: ExtraState = { key: '', items: [], hasMore: false, nextOffset: null };

function listKey(values: string[] | undefined): string {
  return Array.from(new Set((values ?? []).map((value) => value.trim()).filter(Boolean)))
    .sort()
    .join(',');
}

// Hook to fetch news items from all schools or a specific school. For the all-school
// feed, optional `prioritySchoolId` brings that school's stories to the top.
// Filters and favorite priority are applied by the server before pagination.
export function useNews(
  schoolId: string = 'all',
  matches?: (item: NewsItem) => boolean,
  prioritySchoolId?: string | null,
  options: { enabled?: boolean; filters?: NewsFollowingFilters } = {},
) {
  const schools = options.filters?.schools;
  const sports = options.filters?.sports;
  const schoolsKey = listKey(schools);
  const sportsKey = listKey(sports);
  const priorityKey = schoolId === 'all' && prioritySchoolId ? prioritySchoolId : '';
  // One stable key for this school, filter set and favorite priority. Extra
  // pages and display state from a previous feed can never leak into this one.
  const feedKey = `${schoolId}|${schoolsKey}|${sportsKey}|${priorityKey}`;

  const [displayState, setDisplayState] = useState<{ key: string; count: number }>({
    key: feedKey,
    count: DISPLAY_STEP,
  });
  const [extraState, setExtraState] = useState<ExtraState>(EMPTY_EXTRA);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [errorState, setErrorState] = useState<{ key: string; message: string } | null>(null);
  const loadingRef = useRef<string | null>(null);

  const {
    data: firstPage,
    isLoading,
    error,
    refetch,
    isFetching,
  } = useCachedQuery<NewsPageResponse>({
    // A new cache key keeps old full-array caches from the previous build out
    // of the paginated shape, and keeps each filter's pages separate.
    queryKey: ['news', schoolId, 'page', 0, feedKey],
    cacheKey: `news-page:${schoolId}:${encodeURIComponent(feedKey)}`,
    enabled: options.enabled ?? true,
    queryFn: () =>
      fetchNewsPage(schoolId, {
        limit: PAGE_SIZE,
        offset: 0,
        schools: schoolsKey ? schoolsKey.split(',') : [],
        sports: sportsKey ? sportsKey.split(',') : [],
        favoriteSchoolId: priorityKey || null,
      }),
    // Keep data fresh but don't re-fetch too often
    staleTime: 5 * 60 * 1000, // 5 minutes
    refetchOnWindowFocus: false,
    // A cached response with a background refresh, or a cold timeout before
    // the feed is ready, fills the screen automatically when the work ends.
    refetchInterval: (query) => {
      const data = query.state.data as NewsPageResponse | undefined;
      if (data?.refreshing) return 2500;
      if (query.state.error && !(data?.items?.length ?? 0)) return 5000;
      return false;
    },
  });

  const firstItems = firstPage?.items;

  const activeExtra = extraState.key === feedKey ? extraState : EMPTY_EXTRA;
  const displayCount = displayState.key === feedKey ? displayState.count : DISPLAY_STEP;
  const isLoadingMore = loadingKey === feedKey;
  const loadMoreError = errorState?.key === feedKey ? errorState.message : null;

  // Merge the first page with any later pages from this same feed, skipping
  // duplicate links that appear on two school feeds.
  const loadedItems = useMemo(() => {
    const seen = new Set<string>();
    const result: NewsItem[] = [];
    for (const item of [...(firstItems ?? []), ...activeExtra.items]) {
      const key = newsStoryKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(item);
    }
    return result;
  }, [firstItems, activeExtra.items]);

  const hasMoreRemote =
    activeExtra.items.length > 0 ? activeExtra.hasMore : Boolean(firstPage?.hasMore);
  const nextOffset =
    activeExtra.items.length > 0 ? activeExtra.nextOffset : (firstPage?.nextOffset ?? null);

  const loadNextPage = useCallback(async () => {
    if (loadingRef.current === feedKey || nextOffset === null) return;
    loadingRef.current = feedKey;
    const requestKey = feedKey;
    setLoadingKey(requestKey);
    setErrorState(null);
    try {
      const page = await fetchNewsPage(schoolId, {
        limit: PAGE_SIZE,
        offset: nextOffset,
        schools: schoolsKey ? schoolsKey.split(',') : [],
        sports: sportsKey ? sportsKey.split(',') : [],
        favoriteSchoolId: priorityKey || null,
      });
      // A response for a feed the reader already left is dropped.
      setExtraState((current) => {
        if (requestKey !== feedKey) return current;
        const base = current.key === requestKey ? current.items : [];
        return {
          key: requestKey,
          items: [...base, ...page.items],
          hasMore: page.hasMore,
          nextOffset: page.nextOffset,
        };
      });
    } catch (nextError) {
      if (requestKey === feedKey) {
        setErrorState({
          key: requestKey,
          message:
            nextError instanceof Error ? nextError.message : 'Could not load more news.',
        });
      }
    } finally {
      if (loadingRef.current === requestKey) loadingRef.current = null;
      setLoadingKey((current) => (current === requestKey ? null : current));
    }
  }, [feedKey, schoolId, schoolsKey, sportsKey, priorityKey, nextOffset]);

  // The reader's own teams and sports narrow the list before it is split.
  // Server filtering is authoritative; matches remains a safe extra guard for
  // callers that pass a client-side predicate.
  const allNews = useMemo(() => {
    const list = loadedItems && matches ? loadedItems.filter(matches) : loadedItems;
    if (!list) return list;
    if (!priorityKey) return list;
    return favoriteFirstNews(list, priorityKey, 2);
  }, [loadedItems, matches, priorityKey]);

  const { featuredNews, regularNews } = useMemo(() => {
    const list = allNews ?? [];
    return {
      featuredNews: list.length > 0 ? [list[0]] : [],
      regularNews: list.length > 1 ? list.slice(1, Math.min(displayCount + 1, list.length)) : [],
    };
  }, [allNews, displayCount]);

  // Load more news items from the current page, and fetch the next server page
  // when the displayed rows reach the end of the stories already downloaded.
  const loadMore = useCallback(() => {
    const nextDisplay = displayCount + DISPLAY_STEP;
    setDisplayState({ key: feedKey, count: nextDisplay });
    if (
      hasMoreRemote &&
      nextOffset !== null &&
      !isLoadingMore &&
      (allNews?.length ?? 1) - 1 <= nextDisplay
    ) {
      void loadNextPage();
    }
  }, [
    feedKey,
    displayCount,
    hasMoreRemote,
    nextOffset,
    isLoadingMore,
    allNews?.length,
    loadNextPage,
  ]);

  const hasMore = allNews
    ? regularNews.length < allNews.length - 1 || hasMoreRemote
    : false;

  const stale = Boolean(firstPage?.stale) || (Boolean(error) && loadedItems.length > 0);
  const refreshing = Boolean(firstPage?.refreshing) || isFetching;

  return {
    items: allNews ?? [],
    featuredNews,
    regularNews,
    isLoading,
    error,
    refetch,
    isFetching,
    loadMore,
    hasMore,
    isLoadingMore,
    loadMoreError,
    stale,
    refreshing,
    updatedAt: firstPage?.lastSuccessAt ?? firstPage?.updatedAt ?? null,
  };
}

// Convenience hook specifically for school news
export function useSchoolNews(schoolId: string, options: { enabled?: boolean } = {}) {
  return useNews(schoolId, undefined, undefined, options);
}
