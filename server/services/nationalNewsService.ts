import type { NewsItem } from "@shared/schema";
import {
  NATIONAL_NEWS_GOOGLE_QUERIES,
  NATIONAL_NEWS_MAX_AGE_DAYS,
  NATIONAL_NEWS_MAX_ITEMS,
  NATIONAL_NEWS_OUTLETS,
  NATIONAL_NEWS_SOURCE_ID,
  decodeEntities,
  matchMacStory,
  outletForGoogleSource,
  type NationalNewsOutlet,
} from "@shared/nationalNews";
import { canonicalNewsUrl, compareNewsNewestFirst } from "@shared/newsIdentity";
import { getFeedSnapshot, saveFeedSnapshot } from "./feedSnapshotStore";
import { mergePreservedNewsItems } from "../lib/newsMerge";

/**
 * National media stories about the MAC.
 *
 * The server reads the fixed outlet feeds in shared/nationalNews.ts and a
 * small set of fixed Google News searches. Every story must match a MAC
 * keyword before it is kept. Only the five listed outlets stay in the feed.
 * National stories never join the school news or All News lists.
 */

const CACHE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 12_000;
const SNAPSHOT_KEY = "news:national";
const FAILURE_BASE_MS = 15_000;
const FAILURE_MAX_MS = 5 * 60 * 1000;
const GOOGLE_NEWS_SEARCH = "https://news.google.com/rss/search?q=";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

export type NationalNewsFetcher = (url: string) => Promise<string>;

let testFetcher: NationalNewsFetcher | null = null;

/** Test-only hook. Pass null to use the real network again. */
export function setNationalNewsFetcher(fetcher: NationalNewsFetcher | null): void {
  testFetcher = fetcher;
}

export interface NationalNewsProviderStatus {
  id: string;
  name: string;
  status: "ok" | "failed";
  lastSuccessAt: string | null;
  error?: string;
}

let cache: { items: NewsItem[]; fetchedAt: number } | null = null;
let hydrated = false;
let inFlight: Promise<NewsItem[]> | null = null;
let failure: { attempts: number; retryAfter: number; message: string } | null = null;
let providerStatuses: NationalNewsProviderStatus[] = [];

export function clearNationalNewsCache(): void {
  cache = null;
  hydrated = false;
  failure = null;
  providerStatuses = [];
}

/** Health of each national feed and Google News search from the latest fetch. */
export function getNationalNewsProviderStatus(): NationalNewsProviderStatus[] {
  return providerStatuses.map((provider) => ({ ...provider }));
}

/** True when saved national stories are not verified yet, or the last try failed. */
export function isNationalNewsStale(): boolean {
  return hydrated || Boolean(failure);
}

/** True when a national refresh is running in the background. */
export function isNationalNewsRefreshing(): boolean {
  return Boolean(inFlight);
}

/** Time of the last verified national refresh, when saved stories exist. */
export function getNationalNewsLastSuccessAt(): string | null {
  return cache ? new Date(cache.fetchedAt).toISOString() : null;
}

