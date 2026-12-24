import axios from 'axios';
import { getFeedSnapshot, saveFeedSnapshot } from './feedSnapshotStore';
import { recordFeedResult } from './feedHealth';

/**
 * The MAC's own highlight videos, read from the conference's YouTube channel
 * ("Get Some MACtion", UCpiOTTxIB7VvB4N4LIYMhVw). The channel's public RSS
 * feed lists the newest uploads with their titles, dates and thumbnails, so
 * the app shows the real videos the conference posts - nothing is invented.
 * The feed is cached for an hour; a failed read returns the last good list
 * marked stale, and a cold failure is an error (never a misleading empty 200).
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
const REQUEST_TIMEOUT_MS = 8_000;
const FAILURE_BASE_MS = 15_000;
const FAILURE_MAX_MS = 5 * 60 * 1000;

interface FailureEntry {
  attempts: number;
  retryAfter: number;
  message: string;
}

export interface HighlightsSnapshot {
  videos: HighlightVideo[];
  stale: boolean;
  unavailable: boolean;
  error?: string;
  /** Time of the last successful provider read, never the time of a failure. */
  updatedAt: string | null;
  lastSuccessAt: string | null;
  retryAfterSeconds?: number;
  /** True when this request tried the provider (for feed health). */
  attempted: boolean;
}

let cached: { fetchedAt: number; videos: HighlightVideo[] } | null = null;
/** True when the cache came from the saved snapshot and has not been verified since this start. */
let hydratedStale = false;
let failure: FailureEntry | null = null;
let inFlight: Promise<void> | null = null;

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
    timeout: REQUEST_TIMEOUT_MS,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: { 'User-Agent': 'Mozilla/5.0 (MAC sports app)' },
  });
  const videos = parseFeed(String(response.data));
  if (videos.length === 0) throw new Error('The MAC highlights feed returned no videos.');
  return videos;
}

/** One shared provider refresh; success clears the hydrated stale mark. */
function refreshInFlight(): Promise<void> {
  const startedAt = Date.now();
  return (async () => {
    try {
      const videos = await fetchVideos();
      const fetchedAt = Date.now();
      cached = { fetchedAt, videos };
      hydratedStale = false;
      failure = null;
      void saveFeedSnapshot("highlights", videos, fetchedAt);
      recordFeedResult("highlights", "MAC highlights", true, { startedAt });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'The MAC highlights feed did not answer.';
      const attempts = (failure?.attempts ?? 0) + 1;
      const delay = Math.min(
        FAILURE_BASE_MS * Math.pow(2, Math.max(0, attempts - 1)),
        FAILURE_MAX_MS,
      );
      failure = { attempts, retryAfter: Date.now() + delay, message };
      console.error('MAC highlights feed failed:', message);
      recordFeedResult("highlights", "MAC highlights", false, { startedAt, error: message });
    } finally {
      inFlight = null;
    }
  })();
}

function iso(value: number | null | undefined): string | null {
  return value ? new Date(value).toISOString() : null;
}

function failureSnapshot(): HighlightsSnapshot {
  const now = Date.now();
  const lastSuccessAt = iso(cached?.fetchedAt);
  const retryAfterMs = failure ? failure.retryAfter - now : 0;
  return {
    videos: cached?.videos ?? [],
    stale: true,
    unavailable: true,
    error: failure?.message ?? 'The MAC highlights feed did not answer.',
    updatedAt: lastSuccessAt,
    lastSuccessAt,
    ...(retryAfterMs > 0 ? { retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) } : {}),
    attempted: false,
  };
}

/**
 * Newest MAC videos. One provider call at a time; failures back off from 15 s
 * to 5 min. A saved list is served as stale during an outage.
 */
export async function getHighlightsSnapshot(
  options: { refresh?: boolean } = {},
): Promise<HighlightsSnapshot> {
  // First launch after a restart: use the last verified list if the provider
  // does not answer.
  if (!cached) {
    const saved = await getFeedSnapshot<HighlightVideo[]>("highlights");
    if (saved) {
      cached = { fetchedAt: saved.fetchedAt, videos: saved.data };
      hydratedStale = true;
    }
  }
  const now = Date.now();
  if (!options.refresh && cached && now - cached.fetchedAt < CACHE_MS) {
    const lastSuccessAt = iso(cached.fetchedAt);
    if (!hydratedStale) {
      return {
        videos: cached.videos,
        stale: false,
        unavailable: false,
        updatedAt: lastSuccessAt,
        lastSuccessAt,
        attempted: false,
      };
    }
    // Saved list from an earlier run: show it at once, marked stale, and
    // verify it in the background. If the verification already failed, report
    // that saved failure (with its retry delay) instead.
    if (failure && now < failure.retryAfter) return failureSnapshot();
    if (!failure && !inFlight) {
      inFlight = refreshInFlight();
      void inFlight;
    }
    return {
      videos: cached.videos,
      stale: true,
      unavailable: false,
      updatedAt: lastSuccessAt,
      lastSuccessAt,
      attempted: false,
    };
  }
  if (!options.refresh && failure && now < failure.retryAfter) {
    return failureSnapshot();
  }

  if (!inFlight) inFlight = refreshInFlight();
  await inFlight;

  if (failure) return { ...failureSnapshot(), attempted: true };
  const lastSuccessAt = iso(cached?.fetchedAt);
  return {
    videos: cached?.videos ?? [],
    stale: false,
    unavailable: false,
    updatedAt: lastSuccessAt,
    lastSuccessAt,
    attempted: true,
  };
}

/** Kept for callers that only need the list. */
export async function fetchHighlights(): Promise<HighlightVideo[]> {
  return (await getHighlightsSnapshot()).videos;
}
