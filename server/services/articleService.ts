import * as cheerio from "cheerio";
import { isAllowedNewsUrl } from "../lib/urlAllowlist";

/**
 * Full text of one news story, read from the site that published it.
 *
 * Every MAC athletics site runs SIDEARM and puts the story in a known
 * container. By The Belt runs Ghost and does the same. We read that container
 * as a whole, so the text is the real, complete story. If the container is not
 * there, we return nothing and the app says so, instead of showing a partial
 * or made-up story.
 */

export type ArticleBlock =
  | { type: "paragraph"; text: string }
  | { type: "heading"; text: string }
  | { type: "list"; items: string[] }
  | { type: "quote"; text: string }
  | { type: "image"; src: string; alt?: string };

export interface FullArticle {
  url: string;
  title: string;
  siteHost: string;
  /** Site name the publisher gives (og:site_name or schema.org publisher). */
  siteName?: string;
  /** Original author or byline, when the publisher page gives one. */
  author?: string;
  publishedAt?: string;
  /** Lead image from the publisher page, when it gives one. */
  imageUrl?: string;
  blocks: ArticleBlock[];
  /** True when NEWS_READER_MODE=summary reduced the story to a publisher summary. */
  summaryOnly?: boolean;
}

/** Sites the app is allowed to read. Nothing else is fetched. */
const ALLOWED_HOSTS = new Set([
  "getsomemaction.com",
  "gozips.com",
  "ballstatesports.com",
  "bgsufalcons.com",
  "ubbulls.com",
  "cmuchippewas.com",
  "emueagles.com",
  "kentstatesports.com",
  "umassathletics.com",
  "miamiredhawks.com",
  "ohiobobcats.com",
  "utrockets.com",
  "wmubroncos.com",
  "bythebelt.com",
]);

/** New SIDEARM template, old SIDEARM template, then By The Belt (Ghost). */
const BODY_SELECTORS = [
  ".story-page__content__body",
  ".sidearm-story-template-text",
  ".gh-content",
];

const CACHE_TTL_MS = 30 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15_000;
const SUMMARY_MAX_BLOCKS = 2;
const SUMMARY_MAX_CHARS = 480;
/** Game-note pages often open with tiny table fragments; skip them when fuller text exists. */
const PREVIEW_MIN_BLOCK_CHARS = 60;

/** Publisher names for sites that do not send og:site_name or schema publisher. */
const SOURCE_NAMES: Record<string, string> = {
  "getsomemaction.com": "Mid-American Conference",
  "gozips.com": "University of Akron Athletics",
  "ballstatesports.com": "Ball State University Athletics",
  "bgsufalcons.com": "Bowling Green State University Athletics",
  "ubbulls.com": "University at Buffalo",
  "cmuchippewas.com": "Central Michigan University Athletics",
  "emueagles.com": "Eastern Michigan University Athletics",
  "kentstatesports.com": "Kent State Golden Flashes",
  "umassathletics.com": "University of Massachusetts Athletics",
  "miamiredhawks.com": "Miami University RedHawks",
  "ohiobobcats.com": "Ohio University",
  "utrockets.com": "University of Toledo Athletics",
  "wmubroncos.com": "Western Michigan University Athletics",
  "bythebelt.com": "By The Belt",
};

/**
 * Publisher-preview reader. From 2.2.0 the default keeps only a short
 * publisher-attributed excerpt (at most two blocks and 480 characters) and
 * links to the official source for the complete story. Full republication is
 * used only when the owner sets NEWS_READER_MODE=full after written rights
 * are established (see docs/ip-content-rights-register.md).
 */
export function getNewsReaderMode(): "full" | "summary" {
  return String(process.env.NEWS_READER_MODE ?? "").trim().toLowerCase() === "full"
    ? "full"
    : "summary";
}

function readerMode(): "full" | "summary" {
  return getNewsReaderMode();
}

function blockText(block: ArticleBlock): string {
  if (block.type === "list") return block.items.join(" ");
  if (block.type === "image") return "";
  return block.text;
}

/**
 * Turn parsed story blocks into a short publisher preview. Returns null when
 * no usable preview text exists, so summary mode can fail closed instead of
 * falling back to the complete article.
 */
