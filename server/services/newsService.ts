import type { NewsItem } from "@shared/schema";
import { compareNewsNewestFirst, newsStoryKey } from "@shared/newsIdentity";
import { getFeedSnapshot, saveFeedSnapshot } from "./feedSnapshotStore";
import { recordFeedResult } from "./feedHealth";
import { mergePreservedNewsItems } from "../lib/newsMerge";
import {
  clearNationalNewsCache,
  fetchNationalNews,
  getNationalNewsLastSuccessAt,
  isNationalNewsRefreshing,
  isNationalNewsStale,
} from "./nationalNewsService";

/**
 * News from every MAC athletics site.
 *
 * Each school runs SIDEARM. Its RSS feed only carries one category, and for
 * some schools that category (general) is years out of date. The SIDEARM
 * "stories" API carries every article and tags it with a sport, but it returns
 * at most 10 items per request and ignores paging. So we ask once per sport
 * and merge the answers. That gives every school a dense, current feed.
 */

interface SchoolSite {
  baseUrl: string;
  /** RSS paths for sites that do not answer the stories API (Western Michigan). */
  rssPaths?: string[];
}

const SCHOOL_SITES: Record<string, SchoolSite> = {
  akron: { baseUrl: "https://gozips.com" },
  ballstate: { baseUrl: "https://ballstatesports.com" },
  bowlinggreen: { baseUrl: "https://bgsufalcons.com" },
  buffalo: { baseUrl: "https://ubbulls.com" },
  centralmichigan: { baseUrl: "https://cmuchippewas.com" },
  easternmichigan: { baseUrl: "https://emueagles.com" },
  kentstate: { baseUrl: "https://kentstatesports.com" },
  massachusetts: { baseUrl: "https://umassathletics.com" },
  miamioh: { baseUrl: "https://miamiredhawks.com" },
  ohio: { baseUrl: "https://ohiobobcats.com" },
  toledo: { baseUrl: "https://utrockets.com" },
  westernmichigan: {
    baseUrl: "https://wmubroncos.com",
    // "all" carries every sport, including hockey and soccer, and stays
    // current. The sport paths add depth for the teams fans check most.
    rssPaths: ["all", "general", "football", "mbball", "wbball", "baseball", "softball", "mhockey", "wsoc"],
  },
};

const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_ITEMS_PER_SCHOOL = 80;
const REQUEST_TIMEOUT_MS = 10_000;
// One school gets at most 12 s: 7 s for the first source, then up to 5 s for
// the RSS fallback. The shared deadline cancels either attempt at 12 s.
const NEWS_PRIMARY_TIMEOUT_MS = 7_000;
const NEWS_FALLBACK_TIMEOUT_MS = 5_000;
const NEWS_OVERALL_TIMEOUT_MS = 12_000;
const FAILURE_BASE_MS = 15_000;
const FAILURE_MAX_MS = 5 * 60 * 1000;

interface CacheEntry {
  items: NewsItem[];
  fetchedAt: number;
}

interface FailureEntry {
  attempts: number;
  retryAfter: number;
  message: string;
}

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<NewsItem[]>>();
const failures = new Map<string, FailureEntry>();
/** Keys restored from the saved snapshot and not verified in this process yet. */
const hydratedKeys = new Set<string>();
let byTheBeltInFlight: Promise<NewsItem[]> | null = null;
let conferenceInFlight: Promise<NewsItem[]> | null = null;

function newsBackoff(attempts: number): number {
  return Math.min(FAILURE_BASE_MS * Math.pow(2, Math.max(0, attempts - 1)), FAILURE_MAX_MS);
}

function noteNewsFailure(key: string, message: string): void {
  const attempts = (failures.get(key)?.attempts ?? 0) + 1;
  failures.set(key, {
    attempts,
    retryAfter: Date.now() + newsBackoff(attempts),
    message,
  });
}

function activeFailure(key: string): FailureEntry | null {
  const failure = failures.get(key);
  return failure && Date.now() < failure.retryAfter ? failure : null;
}

