import * as cheerio from "cheerio";
import type { ArticleBlock } from "@shared/newsArticle";

/** Tags that are never part of a readable article body. */
const SKIP_TAGS = new Set([
  "script",
  "style",
  "noscript",
  "iframe",
  "video",
  "audio",
  "form",
  "button",
  "input",
  "textarea",
  "select",
  "nav",
  "svg",
  "template",
  "object",
  "embed",
  "canvas",
]);

/** Page chrome that sits inside a story body but is not the story. */
const CHROME_TEXT =
  /^(story links|print friendly version|next game|previous game|related videos?|share this(?: story| article)?|subscribe(?: now)?|sign up|advertisement)$/i;

const MAX_ARTICLE_BLOCKS = 240;

function clean(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .replace(/\u00a0/g, " ")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Resolve an image URL to a safe http(s) address, or undefined. */
export function safeImageUrl(
  src: string | null | undefined,
  baseUrl: string,
): string | undefined {
  if (!src) return undefined;
  const value = src.trim();
  if (!value || /^(?:data|javascript|vbscript|blob):/i.test(value)) return undefined;
  try {
    const resolved = value.startsWith("//") ? `https:${value}` : new URL(value, baseUrl).toString();
    const parsed = new URL(resolved);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return undefined;
    if (parsed.username || parsed.password) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function imageUrlFromNode(node: any, $: cheerio.CheerioAPI, baseUrl: string): string | undefined {
  const srcset = $(node).attr("srcset") ?? $(node).attr("data-srcset");
  const firstSrcset = srcset?.split(",")[0]?.trim().split(/\s+/)[0];
  const src = $(node).attr("src") ?? $(node).attr("data-src") ?? $(node).attr("data-lazy-src") ?? firstSrcset;
  return safeImageUrl(src, baseUrl);
}

/**
 * Turn permitted story HTML into sanitized reader blocks.
 *
 * Nothing is added or rewritten. Tags outside the supported set are dropped,
 * scripts/forms/embeds are removed completely, and every image keeps only a
 * safe http(s) src, alt text and optional caption. Inline links keep their
 * label text; no raw HTML reaches the app.
 */
export function htmlToArticleBlocks(
  html: string,
  baseUrl: string,
  options: { maxBlocks?: number } = {},
): ArticleBlock[] {
  if (!html || !html.trim()) return [];
  const maxBlocks = options.maxBlocks ?? MAX_ARTICLE_BLOCKS;
  const $ = cheerio.load(`<div id="article-blocks-root">${html}</div>`);
  const root = $("#article-blocks-root");

  root
    .find(
      "script, style, noscript, iframe, video, audio, form, button, input, textarea, select, " +
        "svg, template, object, embed, canvas, " +
        '.sidearm-story-template-links, .sidearm-story-template-text-aside, ' +
        '[class*="subscription"], [class*="subscribe"], [class*="paywall"], [data-component-name*="Subscribe"]',
    )
    .remove();

  const blocks: ArticleBlock[] = [];

  const pushBlock = (block: ArticleBlock) => {
    if (blocks.length >= maxBlocks) return;
    const previous = blocks[blocks.length - 1];
    if (
      block.type === "paragraph" &&
      previous?.type === "paragraph" &&
      previous.text === block.text
    ) {
      return;
    }
    if (block.type === "image" && previous?.type === "image" && previous.src === block.src) {
      return;
    }
    blocks.push(block);
  };

  let buffer = "";
  const flush = () => {
    const text = clean(buffer);
    buffer = "";
    if (text && !CHROME_TEXT.test(text)) pushBlock({ type: "paragraph", text });
  };

  const visit = (node: any): void => {
    if (!node) return;
    if (node.type === "text") {
      buffer += node.data ?? "";
      return;
    }
    if (node.type !== "tag") return;

    const tag = String(node.name ?? "").toLowerCase();
    const $node = $(node);
    if (SKIP_TAGS.has(tag)) return;

    if (tag === "figure") {
      flush();
      const image = $node.find("img").first();
      const src = image.length > 0 ? imageUrlFromNode(image.get(0), $, baseUrl) : undefined;
      const caption = clean($node.find("figcaption").first().text());
      const alt = clean(image.attr("alt")) || caption;
      if (src) {
        const block: ArticleBlock = { type: "image", src };
        if (alt) block.alt = alt;
        if (caption) block.caption = caption;
        pushBlock(block);
      }
      return;
    }

    if (tag === "img") {
      flush();
      const src = imageUrlFromNode(node, $, baseUrl);
      const alt = clean($node.attr("alt"));
      if (src) pushBlock(alt ? { type: "image", src, alt } : { type: "image", src });
      return;
    }

    if (/^h[1-6]$/.test(tag)) {
      flush();
      const text = clean($node.text());
      if (text && !CHROME_TEXT.test(text)) pushBlock({ type: "heading", text });
      return;
    }

    if (tag === "ul" || tag === "ol") {
      flush();
      const items = $node
        .children("li")
        .toArray()
        .map((li: any) => clean($(li).text()))
        .filter((item) => Boolean(item) && !CHROME_TEXT.test(item));
      if (items.length > 0) pushBlock({ type: "list", items });
      return;
    }

    if (tag === "blockquote") {
      flush();
      const text = clean($node.text());
      if (text && !CHROME_TEXT.test(text)) pushBlock({ type: "quote", text });
      return;
    }

    if (tag === "br" || tag === "hr") {
      flush();
      return;
    }

    if (tag === "figcaption") return;

    if (
      tag === "p" ||
      tag === "div" ||
      tag === "section" ||
      tag === "article" ||
      tag === "header" ||
      tag === "footer" ||
      tag === "main" ||
      tag === "body" ||
      tag === "li" ||
      tag === "dd" ||
      tag === "dt" ||
      tag === "td" ||
      tag === "th" ||
      tag === "tr" ||
      tag === "table"
    ) {
      flush();
      for (const child of node.children ?? []) visit(child);
      flush();
      return;
    }

    // Inline tags (strong, em, a, span, ...) keep their label text running.
    for (const child of node.children ?? []) visit(child);
  };

  for (const child of root.get(0)?.children ?? []) visit(child);
  flush();

  return blocks;
}

export function articleBlocksTextLength(blocks: ArticleBlock[]): number {
  return blocks.reduce((total, block) => {
    if (block.type === "list") return total + block.items.join(" ").length;
    if (block.type === "image") return total;
    return total + block.text.length;
  }, 0);
}