async function getXml(url: string): Promise<string> {
  if (testFetcher) return testFetcher(url);
  const response = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/rss+xml, application/xml, text/xml, */*",
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  return response.text();
}

function plainText(value: string): string {
  const stripped = decodeEntities(
    String(value ?? "")
      .replace(/<!\[CDATA\[|\]\]>/g, " ")
      .replace(/<[^>]*>/g, " "),
  );
  return stripped.replace(/\s+/g, " ").trim();
}

/** Text between an open and a close tag. No regex, so nothing can mis-escape. */
function pickTag(block: string, tag: string): string {
  const open = block.indexOf(`<${tag}`);
  if (open === -1) return "";
  const openEnd = block.indexOf(">", open);
  if (openEnd === -1) return "";
  const close = block.indexOf(`</${tag}>`, openEnd);
  if (close === -1) return "";
  return block.slice(openEnd + 1, close);
}

function clip(text: string, max = 200): string {
  const clean = text.trim();
  return clean.length > max ? `${clean.slice(0, max - 3)}...` : clean;
}

/** Read and clean a byline from a feed item, when it has one. */
function readAuthor(block: string): string | undefined {
  const raw = plainText(pickTag(block, "dc:creator") || pickTag(block, "author"));
  if (!raw) return undefined;
  let author = raw;
  const emailName = author.match(/^\S+@\S+\s*\((.+)\)$/);
  if (emailName) author = emailName[1].trim();
  for (let index = 0; index < 3; index += 1) {
    const stripped = author.replace(/^(?:by|author|story\s+by)\s*:?\s+/i, "").trim();
    if (stripped === author) break;
    author = stripped;
  }
  return author ? author.slice(0, 120) : undefined;
}

/** True when the story is recent enough for the National Media feed. */
function isRecent(published: Date): boolean {
  const ageMs = Date.now() - published.getTime();
  return ageMs <= NATIONAL_NEWS_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
}

/**
 * Google News sometimes re-lists old ESPN score pages with today's date.
 * Drop a score page whose title names a season older than last year.
 */
function isOldGamePage(title: string): boolean {
  if (!/\b(?:Game Recap|Final Score|Pregame|Game Highlights|Full Highlights)\b/i.test(title)) {
    return false;
  }
  const currentYear = new Date().getFullYear();
  const years = title.match(/\b(?:19|20)\d{2}\b/g) ?? [];
  return years.some((year) => Number(year) < currentYear - 1);
}

function findImage(block: string, description: string): string | undefined {
  const media = block.match(
    /<(?:media:content|media:thumbnail|enclosure)\b[^>]*\burl=["']([^"']+)["']/i,
  );
  if (media && /^https:\/\//i.test(media[1])) return media[1];
  const inline = description.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (inline && /^https:\/\//i.test(inline[1])) return inline[1];
  return undefined;
}

/** Parse one outlet RSS feed and keep only MAC stories. */
export function parseNationalFeed(xml: string, outlet: NationalNewsOutlet): NewsItem[] {
  const items: NewsItem[] = [];
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];

  for (const block of blocks) {
    const title = plainText(pickTag(block, "title"));
    const url = plainText(pickTag(block, "link"));
    const published = new Date(plainText(pickTag(block, "pubDate")));
    if (!title || !url || !/^https?:\/\//i.test(url) || Number.isNaN(published.getTime())) {
      continue;
    }
    if (!isRecent(published)) continue;

    const rawDescription = pickTag(block, "description");
    const description = plainText(rawDescription);
    const match = matchMacStory(title, description);
    if (!match.matched) continue;

    items.push({
      id: `national-${outlet.id}-${published.getTime()}-${items.length}`,
      schoolId: match.schoolId ?? NATIONAL_NEWS_SOURCE_ID,
      source: outlet.name,
      external: true,
      title,
      summary:
        description.length >= 20
          ? clip(description)
          : `National college sports story from ${outlet.name}.`,
      publishedAt: published.toISOString(),
      url,
      author: readAuthor(block),
      imageUrl: findImage(block, rawDescription),
      sport: match.sport,
    });
  }

  return items;
}

/** Parse one Google News search feed. Only listed outlets and MAC stories stay. */
export function parseGoogleNewsFeed(xml: string): NewsItem[] {
  const items: NewsItem[] = [];
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];

  for (const block of blocks) {
    const sourceName = plainText(pickTag(block, "source"));
    const outlet = outletForGoogleSource(sourceName);
    if (!outlet) continue;

    let title = plainText(pickTag(block, "title"));
    const url = plainText(pickTag(block, "link"));
    const published = new Date(plainText(pickTag(block, "pubDate")));
    if (!title || !url || !/^https?:\/\//i.test(url) || Number.isNaN(published.getTime())) {
      continue;
    }
    if (!isRecent(published)) continue;

    // Google News titles end with " - Outlet". The card already names the outlet.
    for (const suffix of [sourceName, outlet.name]) {
      if (suffix && title.toLowerCase().endsWith(` - ${suffix.toLowerCase()}`)) {
        title = title.slice(0, title.length - suffix.length - 3).trim();
      }
    }

    const match = matchMacStory(title);
    if (!match.matched) continue;
    if (isOldGamePage(title)) continue;

    items.push({
      id: `national-${outlet.id}-${published.getTime()}-${items.length}`,
      schoolId: match.schoolId ?? NATIONAL_NEWS_SOURCE_ID,
      source: outlet.name,
      external: true,
      title,
      summary: `National college sports coverage from ${outlet.name}.`,
      publishedAt: published.toISOString(),
      url,
      author: readAuthor(block),
      sport: match.sport,
    });
  }

  return items;
}

function feedKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function dedupeAndSort(items: NewsItem[]): NewsItem[] {
  const seenUrl = new Set<string>();
  const seenTitle = new Set<string>();
  const unique: NewsItem[] = [];
  for (const item of items) {
    const title = feedKey(item.title);
    if (!title) continue;
    if (seenTitle.has(title)) continue;
    const urlKey = canonicalNewsUrl(item.url);
    if (urlKey && seenUrl.has(urlKey)) continue;
    seenTitle.add(title);
    if (urlKey) seenUrl.add(urlKey);
    unique.push(item);
  }
  unique.sort(compareNewsNewestFirst);
  return unique.slice(0, NATIONAL_NEWS_MAX_ITEMS);
}

async function fetchOutletFeed(outlet: NationalNewsOutlet, url: string): Promise<NewsItem[]> {
  const xml = await getXml(url);
  return parseNationalFeed(xml, outlet);
}

async function fetchGoogleQuery(query: string): Promise<NewsItem[]> {
  const xml = await getXml(`${GOOGLE_NEWS_SEARCH}${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`);
  return parseGoogleNewsFeed(xml);
}

interface NationalFeedTask {
  id: string;
  name: string;
  run: Promise<NewsItem[]>;
}

async function fetchAllNationalNews(): Promise<{ items: NewsItem[]; complete: boolean }> {
  const tasks: NationalFeedTask[] = [
    ...NATIONAL_NEWS_OUTLETS.flatMap((outlet) =>
      outlet.feedUrls.map((url, index) => ({
        id:
          outlet.feedUrls.length > 1
            ? `${outlet.id}:rss:${index + 1}`
            : `${outlet.id}:rss`,
        name: outlet.name,
        run: fetchOutletFeed(outlet, url),
      })),
    ),
    ...NATIONAL_NEWS_GOOGLE_QUERIES.map((query, index) => ({
      id: `google:${index + 1}`,
      name: `Google News search ${index + 1}`,
      run: fetchGoogleQuery(query),
    })),
  ];
  const settled = await Promise.allSettled(tasks.map((task) => task.run));
  const now = new Date().toISOString();
  const previousById = new Map(providerStatuses.map((provider) => [provider.id, provider]));
  providerStatuses = tasks.map((task, index) => {
    const result = settled[index];
    const previous = previousById.get(task.id);
    if (result.status === "fulfilled") {
      return { id: task.id, name: task.name, status: "ok", lastSuccessAt: now };
    }
    const reason =
      result.reason instanceof Error ? result.reason.message : "Feed did not answer.";
    return {
      id: task.id,
      name: task.name,
      status: "failed",
      lastSuccessAt: previous?.lastSuccessAt ?? null,
      error: reason.slice(0, 160),
    };
  });

  const lists = settled
    .filter((result): result is PromiseFulfilledResult<NewsItem[]> => result.status === "fulfilled")
    .map((result) => result.value);

  if (lists.length === 0) {
    const first = settled.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    throw new Error(
      first?.reason instanceof Error
        ? first.reason.message
        : "The national media feeds did not answer.",
    );
  }

  return {
    items: dedupeAndSort(lists.flat()),
    complete: settled.every((result) => result.status === "fulfilled"),
  };
}

function backoff(attempts: number): number {
  return Math.min(FAILURE_BASE_MS * Math.pow(2, Math.max(0, attempts - 1)), FAILURE_MAX_MS);
}

function runFetch(): Promise<NewsItem[]> {
  if (inFlight) return inFlight;
  const promise = (async () => {
    try {
      const { items: fresh, complete } = await fetchAllNationalNews();
      const previous = cache?.items ?? [];
      // An empty answer must not erase good stories. A partial failure keeps
      // the stories from the sources that did not answer this time.
      if (fresh.length === 0 && previous.length > 0) {
        throw new Error("The national media feeds returned no stories.");
      }
      const items =
        !complete && previous.length > 0
          ? mergePreservedNewsItems(previous, fresh, NATIONAL_NEWS_MAX_ITEMS)
          : fresh;
      const fetchedAt = Date.now();
      cache = { items, fetchedAt };
      hydrated = false;
      failure = null;
      if (items.length > 0) void saveFeedSnapshot(SNAPSHOT_KEY, items, fetchedAt);
      return items;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "The national media feeds did not answer.";
      const attempts = (failure?.attempts ?? 0) + 1;
      failure = { attempts, retryAfter: Date.now() + backoff(attempts), message };
      console.error("National news fetch failed:", message);
      if (cache) return cache.items;
      throw new Error(message);
    }
  })().finally(() => {
    inFlight = null;
  });
  inFlight = promise;
  return promise;
}

/** National media stories about the MAC, newest first. Keeps the last good list. */
export async function fetchNationalNews(options: { force?: boolean } = {}): Promise<NewsItem[]> {
  if (!cache) {
    const saved = await getFeedSnapshot<NewsItem[]>(SNAPSHOT_KEY);
    if (saved) {
      cache = { items: saved.data, fetchedAt: saved.fetchedAt };
      hydrated = true;
    }
  }

  // Fresh memory cache: return it without touching the network.
  if (
    cache &&
    !options.force &&
    !hydrated &&
    Date.now() - cache.fetchedAt < CACHE_TTL_MS
  ) {
    return cache.items;
  }

  const failureActive = Boolean(failure && Date.now() < failure.retryAfter);
  if (failureActive && !options.force) {
    if (cache) return cache.items;
    throw new Error(failure?.message ?? "The national media feeds did not answer.");
  }

  // Show saved stories at once and refresh in the background. This covers both
  // a saved snapshot from an earlier run and an expired memory cache, so a
  // provider outage never blocks or replaces good stories.
  if (cache && !options.force) {
    if (!inFlight && !failureActive) {
      void runFetch().catch(() => {
        // The failure is remembered and reported by the next request.
      });
    }
    return cache.items;
  }

  // A forced refresh waits for the providers so the background task can see
  // the real result, and a cold start with no saved stories waits for the first
  // answer.
  return runFetch();
}
