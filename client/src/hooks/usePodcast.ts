import { useQuery } from '@tanstack/react-query';
import {
  fetchPodcastFeed,
  DEFAULT_PODCAST_ID,
  PodcastEpisode,
  PodcastInfo,
} from '../services/podcastFeedParser';

/**
 * Fetches one show's episodes. Some feeds carry several shows (Ball State
 * Sports Network), so an optional title filter keeps the shown episodes
 * limited to the listed program.
 */
export function usePodcast(
  showId: string = DEFAULT_PODCAST_ID,
  episodeTitleIncludes?: string,
) {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['/api/podcast', showId],
    queryFn: async () => {
      try {
        return await fetchPodcastFeed(showId);
      } catch (fetchError) {
        console.error('Error in usePodcast hook:', fetchError);
        throw fetchError;
      }
    },
    staleTime: 1000 * 60 * 5, // 5 minutes
    refetchOnMount: true,
  });

  const info: PodcastInfo | undefined = data?.info;
  const allEpisodes: PodcastEpisode[] = data?.episodes || [];
  const filteredEpisodes = episodeTitleIncludes
    ? allEpisodes.filter((episode) => episode.title.includes(episodeTitleIncludes))
    : allEpisodes;
  const episodes = filteredEpisodes.length > 0 ? filteredEpisodes : allEpisodes;
  const featuredEpisode = episodes.find((episode) => episode.featured) ?? episodes[0];
  const regularEpisodes = episodes.filter((episode) => episode !== featuredEpisode);

  return {
    info,
    episodes,
    featuredEpisode,
    regularEpisodes,
    isLoading,
    error,
    refetch,
    isFetching,
  };
}
