/**
 * Preview-only reader checks:
 * - default reader mode keeps at most two blocks and 480 characters;
 * - preview output never includes the tail of the full story;
 * - a preview is never built when no usable text exists (fail closed);
 * - no full article is returned when the page does not contain a valid story.
 *
 * Run with `npx tsx scripts/verify-publisher-preview.ts`.
 */
import assert from "node:assert/strict";

delete process.env.NEWS_READER_MODE;
const service = await import("../server/services/articleService");

const allowedUrl = "https://getsomemaction.com/news/2026/12/31/preview-check.aspx";
const sentinel = "UNIQUE_FULL_STORY_TAIL_SENTINEL";
const longParagraph = `${"Publisher sentence about the game. ".repeat(20)}${sentinel}`;
const longHtml = `<!doctype html><html><head><title>Preview check</title></head><body>
  <div class="story-page__content__body">
    <p>${longParagraph}</p>
    <p>${longParagraph}</p>
    <p>${longParagraph}</p>
  </div>
</body></html>`;

const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = (async () =>
    new Response(longHtml, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    })) as typeof fetch;

  const article = await service.fetchArticle(allowedUrl);
  assert.ok(article, "a long story returns a publisher preview");
  assert.equal(article.summaryOnly, true, "default mode marks the article as a preview");
  assert.ok(article.blocks.length <= 2, "at most two preview blocks are returned");
  const previewText = article.blocks
    .map((block) =>
      block.type === "paragraph" || block.type === "heading" || block.type === "quote"
        ? block.text
        : block.type === "list"
          ? block.items.join(" ")
          : "",
    )
    .join(" ");
  assert.ok(previewText.length <= 481, "preview text stays within the 480-character limit");
  assert.equal(previewText.includes(sentinel), false, "the full story tail is not returned");
  console.log("ok - preview mode caps the story and omits the full-text tail");

  // No valid preview text means no object, never the complete article.
  const imageOnly = service.applyReaderMode({
    url: allowedUrl,
    title: "Image only",
    siteHost: "getsomemaction.com",
    blocks: [{ type: "image", src: "https://getsomemaction.com/photo.jpg" }],
  });
  assert.equal(imageOnly, null, "image-only blocks fail closed in preview mode");
  assert.equal(service.buildPublisherPreview([]), null, "empty blocks fail closed");
  assert.equal(
    service.buildPublisherPreview([{ type: "paragraph", text: "   \n\t " }]),
    null,
    "whitespace-only blocks fail closed",
  );
  console.log("ok - preview builder fails closed when no usable text exists");

  // A page without a valid story returns null from fetchArticle.
  globalThis.fetch = (async () =>
    new Response("<html><head><title>No story</title></head><body></body></html>", {
      status: 200,
      headers: { "content-type": "text/html" },
    })) as typeof fetch;
  const missing = await service.fetchArticle(
    "https://getsomemaction.com/news/2026/12/31/missing-story.aspx",
  );
  assert.equal(missing, null, "a missing story container returns null, not full text");
  console.log("ok - a page without a valid story returns null");

  // A valid article in full mode still returns complete blocks when the owner
  // explicitly enables that mode.
  process.env.NEWS_READER_MODE = "full";
  globalThis.fetch = (async () =>
    new Response(longHtml, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    })) as typeof fetch;
  const full = await service.fetchArticle(
    "https://getsomemaction.com/news/2026/12/31/full-mode-check.aspx",
  );
  assert.ok(full);
  assert.notEqual(full.summaryOnly, true);
  assert.ok(full.blocks.length >= 3, "explicit full mode keeps the complete parsed article");
  console.log("ok - explicit full mode is unchanged");

  console.log("All publisher preview checks passed.");
} finally {
  globalThis.fetch = originalFetch;
}