/** True when a provider call for this feed is running in the background. */
export function isNewsRefreshing(schoolId?: string): boolean {
  if (schoolId === "national") return isNationalNewsRefreshing();
  if (schoolId === "bythebelt") return Boolean(byTheBeltInFlight);
  if (schoolId === "conference") return Boolean(conferenceInFlight);
  if (schoolId && schoolId !== "all") {
    return inFlight.has(schoolId);
  }
  return inFlight.size > 0 || Boolean(byTheBeltInFlight) || Boolean(conferenceInFlight);
}

/** Time of the last verified provider read, when a saved copy exists. */
export function getNewsLastSuccessAt(schoolId?: string): string | null {
  if (schoolId === "national") return getNationalNewsLastSuccessAt();
  const timestamps: number[] = [];
  if (schoolId && schoolId !== "all") {
    const entry = cache.get(schoolId);
    if (entry) timestamps.push(entry.fetchedAt);
  } else {
    cache.forEach((entry) => timestamps.push(entry.fetchedAt));
  }
  if (timestamps.length === 0) return null;
  return new Date(Math.max(...timestamps)).toISOString();
}

/** True when saved news is not verified yet, or the last try failed. */
export function isNewsStale(schoolId?: string): boolean {
  if (schoolId === "national") return isNationalNewsStale();
  if (schoolId && schoolId !== "all") {
    // A failed try stays visible until a later try succeeds, not only during
    // the short retry backoff.
    return hydratedKeys.has(schoolId) || failures.has(schoolId);
  }
  return hydratedKeys.size > 0 || failures.size > 0;
}

/** Record one news feed attempt for the aggregate news-health entry. */
function recordNewsHealth(ok: boolean, startedAt: number, error?: string): void {
  const healthy = ok && !isNewsStale();
  recordFeedResult("news", "School news feeds", healthy, {
    startedAt,
    error: healthy
      ? undefined
      : error || "One or more news feeds did not answer; cached stories are shown.",
  });
}

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&quot;": '"',
  "&#39;": "'",
  "&#8217;": "\u2019",
  "&#8216;": "\u2018",
  "&#8220;": "\u201c",
  "&#8221;": "\u201d",
  "&#8211;": "\u2013",
  "&#8212;": "\u2014",
  "&nbsp;": " ",
  "&lt;": "<",
  "&gt;": ">",
};

