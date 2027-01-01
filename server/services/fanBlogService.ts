import fs from "node:fs";
import * as cheerio from "cheerio";
import { XMLParser } from "fast-xml-parser";
import { dbAll, dbExec, dbGet, dbTransaction, getDatabaseGeneration } from "../lib/sqliteDb";
import {
  FAN_BLOG_SOURCES,
  FAN_BLOG_SOURCE_CONFIGS,
  type FanBlogBlock,
  type FanBlogFeedResponse,
  type FanBlogPost,
  type FanBlogPostSummary,
  type FanBlogSourceConfig,
  type FanBlogSourceState,
  type FanBlogSourceStatus,
} from "@shared/fanBlogs";

/**
 * Fan blogs from outside sites. Only the feeds listed in the shared source
 * config are read, and every post links back to the blog that wrote it.
 *
 * Posts come only from the public RSS feeds: the app does not scrape article
 * pages. Each post is cut to a short preview (about the first 1200 words of
 * the feed copy). Every post seen in a feed is also saved in the durable store
 * with its original address, so a shared link still opens after the post
 * rotates out of the feed.
 */

const CACHE_TTL_MS = 10 * 60 * 1000;
const FAILURE_RETRY_MS = 60 * 1000;
const REQUEST_TIMEOUT_MS = 12_000;
const MAX_FEED_BYTES = 2 * 1024 * 1024;
const MAX_POSTS_PER_SOURCE = 6;
/** The in-app reader shows a preview, not a full copy of the post. */
const MAX_PREVIEW_WORDS = 1200;
const MAX_ARCHIVED_PER_SOURCE = 200;
const ARCHIVE_RETENTION_MS = 365 * 24 * 60 * 60 * 1000;
const MAX_MEMORY_ARCHIVE = 400;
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

interface SourceState {
  lastSuccessAt: string | null;
  lastError?: string;
  lastErrorAt?: number;
}

interface SourceLoad {
  posts: FanBlogPost[];
  state: FanBlogSourceState;
  lastSuccessAt: string | null;
  message?: string;
}

interface ArchivedSourcePost {
  post: FanBlogPost;
  savedAt: string;
}

type FeedFetcher = (input: string, init?: RequestInit) => Promise<Response>;
const defaultFetcher: FeedFetcher = (input, init) => fetch(input, init);

const sourceCache = new Map<string, SourceCache>();
const sourceState = new Map<string, SourceState>();
const inFlight = new Map<string, Promise<SourceLoad>>();
let loadGeneration = 0;
let feedFetcher: FeedFetcher = defaultFetcher;

// Saved posts stay in memory only when the durable store is not available.
const memoryArchive = new Map<string, { post: FanBlogPost; savedAt: number }>();

let archiveSchemaPromise: Promise<void> | null = null;
let archiveSchemaGeneration = -1;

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
  /^(thanks for reading\b|subscribe for free to receive new posts\b|share\b|subscribe\b|leave a comment\b|read more\b|sign in\b|sign up\b|listen\b)/i;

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

function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/** Keep a preview of the feed copy: the first blocks up to the word limit. */
function trimPreview(blocks: FanBlogBlock[], maxWords = MAX_PREVIEW_WORDS): FanBlogBlock[] {
  const kept: FanBlogBlock[] = [];
  let words = 0;
  for (const block of blocks) {
    if (block.type === "image") {
      kept.push(block);
      continue;
    }
    const text =
      block.type === "list" ? block.items.join(" ") : block.text;
    const blockWords = countWords(text);
    if (words + blockWords <= maxWords) {
      kept.push(block);
      words += blockWords;
      continue;
    }
    const remaining = maxWords - words;
    if (remaining > 5 && block.type !== "list") {
      const cut = text
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, remaining)
        .join(" ")
        .replace(/[,;:.\s]+$/, "");
      if (cut) {
        if (block.type === "paragraph" || block.type === "heading") {
          kept.push({ type: block.type, text: `${cut}…` });
        } else {
          kept.push({ type: "quote", text: `${cut}…` });
        }
      }
    }
    break;
  }
  return kept;
}

