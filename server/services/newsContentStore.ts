import type { NewsItem } from "@shared/schema";
import type { ArticlePartialReason, ArticleBlock, FullArticle, NewsContentPolicy } from "@shared/newsArticle";
import { isSafePublisherUrl, publisherHostLabel } from "@shared/newsReader";
import {
  getNewsSourceById,
  type NewsSourceConfig,
} from "@shared/newsSources";
import { getFeedSnapshot, saveFeedSnapshot } from "./feedSnapshotStore";

/**
 * Separate store for article bodies and reader metadata.
 *
 * Card previews stay in the news feed (summary capped at 200 characters).
 * Permitted article blocks and full-text cache live here, keyed separately by
 * URL and saved under `news-content:*` snapshot keys. The feed API never
 * returns this payload.
 */

export interface FeedArticleSeed {
  url: string;
  title: string;
  author?: string;
  publishedAt?: string;
  imageUrl?: string;
  siteName?: string;
  /** Card summary kept separate from the article blocks. */
  summary?: string;
  /** Full content when the feed has it, otherwise the permitted excerpt. */
  blocks: ArticleBlock[];
  /** Description/summary blocks only, used for excerpts and as a fallback. */
  excerptBlocks: ArticleBlock[];
  /** True only when the feed itself carries complete story HTML. */
  feedHasFullText: boolean;
}

interface StoredItemContext {
  item: NewsItem;
  sourceId: string;
}

const sourceSeeds = new Map<string, Map<string, FeedArticleSeed>>();
const seedLookup = new Map<string, { sourceId: string; seed: FeedArticleSeed }>();
const loadedSources = new Set<string>();
const itemLookup = new Map<string, StoredItemContext>();
const overrideCache = new Map<string, FullArticle>();
const loadedOverrides = new Set<string>();

function articleKey(value: string): string {
  const clean = String(value ?? "").trim();
  if (!clean) return "";
  try {
    const parsed = new URL(clean);
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return clean;
  }
}

function hashKey(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function overrideKey(url: string): string {
  return `news-content:article:${hashKey(articleKey(url))}`;
}

function sourceKey(sourceId: string): string {
  return `news-content:source:${sourceId}`;
}

export function effectiveNewsPolicy(config: NewsSourceConfig | undefined): NewsContentPolicy {
  if (!config) return "summary-only";
  // Keep the old global switch as an emergency cap for full-text sources.
  // Normal operation is controlled per source in shared/newsSources.ts.
  if (
    config.policy === "authorized-full" &&
    String(process.env.NEWS_READER_MODE ?? "").trim().toLowerCase() === "summary"
  ) {
    return "feed-excerpt";
  }
  return config.policy;
}

function siteHostFromUrl(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return publisherHostLabel(url);
  }
}

function partialReasonFor(
  config: NewsSourceConfig | undefined,
  policy: NewsContentPolicy,
): ArticlePartialReason {
  if (policy === "awaiting-permission") return "permission";
  if (policy === "summary-only") return "summary";
  if (policy === "feed-excerpt") return "excerpt";
  if (!config) return "summary";
  return "excerpt";
}

function articleFromSeed(sourceId: string, seed: FeedArticleSeed): FullArticle {
  const config = getNewsSourceById(sourceId);
  const policy = effectiveNewsPolicy(config);
  const authorized = policy === "authorized-full" && config?.articleSource === "rss";
  const fullText = authorized && Boolean(config) && seed.feedHasFullText;
  const blocks = fullText
    ? seed.blocks
    : policy === "summary-only"
      ? []
      : seed.excerptBlocks.length > 0
        ? seed.excerptBlocks
        : config?.articleSource === "rss" || config?.articleSource === "sidearm-api" || config?.articleSource === "page"
          ? seed.blocks
          : seed.blocks;
  const contentSource: FullArticle["contentSource"] = fullText
    ? "rss"
    : policy === "summary-only"
      ? "summary"
      : "rss";
  return {
    url: seed.url,
    title: seed.title || config?.name || publisherHostLabel(seed.url),
    siteHost: siteHostFromUrl(seed.url),
    siteName: seed.siteName || config?.name || undefined,
    author: seed.author,
    publishedAt: seed.publishedAt,
    imageUrl: seed.imageUrl,
    blocks,
    summary: seed.summary,
    sourceId,
    sourcePolicy: policy,
    contentSource,
    fullText,
    summaryOnly: !fullText,
    partialReason: fullText ? undefined : partialReasonFor(config, policy),
  };
}

/** Load the saved article content for one source once per process. */
export async function hydrateSourceArticles(sourceId: string): Promise<void> {
  if (!sourceId || loadedSources.has(sourceId)) return;
  loadedSources.add(sourceId);
  const saved = await getFeedSnapshot<FeedArticleSeed[]>(sourceKey(sourceId));
  if (!saved || !Array.isArray(saved.data)) return;
  const map = sourceSeeds.get(sourceId) ?? new Map<string, FeedArticleSeed>();
  for (const seed of saved.data) {
    if (!seed || !isSafePublisherUrl(seed.url) || !seed.title) continue;
    const key = articleKey(seed.url);
    if (!key) continue;
    map.set(key, seed);
    if (!seedLookup.has(key)) seedLookup.set(key, { sourceId, seed });
  }
  sourceSeeds.set(sourceId, map);
}

