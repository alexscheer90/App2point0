import * as cheerio from "cheerio";
import type { ArticleBlock, FullArticle, NewsContentPolicy } from "@shared/newsArticle";
import {
  hostMatchesDomain,
  isSafePublisherUrl,
  publisherHostLabel,
} from "@shared/newsReader";
import {
  getNewsSourceById,
  getNewsSourceForUrl,
  type NewsSourceConfig,
} from "@shared/newsSources";
import { isAllowedNewsUrl } from "../lib/urlAllowlist";
import {
  articleBlocksTextLength,
  htmlToArticleBlocks,
  safeImageUrl,
} from "../lib/articleBlocks";
import { fetchNews, findNewsItemByUrl } from "./newsService";
import {
  buildFeedArticle,
  effectiveNewsPolicy,
  getArticleOverride,
  saveArticleOverride,
} from "./newsContentStore";

export type { ArticleBlock, FullArticle } from "@shared/newsArticle";

/**
 * Native reader article resolver.
 *
 * Allowed article content is assembled in this order:
 * 1. A cached complete story for an authorized-full source.
 * 2. Complete text from an authorized source's RSS content:encoded (By The Belt).
 * 3. Complete text from an authorized school's Sidearm story detail API.
 * 4. Complete text from an authorized source page (conference, Western Michigan).
 * 5. The permitted feed excerpt or summary for every other source.
 *
 * Non-authorized publishers are never fetched. When full text is not
 * available, the reader gets the permitted feed content plus source metadata
 * and the app links to the original story.
 */

const REQUEST_TIMEOUT_MS = 12_000;
const PAGE_CACHE_TTL_MS = 30 * 60 * 1000;
const PROVIDER_RETRY_DELAY_MS = 2 * 60 * 1000;
const MIN_PAGE_TEXT_LENGTH = 180;
const MIN_SIDEARM_TEXT_LENGTH = 120;

const BODY_SELECTORS = [
  ".story-page__content__body",
  ".sidearm-story-template-text",
  ".gh-content",
];

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

const fullCache = new Map<string, { article: FullArticle; fetchedAt: number }>();
const inFlight = new Map<string, Promise<FullArticle | null>>();
const providerRetryAfter = new Map<string, number>();

function normalizeHost(host: string): string {
  return host.toLowerCase().replace(/^www\./, "");
}

function cleanText(value: string | null | undefined): string {
  if (!value) return "";
  return value.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function cleanByline(value: string | null | undefined): string {
  let text = cleanText(value);
  if (!text || /^https?:\/\//i.test(text)) return "";
  for (let index = 0; index < 3; index += 1) {
    const next = text
      .replace(/^(?:written\s+by|story\s+by|by|author)\s*:?\s+/i, "")
      .trim();
    if (next === text) break;
    text = next;
  }
  return text.slice(0, 120);
}

function parsePublishedDate(value: string | null | undefined): string | undefined {
  const text = cleanText(value);
  if (!text) return undefined;
  let date: Date;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    date = new Date(`${text}T12:00:00.000Z`);
  } else {
    const dotted = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if (dotted) {
      date = new Date(
        Date.UTC(Number(dotted[3]), Number(dotted[2]) - 1, Number(dotted[1]), 12),
      );
    } else {
      date = new Date(text);
    }
  }
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/** SIDEARM story addresses include the publication date: /news/YYYY/M/D/slug. */
function dateFromNewsUrl(url: string): string | undefined {
  try {
    const match = new URL(url).pathname.match(/\/news\/(\d{4})\/(\d{1,2})\/(\d{1,2})(?:\/|$)/i);
    if (!match) return undefined;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day, 12));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return undefined;
    }
    return date.toISOString();
  } catch {
    return undefined;
  }
}