/** Turn a teaser (which often holds links and entities) into plain text. */
function toPlainText(value: string | undefined | null): string {
  if (!value) return "";
  let text = value
    .replace(/<!\[CDATA\[|\]\]>/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  text = text.replace(/&[#a-zA-Z0-9]+;/g, (entity) => ENTITIES[entity] ?? entity);
  return text.replace(/\s+/g, " ").trim();
}

function absoluteUrl(baseUrl: string, value: string | undefined | null): string | undefined {
  if (!value) return undefined;
  if (/^https?:\/\//i.test(value)) return value;
  try {
    const origin = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
    const resolved = new URL(value, origin).toString();
    return /^https?:\/\//i.test(resolved) ? resolved : undefined;
  } catch {
    return undefined;
  }
}

/** Clean a byline from any feed and remove a repeated "by" prefix. */
function cleanAuthor(value: string | undefined | null): string {
  let text = toPlainText(value);
  const emailName = text.match(/^\S+@\S+\s*\((.+)\)$/);
  if (emailName) text = emailName[1].trim();
  for (let index = 0; index < 3; index += 1) {
    const stripped = text.replace(/^(?:by|author|story\s+by)\s*:?\s+/i, "").trim();
    if (stripped === text) break;
    text = stripped;
  }
  return text.slice(0, 120);
}

/** Small stable id suffix for feed items that have no content id. */
function hashText(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function sameHost(a: string, b: string): boolean {
  try {
    const host = (value: string) => new URL(value).hostname.toLowerCase().replace(/^www\./, "");
    return host(a) === host(b);
  } catch {
    return false;
  }
}

function isNewsPath(url: string): boolean {
  try {
    return /^\/news\//i.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

function requestSignal(timeoutMs: number, outerSignal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return outerSignal ? AbortSignal.any([outerSignal, timeoutSignal]) : timeoutSignal;
}

async function getJson<T>(
  url: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
  outerSignal?: AbortSignal,
): Promise<T> {
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: requestSignal(timeoutMs, outerSignal),
  });
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  return (await response.json()) as T;
}

async function getText(
  url: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
  outerSignal?: AbortSignal,
): Promise<string> {
  const response = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/rss+xml, application/xml, text/xml, */*",
    },
    signal: requestSignal(timeoutMs, outerSignal),
  });
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  return response.text();
}

/** Run async work with a small concurrency limit so the school site is not hammered. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  let next = 0;
  const results = new Array<R>(items.length);
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

interface SidearmSport {
  id: number;
  title: string;
  nonSport?: boolean;
}

interface SidearmStory {
  contentId: number | string;
  contentTitle?: string;
  title?: string;
  contentDate?: string;
  date?: string;
  contentUrl?: string;
  teaser?: string;
  subHeadline?: string;
  sportDisplay?: string;
  sport?: { title?: string; nonSport?: boolean };
  imageSourceFullUrl?: string;
  imageSource?: string;
  contentImageUrl?: string;
  byline?: string;
  redirectAbsoluteUrl?: string;
}

/**
 * Stable publication URL for a Sidearm story. Promo stories redirect to
 * tickets, gameday, giving pages or other non-article pages; those are left
 * out so every story in the feed opens in the reader. A same-site /news/
 * redirect is kept as the article address.
 */
function articleUrlForStory(baseUrl: string, story: SidearmStory): string | null {
  const redirectUrl = absoluteUrl(baseUrl, story.redirectAbsoluteUrl);
  if (redirectUrl) {
    return sameHost(baseUrl, redirectUrl) && isNewsPath(redirectUrl) ? redirectUrl : null;
  }
  const contentUrl = absoluteUrl(baseUrl, story.contentUrl);
  if (!contentUrl) return null;
  if (!sameHost(baseUrl, contentUrl) || !isNewsPath(contentUrl)) return null;
  return contentUrl;
}

function storyToNewsItem(schoolId: string, baseUrl: string, story: SidearmStory): NewsItem | null {
  const title = toPlainText(story.contentTitle || story.title);
  const publishedRaw = story.contentDate || story.date;
  if (!title || !publishedRaw) return null;

  const published = new Date(publishedRaw);
  if (Number.isNaN(published.getTime())) return null;

  const url = articleUrlForStory(baseUrl, story);
  if (!url) return null;

  const summary =
    toPlainText(story.teaser) || toPlainText(story.subHeadline) || "Read more from the athletics site.";
  const author = cleanAuthor(story.byline);

  return {
    id: `${schoolId}-${story.contentId}`,
    schoolId,
    title,
    summary: summary.length > 200 ? `${summary.slice(0, 197)}...` : summary,
    publishedAt: published.toISOString(),
    url,
    imageUrl:
      story.imageSourceFullUrl ||
      absoluteUrl(baseUrl, story.imageSource) ||
      absoluteUrl(baseUrl, story.contentImageUrl),
    author: author || undefined,
    sport: story.sportDisplay || story.sport?.title || undefined,
  };
}

/** Turn raw SIDEARM story records into news items. Exported for tests. */
export function parseSidearmStories(
  schoolId: string,
  baseUrl: string,
  stories: SidearmStory[],
): NewsItem[] {
  const items = stories
    .map((story) => storyToNewsItem(schoolId, baseUrl, story))
    .filter((item): item is NewsItem => item !== null);
  return dedupeAndSort(items);
}

function uniqueAndSortNews(items: NewsItem[], limit: number = Number.POSITIVE_INFINITY): NewsItem[] {
  const seen = new Set<string>();
  const unique: NewsItem[] = [];
  for (const item of items) {
    const key = newsStoryKey(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  unique.sort(compareNewsNewestFirst);
  return Number.isFinite(limit) ? unique.slice(0, limit) : unique;
}

function dedupeAndSort(items: NewsItem[]): NewsItem[] {
  return uniqueAndSortNews(items, MAX_ITEMS_PER_SCHOOL);
}

async function fetchSidearmSchoolNews(
  schoolId: string,
  baseUrl: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
  outerSignal?: AbortSignal,
): Promise<{ items: NewsItem[]; complete: boolean }> {
  const sports = await getJson<SidearmSport[]>(
    `${baseUrl}/api/v2/sports`,
    timeoutMs,
    outerSignal,
  );
  let anySucceeded = false;
  let anyFailed = false;

  const lists = await mapLimit(sports, 8, async (sport) => {
    try {
      const data = await getJson<{ items?: SidearmStory[] }>(
        `${baseUrl}/api/v2/stories?limit=10&sportId=${sport.id}`,
        timeoutMs,
        outerSignal,
      );
      anySucceeded = true;
      return data.items ?? [];
    } catch {
      anyFailed = true;
      return [];
    }
  });
  if (sports.length > 0 && !anySucceeded) {
    throw new Error(`News stories did not answer for ${schoolId}.`);
  }

  return {
    items: parseSidearmStories(schoolId, baseUrl, lists.flat()),
    complete: sports.length > 0 && !anyFailed,
  };
}

const RSS_PATH_LABELS: Record<string, string> = {
  general: "General",
  football: "Football",
  mbball: "Men's Basketball",
  wbball: "Women's Basketball",
  baseball: "Baseball",
  softball: "Softball",
  mhockey: "Men's Ice Hockey",
  wsoc: "Women's Soccer",
};

function decodeFeedUrl(value: string): string {
  return value
    .trim()
    .replace(/&amp;/gi, "&")
    .replace(/&#0*38;/g, "&")
    .replace(/&quot;|&#34;/gi, '"');
}

function findFeedImage(block: string, description: string, baseUrl: string): string | undefined {
  const media = block.match(/<(?:media:content|media:thumbnail)\b[^>]*\burl=["']([^"']+)["']/i);
  if (media) return absoluteUrl(baseUrl, decodeFeedUrl(media[1]));
  const enclosure = block.match(/<enclosure\b[^>]*\burl=["']([^"']+)["']/i);
  if (enclosure) {
    const isImageType = /<enclosure\b[^>]*\btype=["']image\//i.test(block);
    const isImageFile = /\.(?:jpe?g|png|webp|gif)(?:\?|$)/i.test(enclosure[1]);
    if (isImageType || isImageFile) return absoluteUrl(baseUrl, decodeFeedUrl(enclosure[1]));
  }
  const inline = description.match(/<img[^>]+src=["']([^"']+)["']/i);
  return inline ? absoluteUrl(baseUrl, decodeFeedUrl(inline[1])) : undefined;
}

/** Parse one school RSS feed. Exported for tests. */
export function parseSchoolRssFeed(
  xml: string,
  schoolId: string,
  baseUrl: string,
  sport?: string,
): NewsItem[] {
  const items: NewsItem[] = [];
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];

  for (const block of blocks) {
    const pick = (tag: string) => {
      const match = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
      return match ? match[1] : "";
    };

    const title = toPlainText(pick("title"));
    const link = absoluteUrl(baseUrl, pick("link").trim());
    const published = new Date(pick("pubDate"));
    if (!title || !link || Number.isNaN(published.getTime())) continue;

    const description = pick("description");
    const summary = toPlainText(description) || "Read more from the athletics site.";
    const category = toPlainText(pick("category"));
    const author = cleanAuthor(pick("dc:creator") || pick("author"));

    items.push({
      id: `${schoolId}-rss-${hashText(link)}`,
      schoolId,
      title,
      summary: summary.length > 200 ? `${summary.slice(0, 197)}...` : summary,
      publishedAt: published.toISOString(),
      url: link,
      imageUrl: findFeedImage(block, description, baseUrl),
      author: author || undefined,
      sport: category || sport,
    });
  }

  return dedupeAndSort(items);
}

async function fetchRssSchoolNews(
  schoolId: string,
  site: SchoolSite,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
  outerSignal?: AbortSignal,
): Promise<{ items: NewsItem[]; complete: boolean }> {
  const paths = site.rssPaths ?? ["general"];
  let anySucceeded = false;
  let anyFailed = false;
  const feeds = await mapLimit(paths, 4, async (path) => {
    try {
      const xml = await getText(`${site.baseUrl}/rss?path=${path}`, timeoutMs, outerSignal);
      anySucceeded = true;
      return parseSchoolRssFeed(xml, schoolId, site.baseUrl, RSS_PATH_LABELS[path]);
    } catch {
      anyFailed = true;
      return [];
    }
  });
  if (paths.length > 0 && !anySucceeded) {
    throw new Error(`RSS feeds did not answer for ${schoolId}.`);
  }
  return {
    items: dedupeAndSort(feeds.flat()),
    complete: paths.length > 0 && !anyFailed,
  };
}

export function clearNewsCache(): void {
  cache.clear();
  failures.clear();
  hydratedKeys.clear();
  clearNationalNewsCache();
}

function runSchoolNewsFetch(
  schoolId: string,
  site: SchoolSite,
  cached: CacheEntry | undefined,
): Promise<NewsItem[]> {
  const running = inFlight.get(schoolId);
  if (running) return running;
  const startedAt = Date.now();
  const promise = (async () => {
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), NEWS_OVERALL_TIMEOUT_MS);
    try {
      let items: NewsItem[];
      let complete = false;
      try {
        const primary = site.rssPaths
          ? await fetchRssSchoolNews(
              schoolId,
              site,
              NEWS_PRIMARY_TIMEOUT_MS,
              controller.signal,
            )
          : await fetchSidearmSchoolNews(
              schoolId,
              site.baseUrl,
              NEWS_PRIMARY_TIMEOUT_MS,
              controller.signal,
            );
        items = primary.items;
        complete = primary.complete;
      } catch (primaryError) {
        // The stories API failed; try the school's RSS feed before giving up.
        try {
          const fallback = await fetchRssSchoolNews(
            schoolId,
            {
              ...site,
              rssPaths: site.rssPaths ?? [
                "general",
                "football",
                "mbball",
                "wbball",
                "baseball",
                "softball",
              ],
            },
            NEWS_FALLBACK_TIMEOUT_MS,
            controller.signal,
          );
          items = fallback.items;
          // The primary source failed, so this answer is degraded. Merge it
          // with the last good list instead of dropping good stories.
          complete = false;
        } catch (fallbackError) {
          const primaryMessage = primaryError instanceof Error ? primaryError.message : "";
          const fallbackMessage = fallbackError instanceof Error ? fallbackError.message : "";
          throw new Error(
            [primaryMessage, fallbackMessage].filter(Boolean).join(" / ") ||
              `News feeds did not answer for ${schoolId}.`,
          );
        }
      }

      // An empty or partial answer must not erase the last good stories.
      if (items.length === 0) {
        throw new Error(`News stories returned no items for ${schoolId}.`);
      }
      if (!complete && cached && cached.items.length > 0) {
        items = mergePreservedNewsItems(cached.items, items, MAX_ITEMS_PER_SCHOOL);
      }

      const fetchedAt = Date.now();
      cache.set(schoolId, { items, fetchedAt });
      failures.delete(schoolId);
      hydratedKeys.delete(schoolId);
      void saveFeedSnapshot(`news:${schoolId}`, items, fetchedAt);
      recordNewsHealth(true, startedAt);
      return items;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : `The news feeds for ${schoolId} did not answer.`;
      noteNewsFailure(schoolId, message);
      console.error(`News fetch failed for ${schoolId}:`, message);
      recordNewsHealth(false, startedAt, message);
      if (cached) return cached.items;
      throw new Error(message);
    } finally {
      clearTimeout(deadline);
    }
  })().finally(() => inFlight.delete(schoolId));
  inFlight.set(schoolId, promise);
  return promise;
}

export async function fetchSchoolNews(
  schoolId: string,
  options: { force?: boolean } = {},
): Promise<NewsItem[]> {
  const site = SCHOOL_SITES[schoolId];
  if (!site) return [];

  if (!cache.has(schoolId)) {
    const saved = await getFeedSnapshot<NewsItem[]>(`news:${schoolId}`);
    if (saved) {
      cache.set(schoolId, { items: saved.data, fetchedAt: saved.fetchedAt });
      hydratedKeys.add(schoolId);
    }
  }
  const cached = cache.get(schoolId);
  if (
    cached &&
    !options.force &&
    !hydratedKeys.has(schoolId) &&
    Date.now() - cached.fetchedAt < CACHE_TTL_MS
  ) {
    return cached.items;
  }

  const failure = !options.force ? activeFailure(schoolId) : null;
  if (failure) {
    if (cached) return cached.items;
    throw new Error(failure.message);
  }

  if (cached && !options.force) {
    // Verified stories are returned immediately. Saved copies from an earlier
    // run are marked stale; expired copies are refreshed in the background.
    // A failed refresh keeps the last good stories on screen.
    if (!inFlight.has(schoolId)) {
      void runSchoolNewsFetch(schoolId, site, cached).catch(() => {
        // The failure is remembered and reported by the next request.
      });
    }
    return cached.items;
  }

  // A forced refresh (background refresh task) waits for the provider so the
  // task can record the real outcome.
  return runSchoolNewsFetch(schoolId, site, cached);
}

/*
 * By The Belt is an independent site that covers MAC sports. Its RSS feed runs
 * on Ghost, so the articles sit in one plain feed.
 */
const BY_THE_BELT_SOURCE = "By The Belt";
const BY_THE_BELT_FEED = "https://www.bythebelt.com/rss/";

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

/** Parse By The Belt's Ghost RSS feed. Exported for tests. */
export function parseByTheBeltFeed(xml: string): NewsItem[] {
  const items: NewsItem[] = [];
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];

  for (const block of blocks) {
    const pick = (tag: string) => pickTag(block, tag);

    const title = toPlainText(pick("title"));
    const url = decodeFeedUrl(pick("link"));
    const published = new Date(pick("pubDate"));
    if (!title || !url || !/^https?:\/\//i.test(url) || Number.isNaN(published.getTime())) continue;

    const description = toPlainText(pick("description"));
    const body = toPlainText(pick("content:encoded"));
    const summary = (description.length > 20 ? description : body) || "Read more at By The Belt.";
    const author = cleanAuthor(pick("dc:creator") || pick("author"));

    const mediaImage =
      block.match(/<(?:media:content|media:thumbnail)\b[^>]*\burl=["']([^"']+)["']/i)?.[1] ??
      block.match(/<enclosure\b[^>]*\burl=["']([^"']+)["']/i)?.[1] ??
      pick("content:encoded").match(/<img[^>]+src=["']([^"']+)["']/i)?.[1];

    items.push({
      id: `bythebelt-${hashText(url)}`,
      schoolId: "bythebelt",
      source: BY_THE_BELT_SOURCE,
      title,
      summary: summary.length > 200 ? `${summary.slice(0, 197)}...` : summary,
      publishedAt: published.toISOString(),
      url,
      imageUrl: mediaImage ? decodeFeedUrl(mediaImage) : undefined,
      author: author || undefined,
    });
  }

  return dedupeAndSort(items);
}

function runByTheBeltFetch(key: string, cached: CacheEntry | undefined): Promise<NewsItem[]> {
  if (byTheBeltInFlight) return byTheBeltInFlight;
  const startedAt = Date.now();
  const promise = (async () => {
    try {
      const xml = await getText(BY_THE_BELT_FEED);
      const items = parseByTheBeltFeed(xml);
      if (items.length === 0) throw new Error("By The Belt returned no stories.");
      const fetchedAt = Date.now();
      cache.set(key, { items, fetchedAt });
      failures.delete(key);
      hydratedKeys.delete(key);
      void saveFeedSnapshot("news:bythebelt", items, fetchedAt);
      recordNewsHealth(true, startedAt);
      return items;
    } catch (error) {
      const message = error instanceof Error ? error.message : "By The Belt did not answer.";
      noteNewsFailure(key, message);
      console.error("By The Belt feed failed:", message);
      recordNewsHealth(false, startedAt, message);
      if (cached) return cached.items;
      throw new Error(message);
    }
  })().finally(() => {
    byTheBeltInFlight = null;
  });
  byTheBeltInFlight = promise;
  return promise;
}

/** Every article from By The Belt, newest first. Keeps the last good list. */
export async function fetchByTheBeltNews(
  options: { force?: boolean } = {},
): Promise<NewsItem[]> {
  const key = "bythebelt";
  if (!cache.has(key)) {
    const saved = await getFeedSnapshot<NewsItem[]>("news:bythebelt");
    if (saved) {
      cache.set(key, { items: saved.data, fetchedAt: saved.fetchedAt });
      hydratedKeys.add(key);
    }
  }
  const cached = cache.get(key);
  if (
    cached &&
    !options.force &&
    !hydratedKeys.has(key) &&
    Date.now() - cached.fetchedAt < CACHE_TTL_MS
  ) {
    return cached.items;
  }

  const failure = !options.force ? activeFailure(key) : null;
  if (failure) {
    if (cached) return cached.items;
    throw new Error(failure.message);
  }

  if (cached && !options.force) {
    // Show the last verified stories at once. Fresh, saved and expired copies
    // all refresh in the background when needed, and a failure never clears
    // the list. The client sees stale/refreshing metadata from the route.
    if (!byTheBeltInFlight) {
      void runByTheBeltFetch(key, cached).catch(() => {
        // The failure is remembered and reported by the next request.
      });
    }
    return cached.items;
  }

  return runByTheBeltFetch(key, cached);
}

/*
 * The Mid-American Conference homepage embeds its own top-story list in the
 * same SIDEARM component JSON that renders the page. Those stories are the
 * conference's official releases and include every sport, including sports
 * the school feeds cover less often.
 */
const CONFERENCE_SOURCE_ID = "conference";
const CONFERENCE_SOURCE = "Mid-American Conference";
const CONFERENCE_HOME = "https://getsomemaction.com/";

interface EmbeddedStory {
  id?: number | string;
  headline?: string;
  title?: string;
  teaser?: string;
  sub_headline?: string;
  byline?: string;
  date?: string;
  url?: string;
  image?: { url?: string; path?: string };
  sport?: { title?: string };
}

/** Read one balanced JSON object that starts at the opening brace. */
function readEmbeddedJson(text: string, start: number): string | null {
  if (text[start] !== "{") return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  let quote = "";
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      quote = char;
      continue;
    }
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return null;
}

/** Parse conference homepage story components. Exported for tests. */
export function parseConferenceHome(html: string): NewsItem[] {
  const stories: EmbeddedStory[] = [];
  const scripts = html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) ?? [];
  for (const script of scripts) {
    if (!script.includes("var component =") || !/"type"\s*:\s*"stories"/.test(script)) continue;
    let cursor = 0;
    while (cursor < script.length) {
      const marker = script.indexOf("var component =", cursor);
      if (marker === -1) break;
      const start = script.indexOf("{", marker + "var component =".length);
      if (start === -1) break;
      const json = readEmbeddedJson(script, start);
      if (!json) break;
      cursor = start + json.length;
      try {
        const component = JSON.parse(json) as { type?: string; data?: EmbeddedStory[] };
        if (component.type === "stories" && Array.isArray(component.data)) {
          stories.push(...component.data);
        }
      } catch {
        // Ignore a component that is not plain JSON.
      }
    }
  }

  const items: NewsItem[] = [];
  for (const story of stories) {
    const title = toPlainText(story.headline || story.title);
    const rawUrl = String(story.url ?? "").trim();
    const dateRaw = String(story.date ?? "").trim();
    if (!title || !rawUrl || !dateRaw) continue;
    const url = absoluteUrl(CONFERENCE_HOME, rawUrl);
    if (!url || !sameHost(CONFERENCE_HOME, url) || !isNewsPath(url)) continue;
    const published = new Date(dateRaw);
    if (Number.isNaN(published.getTime())) continue;

    const summary =
      toPlainText(story.teaser) ||
      toPlainText(story.sub_headline) ||
      "Read more from the Mid-American Conference.";
    const image = story.image?.url || story.image?.path;
    const author = cleanAuthor(story.byline);

    items.push({
      id: `conference-${story.id ?? hashText(url)}`,
      schoolId: CONFERENCE_SOURCE_ID,
      source: CONFERENCE_SOURCE,
      title,
      summary: summary.length > 200 ? `${summary.slice(0, 197)}...` : summary,
      publishedAt: published.toISOString(),
      url,
      imageUrl: image ? absoluteUrl(CONFERENCE_HOME, image) : undefined,
      author: author || undefined,
      sport: story.sport?.title || undefined,
    });
  }
  return dedupeAndSort(items);
}

function runConferenceFetch(key: string, cached: CacheEntry | undefined): Promise<NewsItem[]> {
  if (conferenceInFlight) return conferenceInFlight;
  const startedAt = Date.now();
  const promise = (async () => {
    try {
      const html = await getText(CONFERENCE_HOME);
      const items = parseConferenceHome(html);
      if (items.length === 0) throw new Error("The conference site returned no stories.");
      const fetchedAt = Date.now();
      cache.set(key, { items, fetchedAt });
      failures.delete(key);
      hydratedKeys.delete(key);
      void saveFeedSnapshot("news:conference", items, fetchedAt);
      recordNewsHealth(true, startedAt);
      return items;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "The conference site did not answer.";
      noteNewsFailure(key, message);
      console.error("Conference news fetch failed:", message);
      recordNewsHealth(false, startedAt, message);
      if (cached) return cached.items;
      throw new Error(message);
    }
  })().finally(() => {
    conferenceInFlight = null;
  });
  conferenceInFlight = promise;
  return promise;
}

/** Official Mid-American Conference stories, newest first. */
export async function fetchConferenceNews(
  options: { force?: boolean } = {},
): Promise<NewsItem[]> {
  const key = CONFERENCE_SOURCE_ID;
  if (!cache.has(key)) {
    const saved = await getFeedSnapshot<NewsItem[]>("news:conference");
    if (saved) {
      cache.set(key, { items: saved.data, fetchedAt: saved.fetchedAt });
      hydratedKeys.add(key);
    }
  }
  const cached = cache.get(key);
  if (
    cached &&
    !options.force &&
    !hydratedKeys.has(key) &&
    Date.now() - cached.fetchedAt < CACHE_TTL_MS
  ) {
    return cached.items;
  }

  const failure = !options.force ? activeFailure(key) : null;
  if (failure) {
    if (cached) return cached.items;
    throw new Error(failure.message);
  }

  if (cached && !options.force) {
    if (!conferenceInFlight) {
      void runConferenceFetch(key, cached).catch(() => {
        // The failure is remembered and reported by the next request.
      });
    }
    return cached.items;
  }

  return runConferenceFetch(key, cached);
}

/**
 * News for one school, for the conference, for By The Belt, for National
 * Media, or for everyone sorted newest first. National Media stays out of the
 * school and All News lists, so it only loads when the reader picks it.
 */
export async function fetchNews(
  schoolId?: string,
  options: { force?: boolean } = {},
): Promise<NewsItem[]> {
  if (schoolId === "bythebelt") return fetchByTheBeltNews(options);
  if (schoolId === "conference") return fetchConferenceNews(options);
  if (schoolId === "national") return fetchNationalNews(options);
  if (schoolId && schoolId !== "all") return fetchSchoolNews(schoolId, options);

  const settled = await Promise.allSettled([
    ...Object.keys(SCHOOL_SITES).map((id) => fetchSchoolNews(id, options)),
    fetchByTheBeltNews(options),
    fetchConferenceNews(options),
  ]);
  const lists = settled
    .filter((result): result is PromiseFulfilledResult<NewsItem[]> => result.status === "fulfilled")
    .map((result) => result.value);
  if (lists.length === 0 && settled.length > 0) {
    const first = settled.find((result): result is PromiseRejectedResult => result.status === "rejected");
    throw new Error(
      first?.reason instanceof Error ? first.reason.message : "The news feeds did not answer.",
    );
  }
  return uniqueAndSortNews(lists.flat());
}