/**
 * Turn a feed post's HTML into simple blocks. Only text and images from the
 * post are copied. Forms, scripts, buttons and Substack's subscribe footer are
 * left out so the reader shows the story, not page controls.
 */
export function htmlToBlocks(
  html: string,
  title: string,
  source: FanBlogSourceConfig,
): FanBlogBlock[] {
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

  return trimPreview(deduped);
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

/** Turn RSS text into post objects for one source. Exported for tests. */
export function parseFeed(xml: string, source: FanBlogSourceConfig): FanBlogPost[] {
  const parsed = xmlParser.parse(xml) as {
    rss?: { channel?: { item?: Record<string, unknown>[] } };
  };
  const items = parsed.rss?.channel?.item ?? [];
  const posts: FanBlogPost[] = [];
  const usedSlugs = new Set<string>();

  for (const item of items) {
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
    const rawAuthor = [item["dc:creator"], item.author, item["itunes:author"]].find(
      (value): value is string => typeof value === "string" && value.trim().length > 0,
    );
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

  // Always sort by publication date, then keep the newest posts for the list.
  posts.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  return posts.slice(0, MAX_POSTS_PER_SOURCE);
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

/**
 * Test hook: a JSON file that maps feed URLs to sample RSS text, so endpoint
 * checks need no network. It is ignored when NODE_ENV is production.
 */
function readFixtureFeed(source: FanBlogSourceConfig): string | null {
  if (process.env.NODE_ENV === "production") return null;
  const fixturePath = process.env.FAN_BLOG_TEST_FIXTURES?.trim();
  if (!fixturePath) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(fixturePath, "utf8")) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const value = (parsed as Record<string, unknown>)[source.feedUrl];
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}

async function fetchSourcePosts(source: FanBlogSourceConfig): Promise<FanBlogPost[]> {
  const fixtureXml = readFixtureFeed(source);
  if (fixtureXml !== null) {
    const fixturePosts = parseFeed(fixtureXml, source);
    if (fixturePosts.length === 0) throw new Error(`${source.name} feed has no readable posts`);
    return fixturePosts;
  }

  const response = await feedFetcher(source.feedUrl, {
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
  const finalHost = new URL(response.url || source.feedUrl).hostname;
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

// ---------------------------------------------------------------------------
// Saved posts (the durable archive)
// ---------------------------------------------------------------------------

async function ensureArchiveSchema(): Promise<void> {
  const currentGeneration = getDatabaseGeneration();
  if (!archiveSchemaPromise || archiveSchemaGeneration !== currentGeneration) {
    archiveSchemaGeneration = currentGeneration;
    archiveSchemaPromise = dbExec(`
      CREATE TABLE IF NOT EXISTS fan_blog_posts (
        id TEXT PRIMARY KEY,
        source_id TEXT NOT NULL,
        slug TEXT NOT NULL,
        url TEXT NOT NULL,
        published_at TEXT NOT NULL,
        saved_at TEXT NOT NULL,
        post_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS fan_blog_posts_source ON fan_blog_posts (source_id, published_at);
    `).catch((error) => {
      archiveSchemaPromise = null;
      throw error;
    });
  }
  await archiveSchemaPromise;
}

function pruneMemoryArchive(): void {
  if (memoryArchive.size <= MAX_MEMORY_ARCHIVE) return;
  const entries = Array.from(memoryArchive.entries()).sort(
    (a, b) => Date.parse(a[1].post.publishedAt) - Date.parse(b[1].post.publishedAt),
  );
  const removeCount = memoryArchive.size - MAX_MEMORY_ARCHIVE;
  for (let index = 0; index < removeCount; index += 1) {
    memoryArchive.delete(entries[index][0]);
  }
}

/** Save every post a feed sends, keeping its original address for later. */
async function savePostsToArchive(posts: FanBlogPost[]): Promise<void> {
  if (posts.length === 0) return;
  const savedAtMs = Date.now();
  const savedAt = new Date(savedAtMs).toISOString();
  try {
    await ensureArchiveSchema();
    const statements: Array<{ sql: string; params?: unknown[] }> = [];
    const sources = new Set<string>();
    for (const post of posts) {
      statements.push({
        sql: `INSERT INTO fan_blog_posts (id, source_id, slug, url, published_at, saved_at, post_json)
              VALUES (?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(id) DO UPDATE SET
                url = excluded.url,
                saved_at = excluded.saved_at,
                post_json = excluded.post_json`,
        params: [
          post.id,
          post.sourceId,
          post.slug,
          post.url,
          post.publishedAt,
          savedAt,
          JSON.stringify(post),
        ],
      });
      sources.add(post.sourceId);
    }
    const cutoff = new Date(savedAtMs - ARCHIVE_RETENTION_MS).toISOString();
    for (const sourceId of Array.from(sources)) {
      // Keep the newest 200 posts per source, and anything from the last year.
      statements.push({
        sql: `DELETE FROM fan_blog_posts
              WHERE source_id = ?
                AND id NOT IN (
                  SELECT id FROM fan_blog_posts WHERE source_id = ?
                  ORDER BY published_at DESC, id DESC LIMIT ?
                )
                AND published_at < ?`,
        params: [sourceId, sourceId, MAX_ARCHIVED_PER_SOURCE, cutoff],
      });
    }
    await dbTransaction(statements, { retries: 3 });
  } catch (error) {
    console.error(
      "Could not save fan blog posts to the archive:",
      error instanceof Error ? error.message : error,
    );
    for (const post of posts) {
      memoryArchive.set(post.id, { post: { ...post }, savedAt: savedAtMs });
    }
    pruneMemoryArchive();
  }
}

function parseArchivedPost(raw: unknown): FanBlogPost | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw) as Partial<FanBlogPost>;
    if (
      !parsed ||
      typeof parsed.id !== "string" ||
      typeof parsed.slug !== "string" ||
      typeof parsed.url !== "string" ||
      !Array.isArray(parsed.blocks)
    ) {
      return null;
    }
    return { ...(parsed as FanBlogPost), archived: true };
  } catch {
    return null;
  }
}

async function getArchivedPost(id: string): Promise<FanBlogPost | null> {
  try {
    await ensureArchiveSchema();
    const row = await dbGet<{ post_json: unknown }>(
      "SELECT post_json FROM fan_blog_posts WHERE id = ?",
      [id],
    );
    const post = parseArchivedPost(row?.post_json);
    if (post) return post;
  } catch {
    // Fall through to the memory copy.
  }
  const entry = memoryArchive.get(id);
  return entry ? { ...entry.post, archived: true } : null;
}

async function loadArchivedSource(
  sourceId: string,
  limit: number,
): Promise<ArchivedSourcePost[]> {
  try {
    await ensureArchiveSchema();
    const rows = await dbAll<{ post_json: unknown; saved_at: unknown }>(
      "SELECT post_json, saved_at FROM fan_blog_posts WHERE source_id = ? ORDER BY published_at DESC, id DESC LIMIT ?",
      [sourceId, limit],
    );
    const found: ArchivedSourcePost[] = [];
    for (const row of rows) {
      const post = parseArchivedPost(row.post_json);
      if (post) {
        found.push({
          post,
          savedAt: typeof row.saved_at === "string" ? row.saved_at : new Date().toISOString(),
        });
      }
    }
    return found;
  } catch {
    // Fall through to the memory copy.
  }
  return Array.from(memoryArchive.values())
    .filter((entry) => entry.post.sourceId === sourceId)
    .sort((a, b) => Date.parse(b.post.publishedAt) - Date.parse(a.post.publishedAt))
    .slice(0, limit)
    .map((entry) => ({
      post: { ...entry.post, archived: true },
      savedAt: new Date(entry.savedAt).toISOString(),
    }));
}

// ---------------------------------------------------------------------------
// Feed loading
// ---------------------------------------------------------------------------

function isRecentFailure(state: SourceState | undefined): boolean {
  return Boolean(
    state?.lastError &&
      state.lastErrorAt &&
      Date.now() - state.lastErrorAt < FAILURE_RETRY_MS,
  );
}

function refreshSource(source: FanBlogSourceConfig): Promise<SourceLoad> {
  const pending = inFlight.get(source.id);
  if (pending) return pending;

  const generation = loadGeneration;
  let task!: Promise<SourceLoad>;
  task = (async (): Promise<SourceLoad> => {
    try {
      const posts = await fetchSourcePosts(source);
      const fetchedAt = Date.now();
      const lastSuccessAt = new Date(fetchedAt).toISOString();
      if (generation === loadGeneration) {
        sourceCache.set(source.id, { fetchedAt, posts });
        sourceState.set(source.id, { lastSuccessAt });
      }
      if (generation === loadGeneration) await savePostsToArchive(posts);
      return { posts, state: "live", lastSuccessAt };
    } catch (error) {
      const message = error instanceof Error ? error.message : "The feed did not answer.";
      console.error(`Fan blog feed failed (${source.id}):`, message);
      const previous = generation === loadGeneration ? sourceState.get(source.id) : undefined;
      const cached = generation === loadGeneration ? sourceCache.get(source.id) : undefined;
      if (cached) {
        const lastSuccessAt =
          previous?.lastSuccessAt ?? new Date(cached.fetchedAt).toISOString();
        if (generation === loadGeneration) {
          sourceState.set(source.id, { lastSuccessAt, lastError: message, lastErrorAt: Date.now() });
        }
        return { posts: cached.posts, state: "stale", lastSuccessAt, message };
      }
      const archived = await loadArchivedSource(source.id, MAX_POSTS_PER_SOURCE);
      if (archived.length > 0) {
        const posts = archived.map((entry) => entry.post);
        const lastSuccessAt = previous?.lastSuccessAt ?? archived[0].savedAt;
        if (generation === loadGeneration) {
          sourceCache.set(source.id, {
            fetchedAt: Date.parse(archived[0].savedAt) || Date.now(),
            posts,
          });
          sourceState.set(source.id, { lastSuccessAt, lastError: message, lastErrorAt: Date.now() });
        }
        return { posts, state: "stale", lastSuccessAt, message };
      }
      if (generation === loadGeneration) {
        sourceState.set(source.id, {
          lastSuccessAt: previous?.lastSuccessAt ?? null,
          lastError: message,
          lastErrorAt: Date.now(),
        });
      }
      return {
        posts: [],
        state: "unavailable",
        lastSuccessAt: previous?.lastSuccessAt ?? null,
        message,
      };
    } finally {
      if (inFlight.get(source.id) === task) inFlight.delete(source.id);
    }
  })();

  inFlight.set(source.id, task);
  return task;
}

function triggerRefresh(source: FanBlogSourceConfig): void {
  if (inFlight.has(source.id)) return;
  void refreshSource(source).catch(() => {
    // The failure is stored in the source state for the next request.
  });
}

async function loadSource(
  source: FanBlogSourceConfig,
  options: { force?: boolean } = {},
): Promise<SourceLoad> {
  if (!source.feedUrl) {
    return {
      posts: [],
      state: "unavailable",
      lastSuccessAt: null,
      message: "No feed address is set.",
    };
  }
  const previous = sourceState.get(source.id);
  const cached = sourceCache.get(source.id);

  if (cached && !options.force && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    const lastSuccessAt = new Date(cached.fetchedAt).toISOString();
    if (previous?.lastError) {
      return { posts: cached.posts, state: "stale", lastSuccessAt, message: previous.lastError };
    }
    return { posts: cached.posts, state: "live", lastSuccessAt };
  }

  if (cached) {
    if (options.force) return refreshSource(source);
    // Expired cache: return it at once and refresh in the background. After a
    // failed try, wait for the short retry window before trying again.
    const lastSuccessAt =
      previous?.lastSuccessAt ?? new Date(cached.fetchedAt).toISOString();
    if (previous?.lastError) {
      if (!isRecentFailure(previous)) triggerRefresh(source);
      return { posts: cached.posts, state: "stale", lastSuccessAt, message: previous.lastError };
    }
    triggerRefresh(source);
    return { posts: cached.posts, state: "live", lastSuccessAt };
  }

  // No memory cache yet: use the durable archive first on a cold start, then
  // refresh from the feed in the background.
  const archived = await loadArchivedSource(source.id, MAX_POSTS_PER_SOURCE);
  if (archived.length > 0) {
    const posts = archived.map((entry) => entry.post);
    const archivedAt = Date.parse(archived[0].savedAt) || Date.now();
    const lastSuccessAt = previous?.lastSuccessAt ?? archived[0].savedAt;
    if (options.force) return refreshSource(source);
    sourceCache.set(source.id, { fetchedAt: archivedAt, posts });
    if (previous?.lastError) {
      if (!isRecentFailure(previous)) triggerRefresh(source);
      return { posts, state: "stale", lastSuccessAt, message: previous.lastError };
    }
    triggerRefresh(source);
    return { posts, state: "stale", lastSuccessAt };
  }

  return refreshSource(source);
}

function toSummary(post: FanBlogPost): FanBlogPostSummary {
  const { blocks: _blocks, ...summary } = post;
  return summary;
}

export async function getFanBlogsFeed(
  options: { force?: boolean } = {},
): Promise<FanBlogFeedResponse> {
  const results = await Promise.all(
    FAN_BLOG_SOURCE_CONFIGS.map(async (source) => ({
      source,
      load: await loadSource(source, options),
    })),
  );

  const posts = results
    .flatMap(({ load }) => load.posts)
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .map(toSummary);

  const sourceStatus: FanBlogSourceStatus[] = results.map(({ source, load }) => ({
    id: source.id,
    name: source.name,
    state: load.state,
    lastSuccessAt: load.lastSuccessAt,
  }));

  return {
    sources: FAN_BLOG_SOURCES,
    sourceStatus,
    posts,
    stale: results.some(({ load }) => load.state !== "live"),
    unavailableSources: results
      .filter(({ load }) => load.state === "unavailable")
      .map(({ source }) => source.name),
  };
}

export async function getFanBlogPost(sourceId: string, slug: string): Promise<FanBlogPost | null> {
  const source = FAN_BLOG_SOURCE_CONFIGS.find((item) => item.id === sourceId);
  if (!source) return null;
  const { posts } = await loadSource(source);
  const current = posts.find((post) => post.slug === slug);
  if (current) return current;
  // The post rotated out of the feed (or the feed is down): open the saved copy.
  const archived = await getArchivedPost(`${sourceId}/${slug}`);
  if (archived) return archived;
  // On a cold start the saved archive may be older than the live feed. A new
  // shared link that is in neither copy gets one forced refresh before giving up.
  const refreshed = await loadSource(source, { force: true });
  return refreshed.posts.find((post) => post.slug === slug) ?? null;
}

// ---------------------------------------------------------------------------
// Test hooks
// ---------------------------------------------------------------------------

/** Replace the network fetch used for feeds. Pass null to restore the real one. */
export function setFanBlogFetcher(fetcher: FeedFetcher | null): void {
  feedFetcher = fetcher ?? defaultFetcher;
}

/**
 * Clear in-memory feed caches and status. Saved posts stay unless `archive`
 * is true, which also clears the in-memory archive (the database table is
 * separate and is not touched here).
 */
export function resetFanBlogMemoryForTests(options: { archive?: boolean } = {}): void {
  loadGeneration += 1;
  sourceCache.clear();
  sourceState.clear();
  inFlight.clear();
  if (options.archive) memoryArchive.clear();
}