function metaContent($: cheerio.CheerioAPI, selectors: string[]): string {
  for (const selector of selectors) {
    const node = $(selector).first();
    if (node.length === 0) continue;
    const value = cleanText(
      node.attr("content") ?? node.attr("datetime") ?? node.attr("href") ?? node.text(),
    );
    if (value) return value;
  }
  return "";
}

function readTitle($: cheerio.CheerioAPI): string {
  const og = cleanText($('meta[property="og:title"]').attr("content"));
  if (og) {
    const site = cleanText($('meta[property="og:site_name"]').attr("content"));
    if (site) {
      for (const separator of [" - ", " | ", " \u2013 "]) {
        const suffix = `${separator}${site}`;
        if (og.endsWith(suffix)) return og.slice(0, -suffix.length).trim();
      }
    }
    return og;
  }
  const ghost = cleanText($(".gh-article-title").first().text());
  if (ghost) return ghost;
  const heading = cleanText($("h1").first().text());
  if (heading) return heading;
  return cleanText($("title").text());
}

function nameFromValue(value: unknown): string {
  if (typeof value === "string") return cleanText(value);
  if (Array.isArray(value)) {
    for (const entry of value) {
      const name = nameFromValue(entry);
      if (name) return name;
    }
    return "";
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.name === "string") return cleanText(record.name);
    if (record.name !== undefined) return nameFromValue(record.name);
  }
  return "";
}

function authorFromValue(value: unknown): string {
  if (typeof value === "string") return cleanByline(value);
  if (Array.isArray(value)) {
    return value
      .map((entry) => authorFromValue(entry))
      .filter(Boolean)
      .join(", ");
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return cleanByline(nameFromValue(record.name));
  }
  return "";
}

function imageFromValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    for (const entry of value) {
      const image = imageFromValue(entry);
      if (image) return image;
    }
    return "";
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.url === "string") return record.url;
    if (record.url !== undefined) return imageFromValue(record.url);
    if (typeof record.contentUrl === "string") return record.contentUrl;
  }
  return "";
}

interface ArticleSchemaMeta {
  author?: string;
  datePublished?: string;
  image?: string;
  siteName?: string;
}

/** Read author, date, image and publisher from schema.org JSON-LD blocks. */
function readSchemaMeta($: cheerio.CheerioAPI): ArticleSchemaMeta {
  const found: ArticleSchemaMeta = {};
  const visit = (value: unknown, depth = 0) => {
    if (!value || depth > 6) return;
    if (Array.isArray(value)) {
      for (const entry of value) visit(entry, depth + 1);
      return;
    }
    if (typeof value !== "object") return;
    const record = value as Record<string, unknown>;
    if (!found.datePublished && typeof record.datePublished === "string") {
      found.datePublished = record.datePublished;
    }
    if (!found.author && record.author !== undefined) {
      found.author = authorFromValue(record.author) || undefined;
    }
    if (!found.image && record.image !== undefined) {
      found.image = imageFromValue(record.image) || undefined;
    }
    if (!found.siteName) {
      const publisher = nameFromValue(record.publisher);
      if (publisher) found.siteName = publisher;
    }
    for (const key of ["@graph", "mainEntity", "mainEntityOfPage"]) {
      if (record[key]) visit(record[key], depth + 1);
    }
  };
  $('script[type="application/ld+json"]').each((_index, node) => {
    const raw = $(node).contents().text().trim();
    if (!raw) return;
    try {
      visit(JSON.parse(raw));
    } catch {
      // A malformed schema block is skipped. Other metadata still applies.
    }
  });
  return found;
}

