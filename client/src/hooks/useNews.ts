import { NewsItem } from '@shared/schema';
import { fetchNewsPage, type NewsPageResponse } from '../services/newsFeedParser';
import { favoriteFirstNews } from '../lib/favoritePriority';
import { useState, useCallback, useMemo, useEffect } from 'react';
import { useCachedQuery } from './useCachedQuery';

// One page is enough for the first screen and the offline copy. Older stories
// are requested only when the reader asks for more, so the app no longer
// downloads the whole ~950-story all-schools feed at launch.
const PAGE_SIZE = 30;
const DISPLAY_STEP = 5;

// Hook to fetch news items from all schools or a specific school. For the all-school
// feed, optional `prioritySchoolId` brings that school's stories to the top.
export function useNews(
  schoolId: string = 'all',
  matches?: (item: NewsItem) => boolean,
  prioritySchoolId?: string | null,
  options: { enabled?: boolean } = {},
) {
  const [displayCount, setDisplayCount] = useState(DISPLAY_STEP);
  const [extraItems, setExtraItems] = useState<NewsItem[]>([]);
  const [remote, setRemote] = useState<{ hasMore: boolean; nextOffset: number | null }>({
    hasMore: false,
    nextOffset: null,
  });
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  const {
    data: firstPage,
    isLoading,
    error,
    refetch,
    isFetching,
  } = useCachedQuery<NewsPageResponse>({
    // A new cache key keeps old full-array caches from the previous build out
    // of the paginated shape.
    queryKey: ['news', schoolId, 'page', 0],
    cacheKey: `news-page:${schoolId}`,
    enabled: options.enabled ?? true,
    queryFn: () => fetchNewsPage(schoolId, { limit: PAGE_SIZE, offset: 0 }),
    // Keep data fresh but don't re-fetch too often
    staleTime: 5 * 60 * 1000, // 5 minutes
    refetchOnWindowFocus: false,
  });

  // A new school starts at the first page again.
  useEffect(() => {
    setExtraItems([]);
    setDisplayCount(DISPLAY_STEP);
    setRemote({ hasMore: false, nextOffset: null });
    setLoadMoreError(null);
  }, [schoolId]);

  const firstItems = firstPage?.items;

  // Merge the first page with any later pages, skipping duplicate links that
  // appear on two school feeds.
  const loadedItems = useMemo(() => {
    const seen = new Set<string>();
    const result: NewsItem[] = [];
    for (const item of [...(firstItems ?? []), ...extraItems]) {
      const key = item.url || item.id;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(item);
    }
    return result;
  }, [firstItems, extraItems]);

  const hasMoreRemote =
    extraItems.length > 0 ? remote.hasMore : Boolean(firstPage?.hasMore);
  const nextOffset =
    extraItems.length > 0 ? remote.nextOffset : (firstPage?.nextOffset ?? null);

  const loadNextPage = useCallback(async () => {
    if (isLoadingMore || nextOffset === null) return;
    setIsLoadingMore(true);
    setLoadMoreError(null);
    try {
      const page = await fetchNewsPage(schoolId, { limit: PAGE_SIZE, offset: nextOffset });
      setExtraItems((current) => [...current, ...page.items]);
      setRemote({ hasMore: page.hasMore, nextOffset: page.nextOffset });
    } catch (nextError) {
      setLoadMoreError(
        nextError instanceof Error ? nextError.message : 'Could not load more news.',
      );
    } finally {
      setIsLoadingMore(false);
    }
  }, [schoolId, nextOffset, isLoadingMore]);

  // The reader's own teams and sports narrow the list before it is split.
  // On the all-school feed, the favorite school's stories come first; no story
  // is removed by that priority order.
  const allNews = useMemo(() => {
    const list = loadedItems && matches ? loadedItems.filter(matches) : loadedItems;
    if (!list) return list;
    if (!prioritySchoolId || schoolId !== 'all') return list;
    return favoriteFirstNews(list, prioritySchoolId, 2);
  }, [loadedItems, matches, prioritySchoolId, schoolId]);

  // A new filter starts from the top again.
  useEffect(() => {
    setDisplayCount(DISPLAY_STEP);
  }, [matches, prioritySchoolId]);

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
    setDisplayCount(nextDisplay);
    if (
      hasMoreRemote &&
      nextOffset !== null &&
      !isLoadingMore &&
      (allNews?.length ?? 1) - 1 <= nextDisplay
    ) {
      void loadNextPage();
    }
  }, [displayCount, hasMoreRemote, nextOffset, isLoadingMore, allNews?.length, loadNextPage]);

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