export function buildPublisherPreview(blocks: ArticleBlock[]): ArticleBlock[] | null {
  const entries = blocks
    .map((block) => ({ block, text: blockText(block).replace(/\s+/g, " ").trim() }))
    .filter((entry) => entry.text.length > 0);
  if (entries.length === 0) return null;
  // Prefer full sentences over the short scoreboard/table fragments that open
  // some game notes. If a story only has short blocks, keep them all as before.
  const substantial = entries.filter((entry) => entry.text.length >= PREVIEW_MIN_BLOCK_CHARS);
  const selected = substantial.length > 0 ? substantial : entries;
  const preview: ArticleBlock[] = [];
  let used = 0;
  for (const entry of selected) {
    if (preview.length >= SUMMARY_MAX_BLOCKS || used >= SUMMARY_MAX_CHARS) break;
    let text = entry.text;
    const remaining = SUMMARY_MAX_CHARS - used;
    if (text.length > remaining) {
      text = `${text.slice(0, Math.max(0, remaining)).replace(/\s+\S*$/, "").trim()}…`;
    }
    if (!text) break;
    preview.push({ type: "paragraph", text });
    used += text.length;
  }
  return preview.length > 0 ? preview : null;
}

export function applyReaderMode(article: FullArticle): FullArticle | null {
  if (readerMode() !== "summary") return article;
  const blocks = buildPublisherPreview(article.blocks);
  // Preview-only mode fails closed. Never return full article content when a
  // valid publisher preview cannot be built.
  if (!blocks) return null;
  return { ...article, blocks, summaryOnly: true };
}
/** Less text than this means the page did not give us the story. */
const MIN_TEXT_LENGTH = 200;

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

const cache = new Map<string, { article: FullArticle; fetchedAt: number }>();
const inFlight = new Map<string, Promise<FullArticle | null>>();

function normalizeHost(host: string): string {
  return host.toLowerCase().replace(/^www\./, "");
}

