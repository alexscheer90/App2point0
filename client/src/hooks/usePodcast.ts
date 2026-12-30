import {
  fetchPodcastFeed,
  filterPodcastEpisodes,
  DEFAULT_PODCAST_ID,
  PodcastEpisode,
  PodcastInfo,
} from '../services/podcastFeedParser';
import { useCachedQuery } from './useCachedQuery';

/**
 * Fetches one show's episodes. Some feeds carry several shows (Ball State
 * Sports Network), so an optional title filter keeps the shown episodes
 * limited to the listed program.
 */
export function usePodcast(
  showId: string = DEFAULT_PODCAST_ID,
  episodeTitleIncludes?: string,
) {
  const { data, isLoading, error, refetch, isFetching } = useCachedQuery({
    queryKey: ['/api/podcast', showId, episodeTitleIncludes ?? ''],
    cacheKey: `/api/podcast:${showId}`,
    queryFn: async () => {
      try {
        return await fetchPodcastFeed(showId);
      } catch (fetchError) {
        console.error('Error in usePodcast hook:', fetchError);
        throw fetchError;
      }
    },
    staleTime: 1000 * 60 * 5, // 5 minutes
    // A fresh saved copy does not need another request on every mount.
    refetchOnMount: false,
  });

  const info: PodcastInfo | undefined = data?.info;
  const allEpisodes: PodcastEpisode[] = data?.episodes || [];
  // A show filter must never fall back to unrelated episodes from a shared feed.
  const episodes = filterPodcastEpisodes(allEpisodes, episodeTitleIncludes);
  const featuredEpisode = episodes.find((episode) => episode.featured) ?? episodes[0];
  const regularEpisodes = episodes.filter((episode) => episode !== featuredEpisode);

  return {
    info,
    episodes,
    totalEpisodes: allEpisodes.length,
    featuredEpisode,
    regularEpisodes,
    isLoading,
    error,
    refetch,
    isFetching,
  };
}
