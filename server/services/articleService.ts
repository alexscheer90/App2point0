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
  publishedAt?: string;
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
  const preview: ArticleBlock[] = [];
  let used = 0;
  for (const block of blocks) {
    if (preview.length >= SUMMARY_MAX_BLOCKS || used >= SUMMARY_MAX_CHARS) break;
    let text = blockText(block).replace(/\s+/g, " ").trim();
    if (!text) continue;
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
      const src = absoluteImage(
        $(node).attr("src") ?? $(node).attr("data-src") ?? $(node).attr("data-lazy-src"),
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

function readPublishedAt($: cheerio.CheerioAPI): string | undefined {
  const candidates = [
    $('meta[property="article:published_time"]').attr("content"),
    $("time[datetime]").first().attr("datetime"),
  ];
  for (const value of candidates) {
    if (!value) continue;
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return undefined;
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
      publishedAt: readPublishedAt($),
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