function cleanText(value: string | null | undefined): string {
  if (!value) return "";
  return value.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function absoluteImage(src: string | undefined, baseUrl: string): string | undefined {
  if (!src) return undefined;
  const value = src.trim();
  if (!value || value.startsWith("data:")) return undefined;
  try {
    const resolved = value.startsWith("//")
      ? `https:${value}`
      : new URL(value, baseUrl).toString();
    return /^https?:\/\//i.test(resolved) ? resolved : undefined;
  } catch {
    return undefined;
  }
}

/** Tags that are never part of the story text. */
const SKIP_TAGS = new Set([
  "script",
  "style",
  "noscript",
  "iframe",
  "video",
  "audio",
  "form",
  "button",
  "nav",
  "svg",
  "template",
]);

/** Block-level tags that start and end a paragraph. */
const CONTAINER_TAGS = new Set([
  "p",
  "div",
  "section",
  "article",
  "figure",
  "figcaption",
  "header",
  "footer",
  "main",
  "body",
  "li",
  "dd",
  "dt",
  "td",
  "th",
  "tr",
  "table",
]);

/**
 * Turn the story's HTML into readable blocks. Text is only ever copied from
 * the page; nothing is added, cut or rewritten. Links keep their label.
 */
function htmlToBlocks(html: string, baseUrl: string): ArticleBlock[] {
  const $ = cheerio.load(`<div id="article-body">${html}</div>`);
  const blocks: ArticleBlock[] = [];
  let buffer = "";

  const flush = () => {
    const text = cleanText(buffer);
    buffer = "";
    if (text && !CHROME_TEXT.test(text)) blocks.push({ type: "paragraph", text });
  };

  const visit = (node: any) => {
    if (!node) return;
    if (node.type === "text") {
      buffer += node.data ?? "";
      return;
    }
    if (node.type !== "tag") return;

    const tag = String(node.name).toLowerCase();
    if (
      tag === "aside" &&
      ($(node).hasClass("sidearm-story-template-links") ||
        $(node).hasClass("sidearm-story-template-text-aside"))
    ) {
      return;
    }
    if (SKIP_TAGS.has(tag)) return;

    if (tag === "br") {
      flush();
      return;
    }


    if (tag === "img") {
      const srcset = $(node).attr("srcset") ?? $(node).attr("data-srcset");
      const firstSrcset = srcset?.split(",")[0]?.trim().split(/\s+/)[0];
      const src = absoluteImage(
        $(node).attr("src") ??
          $(node).attr("data-src") ??
          $(node).attr("data-lazy-src") ??
          firstSrcset,
        baseUrl,
      );
      flush();
      if (src) {
        const alt = cleanText($(node).attr("alt"));
        blocks.push(alt ? { type: "image", src, alt } : { type: "image", src });
      }
      return;
    }

    if (/^h[1-6]$/.test(tag)) {
      flush();
      const text = cleanText($(node).text());
      if (text && !CHROME_TEXT.test(text)) blocks.push({ type: "heading", text });
      return;
    }

    if (tag === "ul" || tag === "ol") {
      flush();
      const items = $(node)
        .children("li")
        .toArray()
        .map((li: any) => cleanText($(li).text()))
        .filter(Boolean);
      if (items.length > 0) blocks.push({ type: "list", items });
      return;
    }

    if (tag === "blockquote") {
      flush();
      const text = cleanText($(node).text());
      if (text) blocks.push({ type: "quote", text });
      return;
    }

    if (CONTAINER_TAGS.has(tag)) {
      flush();
      for (const child of node.children ?? []) visit(child);
      flush();
      return;
    }

    // Inline tag (strong, a, em, span and so on): keep the text running.
    for (const child of node.children ?? []) visit(child);
  };

  for (const child of $("#article-body").get(0)?.children ?? []) visit(child);
  flush();

  return blocks;
}

/** Page chrome that sits inside the story container but is not the story. */
const CHROME_TEXT = /^(story links|print friendly version|next game|previous game|related videos?)$/i;

function textLength(blocks: ArticleBlock[]): number {
  return blocks.reduce((total, block) => {
    if (block.type === "list") {
      return total + block.items.join(" ").length;
    }
    if (block.type === "image") return total;
    return total + block.text.length;
  }, 0);
}

function readTitle($: cheerio.CheerioAPI): string {
  const og = cleanText($('meta[property="og:title"]').attr("content"));
  if (og) {
    // SIDEARM adds " - University of Akron Athletics" to the page title. That
    // suffix is the site name, not part of the story, so drop it.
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

/** Turn a date value from the page into an ISO string, if it is valid. */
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
  // Never take a scoreboard <time> as the publication date. Prefer publisher
  // metadata and schema.org, then story-scoped dates and the /news/ URL date.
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
  let host = "";
  try {
    host = normalizeHost(new URL(pageUrl).host);
  } catch {
    host = "";
  }
  const siteName = metaSiteName || schema.siteName || SOURCE_NAMES[host] || undefined;
  let author = schema.author || cleanByline(domByline) || cleanByline(metaAuthor) || undefined;
  // Some sites put the publication name in meta author. Keep the byline line
  // for a person, not a duplicate of the source name.
  if (author && siteName && author.toLowerCase() === siteName.toLowerCase()) author = undefined;
  return {
    author,
    siteName,
    imageUrl: imageCandidate ? absoluteImage(imageCandidate, pageUrl) : undefined,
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

async function loadArticle(url: string): Promise<FullArticle | null> {
  const { html, finalUrl } = await fetchAllowedHtml(url);
  const $ = cheerio.load(html);

  for (const selector of BODY_SELECTORS) {
    const nodes = $(selector).toArray();
    if (nodes.length === 0) continue;

    const bodyHtml = nodes.map((node: any) => $(node).html() ?? "").join("\n");
    const blocks = htmlToBlocks(bodyHtml, finalUrl);
    if (textLength(blocks) < MIN_TEXT_LENGTH) continue;

    return {
      url,
      title: readTitle($) || "News",
      siteHost: new URL(finalUrl).host.replace(/^www\./, ""),
      ...readArticleMetadata($, finalUrl),
      blocks,
    };
  }

  return null;
}

/** The full story at this address, or null when the real text is not there. */
export async function fetchArticle(url: string): Promise<FullArticle | null> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (!isAllowedNewsUrl(parsed.toString())) return null;

  const key = `${readerMode()}:${parsed.toString()}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) return cached.article;

  const running = inFlight.get(key);
  if (running) return running;

  const promise = loadArticle(parsed.toString())
    .then((article) => {
      if (article) {
        const shaped = applyReaderMode(article);
        if (!shaped) return null;
        if (cache.size > 200) cache.clear();
        cache.set(key, { article: shaped, fetchedAt: Date.now() });
        return shaped;
      }
      return null;
    })
    .finally(() => inFlight.delete(key));

  inFlight.set(key, promise);
  return promise;
}
