import axios from "axios";
import {
  DEFAULT_PODCAST_ID,
  PODCAST_FEEDS,
  isPodcastFeedId,
  type PodcastFeedId,
} from "@shared/podcasts";
import { recordError } from "./errorMonitor";
import { getFeedSnapshot, saveFeedSnapshot } from "./feedSnapshotStore";

export { DEFAULT_PODCAST_ID, isPodcastFeedId };
export type { PodcastFeedId };

/**
 * Reads the public RSS feeds for the MAC podcasts. Only the fixed feeds in
 * shared/podcasts.ts can be requested. Each feed is cached for 10 minutes and
 * saved durably so a deployment or outage can still show the last verified
 * episodes. Expired copies are served at once while the provider is checked in
 * the background. Failures back off from 15 seconds to five minutes.
 */

const CACHE_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8_000;
const FOREGROUND_BUDGET_MS = 4500;
const FAILURE_BASE_MS = 15 * 1000;
const FAILURE_MAX_MS = 5 * 60 * 1000;
const MAX_FEED_BYTES = 5 * 1024 * 1024;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36";

interface CacheEntry {
  at: number;
  data: string;
}

interface FailureEntry {
  attempts: number;
  retryAfter: number;
  message: string;
}

export interface PodcastFeedResult {
  xml: string;
  stale: boolean;
  refreshing?: boolean;
  updatedAt?: string | null;
  lastSuccessAt?: string | null;
}

const cache = new Map<PodcastFeedId, CacheEntry>();
const inFlight = new Map<PodcastFeedId, Promise<PodcastFeedResult>>();
const failures = new Map<PodcastFeedId, FailureEntry>();
/** Saved snapshots loaded for this process (cache entries not verified yet). */
const hydrated = new Set<PodcastFeedId>();
const snapshotChecked = new Set<PodcastFeedId>();
const hydratePromises = new Map<PodcastFeedId, Promise<void>>();

export function getPodcastFeedUrl(id: string): string | null {
  return isPodcastFeedId(id) ? PODCAST_FEEDS[id] : null;
}

function iso(value: number | null | undefined): string | null {
  return value ? new Date(value).toISOString() : null;
}

function backoffFor(attempts: number): number {
  return Math.min(FAILURE_BASE_MS * Math.pow(2, Math.max(0, attempts - 1)), FAILURE_MAX_MS);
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

async function hydrate(id: PodcastFeedId): Promise<void> {
  if (cache.has(id) || snapshotChecked.has(id)) return;
  const running = hydratePromises.get(id);
  if (running) return running;
  const task = (async () => {
    try {
      const saved = await getFeedSnapshot<{ xml?: string }>(`podcast:${id}`);
      if (saved && typeof saved.data?.xml === "string" && saved.data.xml.trim()) {
        cache.set(id, { at: saved.fetchedAt, data: saved.data.xml });
        hydrated.add(id);
      }
    } catch {
      // The snapshot is optional; the provider will fill the cache.
    } finally {
      snapshotChecked.add(id);
      hydratePromises.delete(id);
    }
  })();
  hydratePromises.set(id, task);
  return task;
}

function cachedResult(id: PodcastFeedId, cached: CacheEntry, opts: { stale: boolean; refreshing: boolean }): PodcastFeedResult {
  const updatedAt = iso(cached.at);
  return {
    xml: cached.data,
    stale: opts.stale,
    refreshing: opts.refreshing,
    updatedAt,
    lastSuccessAt: updatedAt,
  };
}

async function fetchAndCache(id: PodcastFeedId, cached: CacheEntry | undefined): Promise<PodcastFeedResult> {
  const running = inFlight.get(id);
  if (running) return running;
  const task = (async (): Promise<PodcastFeedResult> => {
    try {
      console.log(`Server fetching podcast RSS from: ${PODCAST_FEEDS[id]}`);
      const xml = await fetchFeed(id);
      const at = Date.now();
      cache.set(id, { at, data: xml });
      hydrated.delete(id);
      failures.delete(id);
      void saveFeedSnapshot(`podcast:${id}`, { xml }, at);
      return {
        xml,
        stale: false,
        refreshing: false,
        updatedAt: iso(at),
        lastSuccessAt: iso(at),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Podcast feed request failed.";
      const attempts = (failures.get(id)?.attempts ?? 0) + 1;
      failures.set(id, {
        attempts,
        retryAfter: Date.now() + backoffFor(attempts),
        message,
      });
      recordError("podcast-rss", error);
      if (cached) {
        return cachedResult(id, cached, { stale: true, refreshing: false });
      }
      throw error;
    }
  })().finally(() => {
    if (inFlight.get(id) === task) inFlight.delete(id);
  });
  inFlight.set(id, task);
  // A caller may stop waiting for the foreground budget while this task keeps
  // running. Attach a handler so a later cold failure cannot be unhandled.
  void task.catch(() => {});
  return task;
}

export async function getPodcastFeed(
  id: PodcastFeedId,
  options: { refresh?: boolean } = {},
): Promise<PodcastFeedResult> {
  await hydrate(id);
  const cached = cache.get(id);
  const now = Date.now();

  if (cached && !options.refresh) {
    const failure = failures.get(id);
    if (failure && now < failure.retryAfter) {
      return cachedResult(id, cached, { stale: true, refreshing: false });
    }
    const fresh = now - cached.at < CACHE_MS && !hydrated.has(id);
    if (fresh) {
      return cachedResult(id, cached, { stale: false, refreshing: false });
    }
    // Saved or expired verified copy: return it immediately and check the
    // provider in the background. A failed check keeps the saved XML.
    if (!failure || now >= failure.retryAfter) {
      void fetchAndCache(id, cached).catch(() => {});
    }
    return cachedResult(id, cached, { stale: hydrated.has(id), refreshing: true });
  }

  if (!options.refresh) {
    const failure = failures.get(id);
    if (failure && now < failure.retryAfter) {
      if (cached) return cachedResult(id, cached, { stale: true, refreshing: false });
      throw new Error(failure.message);
    }
  }

  // No verified copy exists (or a manual refresh was requested). Give the
  // provider at most 4.5 seconds on this foreground request; the in-flight
  // task keeps going and fills the cache for the next request.
  const task = fetchAndCache(id, cached);
  let timer: NodeJS.Timeout | undefined;
  let timedOut = false;
  const result = await Promise.race([
    task.then(
      (value) => ({ ok: true as const, value }),
      (error) => ({ ok: false as const, error }),
    ),
    new Promise<{ ok: false; timeout: true }>((resolve) => {
      timer = setTimeout(() => {
        timedOut = true;
        resolve({ ok: false, timeout: true });
      }, FOREGROUND_BUDGET_MS);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });

  if ("ok" in result && result.ok) return result.value;
  if (timedOut) {
    if (cached) return cachedResult(id, cached, { stale: hydrated.has(id), refreshing: true });
    throw new Error("The podcast feed is still loading. Please try again in a moment.");
  }
  if ("error" in result) {
    if (cached) return cachedResult(id, cached, { stale: true, refreshing: false });
    throw result.error;
  }
  throw new Error("The podcast feed did not answer.");
}