function readArticleMetadata(
  $: cheerio.CheerioAPI,
  pageUrl: string,
): Pick<FullArticle, "author" | "siteName" | "imageUrl" | "publishedAt"> {
  const schema = readSchemaMeta($);
  const config = getNewsSourceForUrl(pageUrl);
  const metaSiteName = metaContent($, [
    'meta[property="og:site_name"]',
    'meta[name="application-name"]',
  ]);
  const metaImage = metaContent($, [
    'meta[property="og:image"]',
    'meta[property="og:image:secure_url"]',
    'meta[name="twitter:image"]',
    'meta[name="twitter:image:src"]',
    'link[rel="image_src"]',
  ]);
  const metaAuthor = metaContent($, [
    'meta[name="author"]',
    'meta[property="article:author"]',
    'meta[name="parsely-author"]',
  ]);
  const domByline = metaContent($, [
    ".story-page__content__byline",
    ".sidearm-story-template-byline",
    ".sidearm-story-template-meta__byline",
    ".sidearm-story-template-author",
    ".gh-article-author-name",
    ".gh-article-author h4 a",
    ".gh-article-author a",
    ".post-author",
    ".article-author",
    "[rel='author']",
    ".byline",
  ]);
  const metaPublished = metaContent($, [
    'meta[property="article:published_time"]',
    'meta[property="og:published_time"]',
    'meta[name="article:published_time"]',
    'meta[name="pubdate"]',
    'meta[name="publish-date"]',
    'meta[name="publish_date"]',
    'meta[name="date"]',
    'meta[itemprop="datePublished"]',
    'meta[name="datePublished"]',
  ]);
  const scopedTime = metaContent($, [
    "time[pubdate][datetime]",
    "time[pubdate]",
    ".sidearm-story-template-date time[datetime]",
    ".sidearm-story-template-date",
    ".story-page__content__date time[datetime]",
    ".story-page__content__date",
    ".story-page__content time[datetime]",
    ".gh-article-meta time[datetime]",
    ".gh-article time[datetime]",
  ]);
  const publishedAt =
    parsePublishedDate(metaPublished) ||
    parsePublishedDate(schema.datePublished) ||
    parsePublishedDate(scopedTime) ||
    dateFromNewsUrl(pageUrl);
  const imageCandidate = metaImage || schema.image;
  const siteName = metaSiteName || schema.siteName || config?.name || undefined;
  let author = schema.author || cleanByline(domByline) || cleanByline(metaAuthor) || undefined;
  // Some sites put the publication name in meta author. Keep the byline line
  // for a person, not a duplicate of the source name.
  if (author && siteName && author.toLowerCase() === siteName.toLowerCase()) author = undefined;
  return {
    author,
    siteName,
    imageUrl: imageCandidate ? safeImageUrl(imageCandidate, pageUrl) : undefined,
    publishedAt,
  };
}

const MAX_ARTICLE_REDIRECTS = 3;

/** Fetch HTML, checking every redirect hop against the same news allowlist. */
async function fetchAllowedHtml(startUrl: string): Promise<{ html: string; finalUrl: string }> {
  let current = startUrl;
  for (let hop = 0; hop <= MAX_ARTICLE_REDIRECTS; hop += 1) {
    if (!isAllowedNewsUrl(current)) {
      throw new Error("Article URL left the allowlist");
    }
    const response = await fetch(current, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location || hop === MAX_ARTICLE_REDIRECTS) {
        throw new Error("Too many article redirects");
      }
      let next: string;
      try {
        next = new URL(location, current).toString();
      } catch {
        throw new Error("Article redirect is not a valid URL");
      }
      if (!isAllowedNewsUrl(next)) {
        throw new Error("Article redirect left the allowlist");
      }
      current = next;
      continue;
    }
    if (!response.ok) {
      throw new Error(`${response.status} for ${current}`);
    }
    return { html: await response.text(), finalUrl: current };
  }
  throw new Error("Too many article redirects");
}

interface ResolvedFullStory {
  title?: string;
  siteName?: string;
  author?: string;
  publishedAt?: string;
  imageUrl?: string;
  blocks: ArticleBlock[];
}

