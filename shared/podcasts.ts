/**
 * Public RSS feeds for the podcasts listed in the app. The server only
 * fetches feeds in this list, so a request cannot choose an arbitrary URL.
 */
export const PODCAST_FEEDS = {
  "ballstate-of-the-union-podcast": "https://anchor.fm/s/ff2439e8/podcast/rss",
  "bgsu-ziggycast": "https://rss.art19.com/bgsu-ziggycast",
  "bobcattracks": "https://rss.art19.com/bobcattracks",
  "call-to-maction":
    "https://feeds.soundcloud.com/users/soundcloud:users:722088388/sounds.rss",
  "mac-sports-connection":
    "https://rss.art19.com/mac-sports-connection-podcast",
  "midnight-blue-gold-launchpad": "https://rss.buzzsprout.com/1766582.rss",
  "sportsbeat": "https://ohio.streamguys1.com/SportsBeat/SportsBeat.xml",
  "this-week-in-ball-state-sports": "https://rss.art19.com/chirpcast-podcast",
} as const;

export type PodcastFeedId = keyof typeof PODCAST_FEEDS;
export const DEFAULT_PODCAST_ID: PodcastFeedId = "mac-sports-connection";

export function isPodcastFeedId(value: string): value is PodcastFeedId {
  return Object.prototype.hasOwnProperty.call(PODCAST_FEEDS, value);
}
