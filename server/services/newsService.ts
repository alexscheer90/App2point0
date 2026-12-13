import type { NewsItem } from "@shared/schema";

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
    rssPaths: ["general", "football", "mbball", "wbball", "baseball", "softball"],
  },
};

const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_ITEMS_PER_SCHOOL = 80;
const REQUEST_TIMEOUT_MS = 10_000;

interface CacheEntry {
  items: NewsItem[];
  fetchedAt: number;
}

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<NewsItem[]>>();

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
  return `${baseUrl}${value.startsWith("/") ? "" : "/"}${value}`;
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  return (await response.json()) as T;
}

async function getText(url: string): Promise<string> {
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
}

function storyToNewsItem(schoolId: string, baseUrl: string, story: SidearmStory): NewsItem | null {
  const title = toPlainText(story.contentTitle || story.title);
  const publishedRaw = story.contentDate || story.date;
  if (!title || !publishedRaw) return null;

  const published = new Date(publishedRaw);
  if (Number.isNaN(published.getTime())) return null;

  const url = absoluteUrl(baseUrl, story.contentUrl);
  if (!url) return null;

  const summary =
    toPlainText(story.teaser) || toPlainText(story.subHeadline) || "Read more from the athletics site.";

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
    sport: story.sportDisplay || story.sport?.title || undefined,
  };
}

function dedupeAndSort(items: NewsItem[]): NewsItem[] {
  const seen = new Set<string>();
  const unique: NewsItem[] = [];
  for (const item of items) {
    const key = item.url || item.id;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  unique.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
  return unique.slice(0, MAX_ITEMS_PER_SCHOOL);
}

async function fetchSidearmSchoolNews(schoolId: string, baseUrl: string): Promise<NewsItem[]> {
  const sports = await getJson<SidearmSport[]>(`${baseUrl}/api/v2/sports`);

  const lists = await mapLimit(sports, 8, async (sport) => {
    try {
      const data = await getJson<{ items?: SidearmStory[] }>(
        `${baseUrl}/api/v2/stories?limit=10&sportId=${sport.id}`,
      );
      return data.items ?? [];
    } catch {
      return [];
    }
  });

  const items = lists
    .flat()
    .map((story) => storyToNewsItem(schoolId, baseUrl, story))
    .filter((item): item is NewsItem => item !== null);

  return dedupeAndSort(items);
}

const RSS_PATH_LABELS: Record<string, string> = {
  general: "General",
  football: "Football",
  mbball: "Men's Basketball",
  wbball: "Women's Basketball",
  baseball: "Baseball",
  softball: "Softball",
};

function parseRssItems(xml: string, schoolId: string, baseUrl: string, sport?: string): NewsItem[] {
  const items: NewsItem[] = [];
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];

  for (const block of blocks) {
    const pick = (tag: string) => {
      const match = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
      return match ? match[1] : "";
    };

    const title = toPlainText(pick("title"));
    const link = absoluteUrl(baseUrl, pick("link"));
    const published = new Date(pick("pubDate"));
    if (!title || !link || Number.isNaN(published.getTime())) continue;

    const summary = toPlainText(pick("description")) || "Read more from the athletics site.";
    const imageMatch = pick("description").match(/<img[^>]+src=["']([^"']+)["']/i);

    items.push({
      id: `${schoolId}-rss-${published.getTime()}-${items.length}`,
      schoolId,
      title,
      summary: summary.length > 200 ? `${summary.slice(0, 197)}...` : summary,
      publishedAt: published.toISOString(),
      url: link,
      imageUrl: imageMatch ? absoluteUrl(baseUrl, imageMatch[1]) : undefined,
      sport,
    });
  }

  return items;
}

async function fetchRssSchoolNews(schoolId: string, site: SchoolSite): Promise<NewsItem[]> {
  const paths = site.rssPaths ?? ["general"];
  const feeds = await mapLimit(paths, 4, async (path) => {
    try {
      const xml = await getText(`${site.baseUrl}/rss?path=${path}`);
      return parseRssItems(xml, schoolId, site.baseUrl, RSS_PATH_LABELS[path] ?? path);
    } catch {
      return [];
    }
  });
  return dedupeAndSort(feeds.flat());
}

export async function fetchSchoolNews(schoolId: string): Promise<NewsItem[]> {
  const site = SCHOOL_SITES[schoolId];
  if (!site) return [];

  const cached = cache.get(schoolId);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) return cached.items;

  const running = inFlight.get(schoolId);
  if (running) return running;

  const promise = (async () => {
    let items: NewsItem[] = [];
    try {
      items = site.rssPaths ? await fetchRssSchoolNews(schoolId, site) : await fetchSidearmSchoolNews(schoolId, site.baseUrl);
    } catch (error) {
      console.error(`News fetch failed for ${schoolId}, falling back to RSS:`, error);
      items = await fetchRssSchoolNews(schoolId, { ...site, rssPaths: site.rssPaths ?? ["general"] }).catch(() => []);
    }

    if (items.length > 0 || !cached) {
      cache.set(schoolId, { items, fetchedAt: Date.now() });
    }
    return items.length > 0 ? items : cached?.items ?? [];
  })().finally(() => inFlight.delete(schoolId));

  inFlight.set(schoolId, promise);
  return promise;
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

function parseByTheBeltFeed(xml: string): NewsItem[] {
  const items: NewsItem[] = [];
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];

  for (const block of blocks) {
    const pick = (tag: string) => pickTag(block, tag);

    const title = toPlainText(pick("title"));
    const url = pick("link").trim();
    const published = new Date(pick("pubDate"));
    if (!title || !url || Number.isNaN(published.getTime())) continue;

    const description = toPlainText(pick("description"));
    const body = toPlainText(pick("content:encoded"));
    const summary = (description.length > 20 ? description : body) || "Read more at By The Belt.";

    const mediaImage = block.match(/<media:content[^>]+url=["']([^"']+)["']/i);
    const inlineImage = pick("content:encoded").match(/<img[^>]+src=["']([^"']+)["']/i);

    items.push({
      id: `bythebelt-${published.getTime()}-${items.length}`,
      schoolId: "bythebelt",
      source: BY_THE_BELT_SOURCE,
      title,
      summary: summary.length > 200 ? `${summary.slice(0, 197)}...` : summary,
      publishedAt: published.toISOString(),
      url,
      imageUrl: mediaImage?.[1] ?? inlineImage?.[1],
    });
  }

  return items.sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
  );
}

/** Every article from By The Belt, newest first. Keeps the last good list. */
export async function fetchByTheBeltNews(): Promise<NewsItem[]> {
  const key = "bythebelt";
  const cached = cache.get(key);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) return cached.items;

  try {
    const xml = await getText(BY_THE_BELT_FEED);
    const items = parseByTheBeltFeed(xml);
    if (items.length > 0) cache.set(key, { items, fetchedAt: Date.now() });
    return items.length > 0 ? items : cached?.items ?? [];
  } catch (error) {
    console.error("By The Belt feed failed:", error);
    return cached?.items ?? [];
  }
}

/** News for one school, for By The Belt, or for everyone sorted newest first. */
export async function fetchNews(schoolId?: string): Promise<NewsItem[]> {
  if (schoolId === "bythebelt") return fetchByTheBeltNews();
  if (schoolId && schoolId !== "all") return fetchSchoolNews(schoolId);

  const lists = await Promise.all([
    ...Object.keys(SCHOOL_SITES).map((id) => fetchSchoolNews(id)),
    fetchByTheBeltNews(),
  ]);
  return lists
    .flat()
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
}

export function clearNewsCache(): void {
  cache.clear();
}
