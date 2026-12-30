import { NewsItem } from '@shared/schema';
import { fetchSchoolNewsFeed, fetchAllSchoolsNews } from '../services/newsFeedParser';
import { favoriteFirstNews } from '../lib/favoritePriority';
import { useState, useCallback, useMemo, useEffect } from 'react';
import { useCachedQuery } from './useCachedQuery';

// The all-schools feed is large (about 950 stories). Keep the newest 120 in the
// offline cache so the feed still opens during an outage or cold start.
const OFFLINE_NEWS_LIMIT = 120;
function limitNewsCache(items: NewsItem[]): NewsItem[] {
  return items.length > OFFLINE_NEWS_LIMIT ? items.slice(0, OFFLINE_NEWS_LIMIT) : items;
}

// Hook to fetch news items from all schools or a specific school. For the all-school
// feed, optional `prioritySchoolId` brings that school's stories to the top.
export function useNews(
  schoolId: string = 'all',
  matches?: (item: NewsItem) => boolean,
  prioritySchoolId?: string | null,
  options: { enabled?: boolean } = {},
) {
  const [displayCount, setDisplayCount] = useState(5);

  const { data: fetchedNews, isLoading, error, refetch, isFetching } = useCachedQuery<NewsItem[]>({
    queryKey: ['news', schoolId],
    cacheKey: `news:${schoolId}`,
    forCache: schoolId === 'all' ? limitNewsCache : undefined,
    enabled: options.enabled ?? true,
    queryFn: async () => {
      if (schoolId === 'all') {
        // Fetch news from all schools, plus By The Belt
        return fetchAllSchoolsNews();
      }
      // One school, or a site the server also knows (By The Belt)
      return fetchSchoolNewsFeed(schoolId);
    },
    // Keep data fresh but don't re-fetch too often
    staleTime: 5 * 60 * 1000, // 5 minutes
    refetchOnWindowFocus: false,
  });

  // The reader's own teams and sports narrow the list before it is split.
  // On the all-school feed, the favorite school's stories come first; no story
  // is removed by that priority order.
  const allNews = useMemo(() => {
    const list = fetchedNews && matches ? fetchedNews.filter(matches) : fetchedNews;
    if (!list) return list;
    if (!prioritySchoolId || schoolId !== 'all') return list;
    return favoriteFirstNews(list, prioritySchoolId, 2);
  }, [fetchedNews, matches, prioritySchoolId, schoolId]);

  // A new filter starts from the top again.
  useEffect(() => {
    setDisplayCount(5);
  }, [matches, prioritySchoolId]);

  const { featuredNews, regularNews } = useMemo(() => {
    const list = allNews ?? [];
    return {
      featuredNews: list.length > 0 ? [list[0]] : [],
      regularNews: list.length > 1 ? list.slice(1, Math.min(displayCount + 1, list.length)) : [],
    };
  }, [allNews, displayCount]);

  // Function to load more news items
  const loadMore = useCallback(() => {
    setDisplayCount(prev => prev + 5);
  }, []);

  // Determine if there are more news items to load
  const hasMore = allNews ? regularNews.length < allNews.length - 1 : false;

  return {
    items: allNews ?? [],
    featuredNews,
    regularNews,
    isLoading,
    error,
    refetch,
    isFetching,
    loadMore,
    hasMore
  };
}

// Convenience hook specifically for school news
export function useSchoolNews(schoolId: string, options: { enabled?: boolean } = {}) {
  return useNews(schoolId, undefined, undefined, options);
}
