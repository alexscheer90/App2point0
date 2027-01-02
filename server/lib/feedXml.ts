import * as cheerio from "cheerio";

/**
 * Small RSS/Atom reader helpers shared by the news and national-news services.
 *
 * The feed copy stays separate from the card summary. A caller can read
 * content:encoded, Atom content, description/summary and media fields without
 * one field overwriting another.
 */

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function unwrapCdata(value: string): string {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();
}

export function decodeFeedEntities(value: string): string {
  if (!value) return "";
  const text = unwrapCdata(String(value));
  try {
    return cheerio.load(`<div id="feed-text">${text}</div>`)("#feed-text").text();
  } catch {
    return text
      .replace(/&amp;/gi, "&")
      .replace(/&quot;|&#34;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&nbsp;/gi, " ")
      .replace(/&#(\d+);/g, (_match, code) => String.fromCharCode(Number(code)));
  }
}

/** Decode entity-escaped HTML from Atom type="html" or CDATA-less feeds. */
function normalizeFeedHtml(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (!/^(?:&lt;|&#0*60;|&#x0*3c;)\s*[a-z][a-z0-9]*\b/i.test(trimmed)) {
    return value;
  }
  return trimmed
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;|&#0*34;/gi, '"')
    .replace(/&apos;|&#0*39;/gi, "'")
    .replace(/&nbsp;|&#0*160;/gi, " ")
    .replace(/&#x([0-9a-f]+);/gi, (match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    })
    .replace(/&#(\d+);/g, (match, decimal: string) => {
      const code = Number.parseInt(decimal, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    })
    .replace(/&amp;/gi, "&");
}

export function toPlainFeedText(value: string | null | undefined): string {
  if (!value) return "";
  const withoutCdata = unwrapCdata(String(value));
  let text: string;
  try {
    text = cheerio.load(`<div id="feed-text">${withoutCdata}</div>`)("#feed-text").text();
  } catch {
    text = decodeFeedEntities(withoutCdata.replace(/<[^>]*>/g, " "));
  }
  return text
    .replace(/\u00a0/g, " ")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Text inside a tag, including tags with attributes and namespace prefixes. */
export function pickTag(block: string, tag: string): string {
  const name = escapeRegExp(tag);
  const match = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return match ? unwrapCdata(match[1]) : "";
}

/** Split RSS <item> or Atom <entry> blocks. */
export function extractFeedEntries(xml: string): { kind: "rss" | "atom"; blocks: string[] } {
  const items = xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) ?? [];
  if (items.length > 0) return { kind: "rss", blocks: items };
  const entries = xml.match(/<entry(?:\s[^>]*)?>[\s\S]*?<\/entry>/gi) ?? [];
  return { kind: "atom", blocks: entries };
}

function decodeAttribute(value: string): string {
  return decodeFeedEntities(value).trim();
}

export function resolveFeedUrl(
  value: string | null | undefined,
  baseUrl: string,
): string | undefined {
  if (!value) return undefined;
  const text = decodeAttribute(value).trim();
  if (!text) return undefined;
  try {
    const resolved = /^https?:\/\//i.test(text)
      ? text
      : new URL(text, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).toString();
    const parsed = new URL(resolved);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return undefined;
    if (parsed.username || parsed.password) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function linkFromAttributes(block: string): string {
  const links = block.match(/<link\b[^>]*>/gi) ?? [];
  const candidates: Array<{ href: string; rel: string; priority: number }> = [];
  for (const tag of links) {
    const attrs: Record<string, string> = {};
    const attrPattern = /([a-zA-Z:_-]+)\s*=\s*["']([^"']*)["']/g;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrPattern.exec(tag)) !== null) {
      attrs[attrMatch[1].toLowerCase()] = decodeAttribute(attrMatch[2]);
    }
    if (!attrs.href) continue;
    const rel = (attrs.rel ?? "").toLowerCase();
    const priority = rel === "alternate" || !rel ? 0 : rel === "self" ? 1 : 2;
    candidates.push({ href: attrs.href, rel, priority });
  }
  candidates.sort((a, b) => a.priority - b.priority);
  return candidates[0]?.href ?? "";
}

function linkFromBlock(block: string, baseUrl: string): string {
  const text = toPlainFeedText(pickTag(block, "link"));
  if (text && /^https?:\/\//i.test(text)) return (resolveFeedUrl(text, baseUrl) ?? "").trim();
  const attrLink = linkFromAttributes(block);
  if (attrLink) return (resolveFeedUrl(attrLink, baseUrl) ?? "").trim();
  const guid = toPlainFeedText(pickTag(block, "guid"));
  if (guid && /^https?:\/\//i.test(guid)) return (resolveFeedUrl(guid, baseUrl) ?? "").trim();
  return "";
}

function firstNonEmpty(block: string, tags: string[]): string {
  for (const tag of tags) {
    const value = pickTag(block, tag);
    if (value.trim()) return value;
  }
  return "";
}

export function feedEntryAuthor(block: string): string {
  const raw = firstNonEmpty(block, ["dc:creator", "author", "itunes:author"]);
  if (!raw) return "";
  let author = toPlainFeedText(raw);
  for (let index = 0; index < 3; index += 1) {
    const next = author.replace(/^(?:written\s+by|story\s+by|by|author)\s*:?\s+/i, "").trim();
    if (next === author) break;
    author = next;
  }
  return author.slice(0, 120);
}

export function feedEntryCategory(block: string): string {
  const tag = pickTag(block, "category");
  if (tag.trim()) return toPlainFeedText(tag);
  const term = block.match(/<category\b[^>]*\bterm\s*=\s*["']([^"']+)["'][^>]*>/i);
  return term ? decodeAttribute(term[1]) : "";
}

export function feedEntryImage(
  block: string,
  contentHtml: string,
  summaryHtml: string,
  baseUrl: string,
): string | undefined {
  const media = block.match(
    /<(?:media:content|media:thumbnail|itunes:image|image)\b[^>]*\b(?:url|href)=["']([^"']+)["']/i,
  );
  if (media) {
    const resolved = resolveFeedUrl(media[1], baseUrl);
    if (resolved) return resolved;
  }
  const enclosures = block.match(/<enclosure\b[^>]*>/gi) ?? [];
  for (const enclosure of enclosures) {
    const url = enclosure.match(/\burl\s*=\s*["']([^"']+)["']/i)?.[1];
    const type = enclosure.match(/\btype\s*=\s*["']([^"']+)["']/i)?.[1] ?? "";
    if (!url) continue;
    const isImage = /^image\//i.test(type) || /\.(?:jpe?g|png|webp|gif|avif)(?:\?|$)/i.test(url);
    if (!isImage) continue;
    const resolved = resolveFeedUrl(url, baseUrl);
    if (resolved) return resolved;
  }
  const linkAttrs = block.match(/<link\b[^>]*>/gi) ?? [];
  for (const tag of linkAttrs) {
    if (!/\brel\s*=\s*["'][^"']*enclosure/i.test(tag)) continue;
    const href = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
    const type = tag.match(/\btype\s*=\s*["']([^"']+)["']/i)?.[1] ?? "";
    if (href && (/^image\//i.test(type) || /\.(?:jpe?g|png|webp|gif|avif)(?:\?|$)/i.test(href))) {
      const resolved = resolveFeedUrl(href, baseUrl);
      if (resolved) return resolved;
    }
  }
  for (const html of [contentHtml, summaryHtml]) {
    const inline = html.match(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i)?.[1];
    if (inline) {
      const resolved = resolveFeedUrl(inline, baseUrl);
      if (resolved) return resolved;
    }
  }
  return undefined;
}

export interface FeedEntryFields {
  title: string;
  link: string;
  publishedRaw: string;
  author: string;
  category: string;
  /** content:encoded or Atom content, unwrapped but not sanitized. */
  contentHtml: string;
  /** RSS description, Atom summary or media:description. */
  summaryHtml: string;
  imageUrl?: string;
}

/**
 * Read the common RSS 2.0 and Atom fields from one feed entry.
 * Link and date are left as strings for the caller to validate.
 */
export function readFeedEntryFields(block: string, baseUrl: string): FeedEntryFields {
  const title = toPlainFeedText(pickTag(block, "title"));
  const link = linkFromBlock(block, baseUrl);
  const publishedRaw = toPlainFeedText(
    firstNonEmpty(block, ["pubDate", "published", "updated", "dc:date"]),
  );
  const contentHtml = normalizeFeedHtml(firstNonEmpty(block, ["content:encoded", "content"]));
  const summaryHtml = normalizeFeedHtml(
    firstNonEmpty(block, ["description", "summary", "media:description"]),
  );
  return {
    title,
    link,
    publishedRaw,
    author: feedEntryAuthor(block),
    category: feedEntryCategory(block),
    contentHtml,
    summaryHtml,
    imageUrl: feedEntryImage(block, contentHtml, summaryHtml, baseUrl),
  };
}
