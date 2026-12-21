import * as cheerio from "cheerio";
import { XMLParser } from "fast-xml-parser";
import {
  FAN_BLOG_SOURCES,
  FAN_BLOG_SOURCE_CONFIGS,
  type FanBlogBlock,
  type FanBlogFeedResponse,
  type FanBlogPost,
  type FanBlogPostSummary,
  type FanBlogSourceConfig,
} from "@shared/fanBlogs";

/**
 * Fan blogs from outside sites. Only the feeds listed in the shared source
 * config are read, and every post links back to the blog that wrote it.
 */

const CACHE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 12_000;
const MAX_FEED_BYTES = 2 * 1024 * 1024;
const MAX_POSTS_PER_SOURCE = 6;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  isArray: (name) => name === "item",
});

interface SourceCache {
  fetchedAt: number;
  posts: FanBlogPost[];
}

interface SourceLoad {
  posts: FanBlogPost[];
  stale: boolean;
  unavailable: boolean;
}

const sourceCache = new Map<string, SourceCache>();
const inFlight = new Map<string, Promise<SourceLoad>>();

function cleanText(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .replace(/\u00a0/g, " ")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeTitle(value: string): string {
  return cleanText(value).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** True when host is an allowed domain or a subdomain of one. */
function hostMatches(host: string, allowed: string): boolean {
  const normalizedHost = host.toLowerCase().replace(/^www\./, "");
  const normalizedAllowed = allowed.toLowerCase().replace(/^www\./, "").replace(/^\.+/, "");
  return normalizedHost === normalizedAllowed || normalizedHost.endsWith(`.${normalizedAllowed}`);
}

const PROMO_TEXT =
  /^(thanks for reading\b.*\bsubstack!?|subscribe for free to receive new posts|share|subscribe|leave a comment|read more|sign in|sign up|listen)\b/i;

function isPromoText(text: string): boolean {
  return PROMO_TEXT.test(text);
}

function allowedImage(src: string | undefined, source: FanBlogSourceConfig): string | undefined {
  if (!src) return undefined;
  const value = src.trim();
  if (!/^https?:\/\//i.test(value)) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return undefined;
    const host = url.hostname.toLowerCase();
    if (!source.imageHosts.some((allowed) => hostMatches(host, allowed))) return undefined;
    // Medium puts a view counter pixel in each feed post. It is not an image.
    if (url.pathname.startsWith("/_/")) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

function articleLink(link: string, source: FanBlogSourceConfig): string | undefined {
  if (!link) return undefined;
  try {
    const url = new URL(link);
    if (url.protocol !== "https:") return undefined;
    const host = url.hostname.toLowerCase();
    if (!source.articleHosts.some((allowed) => hostMatches(host, allowed))) return undefined;
    // Drop RSS tracking parameters such as "?source=rss-...".
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return undefined;
  }
}

function slugFromLink(link: string, fallback: string): string {
  try {
    const url = new URL(link);
    const parts = url.pathname.split("/").filter(Boolean);
    const last = parts[parts.length - 1] ?? "";
    const decoded = decodeURIComponent(last);
    const slug = decoded
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    if (slug) return slug;
  } catch {
    // Use the fallback below.
  }
  const slug = fallback
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || `post-${Date.now()}`;
}

/**
 * Turn a feed post's HTML into simple blocks. Only text and images from the
 * post are copied. Forms, scripts, buttons and Substack's subscribe footer are
 * left out so the reader shows the story, not page controls.
 */
function htmlToBlocks(html: string, title: string, source: FanBlogSourceConfig): FanBlogBlock[] {
  const $ = cheerio.load(`<div id="fan-blog-root">${html}</div>`);
  const root = $("#fan-blog-root");

  root
    .find(
      "script, style, noscript, iframe, video, audio, svg, form, button, input, textarea, select, " +
        '[class*="subscription"], [class*="subscribe"], [class*="paywall"], [data-component-name*="Subscribe"]',
    )
    .remove();

  const blocks: FanBlogBlock[] = [];
  const titleKey = normalizeTitle(title);

  const pushParagraph = (value: string | null | undefined) => {
    const text = cleanText(value);
    if (!text || isPromoText(text)) return;
    blocks.push({ type: "paragraph", text });
  };

  const visit = (node: any) => {
    if (!node) return;
    if (node.type === "text") {
      pushParagraph(node.data ?? "");
      return;
    }
    if (node.type !== "tag") return;

    const tag = String(node.name ?? "").toLowerCase();
    const $node = $(node);

    if (tag === "figure") {
      const image = $node.find("img").first();
      const src = allowedImage(
        image.attr("src") ?? image.attr("data-src") ?? image.attr("data-lazy-src"),
        source,
      );
      const caption = cleanText($node.find("figcaption").first().text());
      if (src) {
        const alt = cleanText(image.attr("alt"));
        const block: FanBlogBlock = { type: "image", src };
        if (alt) block.alt = alt;
        else if (caption) block.alt = caption;
        if (caption) block.caption = caption;
        blocks.push(block);
      }
      return;
    }

    if (tag === "img") {
      const src = allowedImage(
        $node.attr("src") ?? $node.attr("data-src") ?? $node.attr("data-lazy-src"),
        source,
      );
      if (src) {
        const alt = cleanText($node.attr("alt"));
        blocks.push(alt ? { type: "image", src, alt } : { type: "image", src });
      }
      return;
    }

    if (/^h[1-4]$/.test(tag)) {
      const text = cleanText($node.text());
      if (text && !isPromoText(text) && normalizeTitle(text) !== titleKey) {
        blocks.push({ type: "heading", text });
      }
      return;
    }

    if (tag === "p") {
      pushParagraph($node.text());
      return;
    }

    if (tag === "ul" || tag === "ol") {
      const items = $node
        .children("li")
        .map((_index, child) => cleanText($(child).text()))
        .get()
        .filter((item) => item && !isPromoText(item));
      if (items.length > 0) blocks.push({ type: "list", items });
      return;
    }

    if (tag === "blockquote") {
      const text = cleanText($node.text());
      if (text && !isPromoText(text)) blocks.push({ type: "quote", text });
      return;
    }

    if (tag === "br" || tag === "hr" || tag === "figcaption") return;

    $node.contents().each((_index, child) => visit(child));
  };

  root.contents().each((_index, child) => visit(child));

  // The same paragraph can appear twice in a row in some feeds. Keep one copy.
  const deduped: FanBlogBlock[] = [];
  for (const block of blocks) {
    const previous = deduped[deduped.length - 1];
    if (
      block.type === "paragraph" &&
      previous?.type === "paragraph" &&
      previous.text === block.text
    ) {
      continue;
    }
    if (
      block.type === "image" &&
      previous?.type === "image" &&
      previous.src === block.src
    ) {
      continue;
    }
    deduped.push(block);
  }

  return deduped;
}

function blocksText(blocks: FanBlogBlock[]): string {
  return blocks
    .map((block) => {
      if (block.type === "paragraph" || block.type === "heading" || block.type === "quote") {
        return block.text;
      }
      if (block.type === "list") return block.items.join(" ");
      return "";
    })
    .filter(Boolean)
    .join(" ");
}

function excerptFromBlocks(blocks: FanBlogBlock[]): string {
  const first = blocks.find(
    (block): block is Extract<FanBlogBlock, { type: "paragraph" }> => block.type === "paragraph",
  );
  const text = cleanText(first?.text ?? blocksText(blocks));
  if (text.length <= 180) return text;
  return `${text.slice(0, 177).replace(/\s+\S*$/, "")}…`;
}

function readMinutes(blocks: FanBlogBlock[]): number {
  const words = blocksText(blocks).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

function parseFeed(xml: string, source: FanBlogSourceConfig): FanBlogPost[] {
  const parsed = xmlParser.parse(xml) as {
    rss?: { channel?: { item?: Record<string, unknown>[] } };
  };
  const items = parsed.rss?.channel?.item ?? [];
  const posts: FanBlogPost[] = [];
  const usedSlugs = new Set<string>();

  for (const item of items) {
    if (posts.length >= MAX_POSTS_PER_SOURCE) break;

    const rawTitle = item.title;
    const title = cleanText(typeof rawTitle === "string" ? rawTitle : "");
    if (!title) continue;

    const rawLink = typeof item.link === "string" ? item.link : "";
    const url = articleLink(rawLink, source);
    if (!url) continue;

    const rawDate = typeof item.pubDate === "string" ? item.pubDate : "";
    const date = new Date(rawDate);
    if (Number.isNaN(date.getTime())) continue;

    const rawContent =
      typeof item["content:encoded"] === "string"
        ? item["content:encoded"]
        : typeof item.description === "string"
          ? item.description
          : "";
    const rawAuthor = typeof item["dc:creator"] === "string" ? item["dc:creator"] : "";
    const author = cleanText(rawAuthor) || source.name;

    const blocks = htmlToBlocks(rawContent, title, source);
    if (blocks.length === 0) continue;
    if (/^coming soon$/i.test(title)) continue;

    let slug = slugFromLink(url, title);
    if (usedSlugs.has(slug)) {
      let suffix = 2;
      while (usedSlugs.has(`${slug}-${suffix}`)) suffix += 1;
      slug = `${slug}-${suffix}`;
    }
    usedSlugs.add(slug);

    posts.push({
      id: `${source.id}/${slug}`,
      slug,
      sourceId: source.id,
      sourceName: source.name,
      schoolId: source.schoolId,
      schoolLabel: source.schoolLabel,
      platform: source.platform,
      title,
      excerpt: excerptFromBlocks(blocks),
      url,
      author,
      publishedAt: date.toISOString(),
      readMinutes: readMinutes(blocks),
      blocks,
    });
  }

  return posts;
}

/** Read a response body and stop if it grows past the limit. */
async function readTextWithLimit(response: Response, source: FanBlogSourceConfig): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    if (text.length > MAX_FEED_BYTES) throw new Error(`${source.name} feed is too large`);
    return text;
  }

  const decoder = new TextDecoder();
  let totalBytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_FEED_BYTES) {
        await reader.cancel();
        throw new Error(`${source.name} feed is too large`);
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } catch (error) {
    try {
      await reader.cancel();
    } catch {
      // The stream is already closed.
    }
    throw error;
  }
}

async function fetchSourcePosts(source: FanBlogSourceConfig): Promise<FanBlogPost[]> {
  const response = await fetch(source.feedUrl, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/rss+xml, application/xml, text/xml, */*",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`${source.name} feed answered ${response.status}`);
  }

  const feedHost = new URL(source.feedUrl).hostname;
  const finalHost = new URL(response.url).hostname;
  if (!hostMatches(finalHost, feedHost)) {
    throw new Error(`${source.name} feed redirected to an unknown site`);
  }

  const declaredLength = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_FEED_BYTES) {
    throw new Error(`${source.name} feed is too large`);
  }
  const xml = await readTextWithLimit(response, source);
  if (!xml.trim()) throw new Error(`${source.name} feed is empty`);

  const posts = parseFeed(xml, source);
  if (posts.length === 0) throw new Error(`${source.name} feed has no readable posts`);
  return posts;
}

async function loadSource(source: FanBlogSourceConfig): Promise<SourceLoad> {
  if (!source.feedUrl) {
    return { posts: [], stale: false, unavailable: true };
  }
  const cached = sourceCache.get(source.id);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return { posts: cached.posts, stale: false, unavailable: false };
  }

  const pending = inFlight.get(source.id);
  if (pending) return pending;

  const task = (async (): Promise<SourceLoad> => {
    try {
      const posts = await fetchSourcePosts(source);
      sourceCache.set(source.id, { fetchedAt: Date.now(), posts });
      return { posts, stale: false, unavailable: false };
    } catch (error) {
      console.error(`Fan blog feed failed (${source.id}):`, error);
      if (cached) return { posts: cached.posts, stale: true, unavailable: false };
      return { posts: [], stale: false, unavailable: true };
    } finally {
      inFlight.delete(source.id);
    }
  })();

  inFlight.set(source.id, task);
  return task;
}

function toSummary(post: FanBlogPost): FanBlogPostSummary {
  const { blocks: _blocks, ...summary } = post;
  return summary;
}

export async function getFanBlogsFeed(): Promise<FanBlogFeedResponse> {
  const results = await Promise.all(
    FAN_BLOG_SOURCE_CONFIGS.map(async (source) => ({ source, result: await loadSource(source) })),
  );

  const posts = results
    .flatMap(({ result }) => result.posts)
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .map(toSummary);

  return {
    sources: FAN_BLOG_SOURCES,
    posts,
    stale: results.some(({ result }) => result.stale),
    unavailableSources: results
      .filter(({ result }) => result.unavailable)
      .map(({ source }) => source.name),
  };
}

export async function getFanBlogPost(sourceId: string, slug: string): Promise<FanBlogPost | null> {
  const source = FAN_BLOG_SOURCE_CONFIGS.find((item) => item.id === sourceId);
  if (!source) return null;
  const { posts } = await loadSource(source);
  return posts.find((post) => post.slug === slug) ?? null;
}
