import { XMLParser } from 'fast-xml-parser';
import { apiUrl } from '../lib/apiBase';
import { fetchWithRetry } from '../lib/http';

// Define podcast episode interface
export interface PodcastEpisode {
  id: string;
  title: string;
  description: string;
  date: string;
  duration: string;
  imageUrl?: string;
  audioUrl: string;
  featured?: boolean;
}

// Define podcast info interface
export interface PodcastInfo {
  title: string;
  description: string;
  link: string;
  imageUrl: string;
  author: string;
}

// The MAC Sports Connection RSS feed URL
export const MAC_PODCAST_FEED_URL = 'https://rss.art19.com/mac-sports-connection-podcast';
export const DEFAULT_PODCAST_ID = 'mac-sports-connection';

/** Feed descriptions can contain HTML. Show clean text in the app. */
function cleanDescription(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/p>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Keep only episodes whose title contains the show's title filter.
 * Matching ignores case and extra spaces. No match returns an empty list,
 * never the full multi-show feed.
 */
export function filterPodcastEpisodes(
  episodes: PodcastEpisode[],
  episodeTitleIncludes?: string,
): PodcastEpisode[] {
  const needle = String(episodeTitleIncludes ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!needle) return episodes;
  // Match the show's title text across case and repeated spaces. A miss returns
  // an empty list, never the full shared feed with episodes from other shows.
  return episodes.filter((episode) =>
    String(episode.title ?? '').toLowerCase().replace(/\s+/g, ' ').includes(needle),
  );
}

/**
 * Fetches and parses one podcast's RSS feed through the server's allowlist.
 * @returns Promise containing podcast info and episodes
 */
export async function fetchPodcastFeed(
  showId: string = DEFAULT_PODCAST_ID,
): Promise<{
  info: PodcastInfo;
  episodes: PodcastEpisode[];
}> {
  try {
    // Use the server route to avoid CORS issues and to allow only listed feeds.
    const response = await fetchWithRetry(
      apiUrl(`/api/podcasts/${encodeURIComponent(showId)}/feed`),
      { timeoutMs: 20_000 },
    );

    if (!response.ok) {
      throw new Error('Failed to fetch podcast feed');
    }

    return parsePodcastFeed(await response.text());
  } catch (error) {
    console.error('Error fetching podcast feed:', error);
    throw error;
  }
}

/** Formats numeric seconds or a clock string from an RSS duration tag. */
function formatDuration(value: unknown): string {
  if (value === undefined || value === null) return '';
  const raw = String(value).trim();
  if (!raw) return '';
  if (raw.includes(':')) return raw;
  const total = Number(raw);
  if (!Number.isFinite(total) || total <= 0) return '';
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = Math.floor(total % 60);
  return hours > 0
    ? `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Parses the podcast RSS XML content
 */
export function parsePodcastFeed(xml: string): {
  info: PodcastInfo;
  episodes: PodcastEpisode[];
} {
  try {
    const parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: "@_",
      isArray: (name) => name === 'item',
    });

    const result = parser.parse(xml);
    const channel = result.rss.channel;

    // Parse podcast channel info
    let imageUrl = '';
    if (channel.image) {
      if (typeof channel.image === 'object') {
        imageUrl = channel.image.url || '';
      }
    } else if (channel['itunes:image']) {
      if (typeof channel['itunes:image'] === 'object') {
        imageUrl = channel['itunes:image']['@_href'] || '';
      }
    }

    const info: PodcastInfo = {
      title: channel.title || 'Podcast',
      description: cleanDescription(channel.description),
      link: typeof channel.link === 'string' ? channel.link : '',
      imageUrl,
      author: channel['itunes:author'] || 'Podcast',
    };

    // Parse episodes
    let episodes: PodcastEpisode[] = [];

    if (channel.item && Array.isArray(channel.item)) {
      episodes = channel.item.map((item: any, index: number) => {
        const duration = formatDuration(item['itunes:duration']);

        // Parse publish date
        let date = '';
        const pubDate = new Date(item.pubDate);
        if (!Number.isNaN(pubDate.getTime())) {
          date = pubDate.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          });
        } else {
          date = typeof item.pubDate === 'string' ? item.pubDate : '';
        }

        // Get audio URL from enclosure
        let audioUrl = '';
        if (item.enclosure) {
          if (Array.isArray(item.enclosure)) {
            // If it's an array, get the first enclosure
            audioUrl = item.enclosure[0]?.['@_url'] || '';
          } else {
            // If it's a single object
            audioUrl = item.enclosure['@_url'] || '';
          }
        }

        // Handle guid which might be an object or a string
        let id = `episode-${index}`;
        if (item.guid) {
          if (typeof item.guid === 'object' && item.guid['#text']) {
            id = item.guid['#text'];
          } else if (typeof item.guid === 'string') {
            id = item.guid;
          }
        }

        return {
          id: id,
          title: item.title || `Episode ${index + 1}`,
          description: cleanDescription(item.description || item['itunes:summary']),
          date,
          duration: duration || 'Unknown',
          // Handle itunes:image which might have different structures
          imageUrl: typeof item['itunes:image'] === 'object'
            ? (item['itunes:image']?.['@_href'] || info.imageUrl)
            : info.imageUrl,
          audioUrl,
          featured: index === 0, // Mark the latest episode as featured
        };
      });
    }

    return { info, episodes };
  } catch (error) {
    console.error('Error parsing podcast feed:', error);
    throw new Error('Failed to parse podcast feed');
  }
}
