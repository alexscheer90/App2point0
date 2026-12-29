import axios from "axios";
import {
  DEFAULT_PODCAST_ID,
  PODCAST_FEEDS,
  isPodcastFeedId,
  type PodcastFeedId,
} from "@shared/podcasts";
import { recordError } from "./errorMonitor";

export { DEFAULT_PODCAST_ID, isPodcastFeedId };
export type { PodcastFeedId };

/**
 * Reads the public RSS feeds for the MAC podcasts. Only the fixed feeds in
 * shared/podcasts.ts can be requested. Each feed is cached for 10 minutes; if
 * a provider fails, the last saved copy is served and marked stale.
 */

const CACHE_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_FEED_BYTES = 5 * 1024 * 1024;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36";

interface CacheEntry {
  at: number;
  data: string;
}

export interface PodcastFeedResult {
  xml: string;
  stale: boolean;
}

const cache = new Map<PodcastFeedId, CacheEntry>();
const inFlight = new Map<PodcastFeedId, Promise<PodcastFeedResult>>();

export function getPodcastFeedUrl(id: string): string | null {
  return isPodcastFeedId(id) ? PODCAST_FEEDS[id] : null;
}

async function fetchFeed(id: PodcastFeedId): Promise<string> {
  const url = PODCAST_FEEDS[id];
  const response = await axios.get<string>(url, {
    headers: { "User-Agent": USER_AGENT },
    timeout: REQUEST_TIMEOUT_MS,
    maxContentLength: MAX_FEED_BYTES,
    maxBodyLength: MAX_FEED_BYTES,
    maxRedirects: 5,
    validateStatus: (status) => status >= 200 && status < 300,
  });
  const xml =
    typeof response.data === "string"
      ? response.data
      : String(response.data ?? "");
  if (!xml.trim()) throw new Error("The podcast feed was empty.");
  return xml;
}

export async function getPodcastFeed(
  id: PodcastFeedId,
): Promise<PodcastFeedResult> {
  const cached = cache.get(id);
  if (cached && Date.now() - cached.at < CACHE_MS) {
    return { xml: cached.data, stale: false };
  }

  const running = inFlight.get(id);
  if (running) return running;

  const task = (async (): Promise<PodcastFeedResult> => {
    try {
      console.log(`Server fetching podcast RSS from: ${PODCAST_FEEDS[id]}`);
      const xml = await fetchFeed(id);
      cache.set(id, { at: Date.now(), data: xml });
      return { xml, stale: false };
    } catch (error) {
      recordError("podcast-rss", error);
      if (cached) return { xml: cached.data, stale: true };
      throw error;
    }
  })();

  inFlight.set(id, task);
  try {
    return await task;
  } finally {
    inFlight.delete(id);
  }
}
