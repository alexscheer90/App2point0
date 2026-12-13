import axios from 'axios';

/**
 * The MAC's own highlight videos, read from the conference's YouTube channel
 * ("Get Some MACtion", UCpiOTTxIB7VvB4N4LIYMhVw). The channel's public RSS
 * feed lists the newest uploads with their titles, dates and thumbnails, so
 * the app shows the real videos the conference posts - nothing is invented.
 * The feed is cached for an hour; a failed read returns the last good list,
 * or an empty list on a cold start.
 */

export interface HighlightVideo {
  videoId: string;
  title: string;
  /** ISO publish date and time. */
  publishedAt: string;
  /** The video page on YouTube. */
  url: string;
  /** Thumbnail image on YouTube's servers. */
  thumbnailUrl: string;
}

const CHANNEL_ID = 'UCpiOTTxIB7VvB4N4LIYMhVw';
const FEED_URL = `https://youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`;
const CACHE_MS = 60 * 60 * 1000;

let cached: { fetchedAt: number; videos: HighlightVideo[] } | null = null;
let inFlight: Promise<HighlightVideo[]> | null = null;

function xmlText(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  return match ? match[1].trim() : '';
}

function decodeXml(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&amp;/g, '&');
}

function parseFeed(xml: string): HighlightVideo[] {
  const videos: HighlightVideo[] = [];
  const entries = xml.split(/<entry>/).slice(1);
  for (const entry of entries) {
    const videoId = xmlText(entry, 'yt:videoId');
    const title = decodeXml(xmlText(entry, 'title'));
    const publishedAt = xmlText(entry, 'published');
    if (!videoId || !title) continue;
    videos.push({
      videoId,
      title,
      publishedAt,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    });
  }
  return videos;
}

async function fetchVideos(): Promise<HighlightVideo[]> {
  const response = await axios.get<string>(FEED_URL, {
    responseType: 'text',
    timeout: 20000,
    headers: { 'User-Agent': 'Mozilla/5.0 (MAC sports app)' },
  });
  return parseFeed(String(response.data));
}

export async function fetchHighlights(): Promise<HighlightVideo[]> {
  if (cached && Date.now() - cached.fetchedAt < CACHE_MS) {
    return cached.videos;
  }
  if (!inFlight) {
    inFlight = fetchVideos()
      .then((videos) => {
        if (videos.length > 0) {
          cached = { fetchedAt: Date.now(), videos };
        }
        return cached ? cached.videos : videos;
      })
      .catch((error) => {
        console.log('MAC highlights feed failed:', error);
        return cached ? cached.videos : [];
      })
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
}