async function fetchSidearmStoryArticle(
  url: string,
  source: NewsSourceConfig,
  contentId: string | null,
  contextTitle?: string,
  contextAuthor?: string,
  contextPublishedAt?: string,
  contextImageUrl?: string,
): Promise<ResolvedFullStory | null> {
  if (!contentId) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (!hostMatchesDomain(parsed.hostname, source.hosts)) return null;

  const apiUrl = `${parsed.origin}/api/v2/stories/${encodeURIComponent(contentId)}`;
  const response = await fetch(apiUrl, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    redirect: "follow",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${response.status} for Sidearm story ${contentId}`);
  const raw = (await response.json()) as any;
  const story = raw && typeof raw === "object" && raw.data && typeof raw.data === "object" ? raw.data : raw;
  const contentHtml = typeof story?.content === "string" ? story.content : "";
  const blocks = htmlToArticleBlocks(contentHtml, url);
  if (articleBlocksTextLength(blocks) < MIN_SIDEARM_TEXT_LENGTH) return null;

  const byline =
    cleanByline(typeof story?.byline === "string" ? story.byline : undefined) ||
    cleanByline(typeof story?.writer === "string" ? story.writer : undefined);
  const image =
    contextImageUrl ||
    safeImageUrl(
      story?.imageSourceFullUrl ||
        story?.primaryImage?.fullUrl ||
        story?.contentImageUrl ||
        story?.imageSource,
      url,
    );
  return {
    title: cleanText(story?.contentTitle || story?.title) || contextTitle || undefined,
    siteName: source.name,
    author: contextAuthor || byline || undefined,
    publishedAt: contextPublishedAt || parsePublishedDate(story?.contentDate || story?.date),
    imageUrl: image,
    blocks,
  };
}

async function fetchAuthorizedPageArticle(
  url: string,
  source: NewsSourceConfig,
  contextTitle?: string,
  contextAuthor?: string,
  contextPublishedAt?: string,
  contextImageUrl?: string,
): Promise<ResolvedFullStory | null> {
  if (!isAllowedNewsUrl(url)) return null;
  const { html, finalUrl } = await fetchAllowedHtml(url);
  const $ = cheerio.load(html);

  for (const selector of BODY_SELECTORS) {
    const nodes = $(selector).toArray();
    if (nodes.length === 0) continue;
    const bodyHtml = nodes.map((node: any) => $(node).html() ?? "").join("\n");
    const blocks = htmlToArticleBlocks(bodyHtml, finalUrl);
    if (articleBlocksTextLength(blocks) < MIN_PAGE_TEXT_LENGTH) continue;
    const meta = readArticleMetadata($, finalUrl);
    return {
      title: contextTitle || readTitle($) || undefined,
      siteName: source.name || meta.siteName,
      author: contextAuthor || meta.author,
      publishedAt: contextPublishedAt || meta.publishedAt,
      imageUrl: contextImageUrl || meta.imageUrl,
      blocks,
    };
  }
  return null;
}

function sidearmContentId(itemId: string | undefined, sourceId: string): string | null {
  if (!itemId) return null;
  const match = itemId.match(new RegExp(`^${sourceId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-(\\d+)$`));
  return match ? match[1] : null;
}

function canTryProvider(key: string): boolean {
  const retryAfter = providerRetryAfter.get(key) ?? 0;
  return Date.now() >= retryAfter;
}

function noteProviderFailure(key: string): void {
  providerRetryAfter.set(key, Date.now() + PROVIDER_RETRY_DELAY_MS);
}

async function resolveFullStory(
  url: string,
  source: NewsSourceConfig,
  context: { item: { id: string; title: string; author?: string; publishedAt?: string; imageUrl?: string } } | null,
): Promise<FullArticle | null> {
  const title = context?.item.title;
  const author = context?.item.author;
  const publishedAt = context?.item.publishedAt;
  const imageUrl = context?.item.imageUrl;

  const build = (resolved: ResolvedFullStory, contentSource: FullArticle["contentSource"]): FullArticle => ({
    url,
    title: resolved.title || title || "News",
    siteHost: publisherHostLabel(url),
    siteName: resolved.siteName || source.name,
    author: resolved.author || author || undefined,
    publishedAt: resolved.publishedAt || publishedAt || undefined,
    imageUrl: resolved.imageUrl || imageUrl || undefined,
    blocks: resolved.blocks,
    summary: undefined,
    sourceId: source.id,
    sourcePolicy: "authorized-full",
    contentSource,
    fullText: true,
    summaryOnly: false,
  });

  if (source.articleSource === "sidearm-api") {
    const apiKey = `sidearm:${url}`;
    if (canTryProvider(apiKey)) {
      try {
        const resolved = await fetchSidearmStoryArticle(
          url,
          source,
          sidearmContentId(context?.item.id, source.id),
          title,
          author,
          publishedAt,
          imageUrl,
        );
        if (resolved) {
          providerRetryAfter.delete(apiKey);
          return build(resolved, "sidearm-api");
        }
      } catch {
        noteProviderFailure(apiKey);
      }
    }
    // Some school stories (or older bookmarked links) do not carry a Sidearm
    // story ID. The publisher page is authorized for these schools, so try it.
    const pageKey = `page:${url}`;
    if (canTryProvider(pageKey)) {
      try {
        const resolved = await fetchAuthorizedPageArticle(
          url,
          source,
          title,
          author,
          publishedAt,
          imageUrl,
        );
        if (resolved) {
          providerRetryAfter.delete(pageKey);
          return build(resolved, "page");
        }
      } catch {
        noteProviderFailure(pageKey);
      }
    }
    return null;
  }

  if (source.articleSource === "page") {
    const pageKey = `page:${url}`;
    if (!canTryProvider(pageKey)) return null;
    try {
      const resolved = await fetchAuthorizedPageArticle(
        url,
        source,
        title,
        author,
        publishedAt,
        imageUrl,
      );
      if (resolved) {
        providerRetryAfter.delete(pageKey);
        return build(resolved, "page");
      }
      return null;
    } catch {
      noteProviderFailure(pageKey);
      return null;
    }
  }

  return null;
}

function mergeContextMetadata(
  article: FullArticle,
  context: { item: { title: string; summary?: string; author?: string; publishedAt?: string; imageUrl?: string; source?: string } } | null,
  config: NewsSourceConfig | undefined,
): FullArticle {
  if (!context) {
    return config
      ? { ...article, sourceId: article.sourceId || config.id, siteName: article.siteName || config.name }
      : article;
  }
  const item = context.item;
  return {
    ...article,
    title: article.title || item.title,
    summary: article.summary || item.summary,
    author: article.author || item.author,
    publishedAt: article.publishedAt || item.publishedAt,
    imageUrl: article.imageUrl || item.imageUrl,
    siteName: article.siteName || config?.name || item.source,
    sourceId: article.sourceId || config?.id,
  };
}

function partialReasonForPolicy(policy: NewsContentPolicy): FullArticle["partialReason"] {
  if (policy === "awaiting-permission") return "permission";
  if (policy === "summary-only") return "summary";
  if (policy === "feed-excerpt") return "excerpt";
  return "unavailable";
}

function buildFallbackArticle(
  url: string,
  config: NewsSourceConfig | undefined,
  policy: NewsContentPolicy,
  context: { item: { title: string; summary?: string; author?: string; publishedAt?: string; imageUrl?: string; source?: string } } | null,
): FullArticle | null {
  if (!context) return null;
  const item = context.item;
  const sourceName = config?.name || item.source || publisherHostLabel(url);
  return {
    url,
    title: item.title || sourceName,
    siteHost: publisherHostLabel(url),
    siteName: sourceName,
    author: item.author,
    publishedAt: item.publishedAt,
    imageUrl: item.imageUrl,
    blocks: [],
    summary: item.summary,
    sourceId: config?.id,
    sourcePolicy: policy,
    contentSource: "summary",
    fullText: false,
    summaryOnly: true,
    partialReason: partialReasonForPolicy(policy),
  };
}

/**
 * Resolve one story for the native reader. Returns null only when there is no
 * usable permitted content or metadata for the URL.
 */
export async function fetchArticle(url: string): Promise<FullArticle | null> {
  if (!isSafePublisherUrl(url)) return null;
  const cleanUrl = url.trim();
  const config = getNewsSourceForUrl(cleanUrl);
  const policy = effectiveNewsPolicy(config);

  const context = await findNewsItemByUrl(cleanUrl);
  const feedArticle = buildFeedArticle(cleanUrl);

  if (policy !== "authorized-full") {
    const permitted = feedArticle
      ? mergeContextMetadata(feedArticle, context, config)
      : null;
    if (config?.id === "google-news") {
      // Google News links are aggregator redirects. The outlet name stays on
      // the card/reader, but the permitted content is only the summary because
      // the aggregator carries no article excerpt.
      const base = permitted ?? buildFallbackArticle(cleanUrl, config, policy, context);
      return base
        ? {
            ...base,
            sourceId: "google-news",
            sourcePolicy: "summary-only",
            contentSource: "summary",
            fullText: false,
            summaryOnly: true,
            blocks: [],
            partialReason: "summary",
            siteName: base.siteName && base.siteName !== config.name ? base.siteName : context?.item.source || base.siteName,
          }
        : null;
    }
    if (permitted) return permitted;
    return buildFallbackArticle(cleanUrl, config, policy, context);
  }

  const source = config ?? (context ? getNewsSourceById(context.sourceId) : undefined);
  if (!source) return buildFallbackArticle(cleanUrl, undefined, policy, context);
  const effectiveSourcePolicy = effectiveNewsPolicy(source);
  if (effectiveSourcePolicy !== "authorized-full") {
    // NEWS_READER_MODE=summary is an emergency cap for full-text sources.
    const permitted = feedArticle
      ? mergeContextMetadata(feedArticle, context, source)
      : null;
    return permitted ?? buildFallbackArticle(cleanUrl, source, effectiveSourcePolicy, context);
  }

  // Complete story already fetched and saved separately from the feed preview.
  const saved = await getArticleOverride(cleanUrl);
  if (saved?.fullText) return mergeContextMetadata(saved, context, source);

  const feedMerged = feedArticle ? mergeContextMetadata(feedArticle, context, source) : null;
  // By The Belt RSS carries full content:encoded; never request the page.
  if (feedMerged?.fullText) return feedMerged;

  const cachedFull = fullCache.get(cleanUrl);
  if (cachedFull && Date.now() - cachedFull.fetchedAt < PAGE_CACHE_TTL_MS) {
    return mergeContextMetadata(cachedFull.article, context, source);
  }

  let running = inFlight.get(cleanUrl);
  if (!running) {
    running = resolveFullStory(cleanUrl, source, context)
      .then(async (full) => {
        if (full) {
          if (fullCache.size > 200) fullCache.clear();
          fullCache.set(cleanUrl, { article: full, fetchedAt: Date.now() });
          await saveArticleOverride(mergeContextMetadata(full, context, source));
        }
        return full;
      })
      .finally(() => inFlight.delete(cleanUrl));
    inFlight.set(cleanUrl, running);
  }

  const full = await running;
  if (full) return mergeContextMetadata(full, context, source);
  if (feedMerged) return feedMerged;
  return buildFallbackArticle(cleanUrl, source, effectiveSourcePolicy, context);
}

export function clearArticleServiceMemory(): void {
  fullCache.clear();
  inFlight.clear();
  providerRetryAfter.clear();
}

/** Warm a source's saved feed items on request paths that need them. */
export function isKnownNewsSourceUrl(url: string): boolean {
  return Boolean(getNewsSourceForUrl(url));
}

export { fetchNews };