/** Replace all feed-derived content for one source (school, conference, blog feed). */
export async function replaceFeedArticles(
  sourceId: string,
  seeds: FeedArticleSeed[],
): Promise<void> {
  const previous = sourceSeeds.get(sourceId);
  if (previous) {
    Array.from(previous.keys()).forEach((key) => {
      const current = seedLookup.get(key);
      if (current?.sourceId === sourceId) seedLookup.delete(key);
    });
  }
  const map = new Map<string, FeedArticleSeed>();
  for (const seed of seeds) {
    if (!seed || !isSafePublisherUrl(seed.url) || !seed.title) continue;
    const key = articleKey(seed.url);
    if (!key) continue;
    map.set(key, seed);
    const existing = seedLookup.get(key);
    if (!existing || existing.sourceId === sourceId) {
      seedLookup.set(key, { sourceId, seed });
    }
  }
  sourceSeeds.set(sourceId, map);
  loadedSources.add(sourceId);
  await saveFeedSnapshot(sourceKey(sourceId), Array.from(map.values()), Date.now());
}

/** Add/update feed-derived content for a source without removing other providers. */
export async function registerFeedArticles(
  sourceId: string,
  seeds: FeedArticleSeed[],
): Promise<void> {
  await hydrateSourceArticles(sourceId);
  const map = sourceSeeds.get(sourceId) ?? new Map<string, FeedArticleSeed>();
  for (const seed of seeds) {
    if (!seed || !isSafePublisherUrl(seed.url) || !seed.title) continue;
    const key = articleKey(seed.url);
    if (!key) continue;
    map.set(key, seed);
    const existing = seedLookup.get(key);
    if (!existing || existing.sourceId === sourceId) {
      seedLookup.set(key, { sourceId, seed });
    }
  }
  // Keep the newest stored entries bounded for feeds that merge providers.
  while (map.size > 160) {
    const oldestKey = map.keys().next().value as string | undefined;
    if (!oldestKey) break;
    map.delete(oldestKey);
    if (seedLookup.get(oldestKey)?.sourceId === sourceId) seedLookup.delete(oldestKey);
  }
  sourceSeeds.set(sourceId, map);
  await saveFeedSnapshot(sourceKey(sourceId), Array.from(map.values()), Date.now());
}

/** Remember card items so an article tap can resolve its feed metadata. */
export function rememberNewsItems(sourceId: string, items: NewsItem[]): void {
  for (const item of items) {
    if (!item || !isSafePublisherUrl(item.url)) continue;
    const key = articleKey(item.url);
    if (!key) continue;
    itemLookup.set(key, { item, sourceId });
  }
}

export function findNewsItemContext(url: string): StoredItemContext | null {
  return itemLookup.get(articleKey(url)) ?? null;
}

/** Build the reader payload from feed-derived content and the source policy. */
export function buildFeedArticle(url: string): FullArticle | null {
  const found = seedLookup.get(articleKey(url));
  if (!found) return null;
  const built = articleFromSeed(found.sourceId, found.seed);
  const item = itemLookup.get(articleKey(url))?.item;
  if (item) {
    built.summary = built.summary || item.summary;
    if (!built.imageUrl && item.imageUrl) built.imageUrl = item.imageUrl;
    if (!built.author && item.author) built.author = item.author;
    if (!built.publishedAt && item.publishedAt) built.publishedAt = item.publishedAt;
    if (!built.title && item.title) built.title = item.title;
    if (!built.siteName && item.source) built.siteName = item.source;
  }
  return built;
}

/** Save a complete article or fallback assembled for one URL. */
export async function saveArticleOverride(article: FullArticle): Promise<void> {
  if (!article || !isSafePublisherUrl(article.url)) return;
  const key = articleKey(article.url);
  if (!key) return;
  overrideCache.set(key, article);
  loadedOverrides.add(key);
  await saveFeedSnapshot(overrideKey(article.url), article, Date.now());
}

export async function getArticleOverride(url: string): Promise<FullArticle | null> {
  const key = articleKey(url);
  if (!key) return null;
  if (overrideCache.has(key)) return overrideCache.get(key) ?? null;
  if (loadedOverrides.has(key)) return null;
  loadedOverrides.add(key);
  const saved = await getFeedSnapshot<FullArticle>(overrideKey(url));
  if (!saved?.data || typeof saved.data !== "object") return null;
  overrideCache.set(key, saved.data);
  return saved.data;
}

/** Return an override first, then feed-derived content, without any network. */
export async function getCachedArticle(url: string): Promise<FullArticle | null> {
  const override = await getArticleOverride(url);
  if (override) return override;
  return buildFeedArticle(url);
}

export function clearNewsContentMemory(): void {
  sourceSeeds.clear();
  seedLookup.clear();
  loadedSources.clear();
  itemLookup.clear();
  overrideCache.clear();
  loadedOverrides.clear();
}

export function listFeedArticleSeeds(sourceId: string): FeedArticleSeed[] {
  return Array.from(sourceSeeds.get(sourceId)?.values() ?? []);
}
