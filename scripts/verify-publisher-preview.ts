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

  // Publisher metadata and story-scoped dates: a scoreboard time must never
  // become the article date, and the /news/ URL date is the last fallback.
  const metaHtml = `<html><head>
    <meta property="og:title" content="Falcons Win Late - Bowling Green State University Athletics">
    <meta property="og:site_name" content="Bowling Green State University Athletics">
    <meta property="og:image" content="https://images.sidearmdev.com/photo.jpg?x=1&amp;y=2">
  </head><body>
    <div class="c-scoreboard"><time datetime="2027-02-19">Feb 19</time></div>
    <p class="story-page__content__byline"> By: <span>by Sam Hughes, BGSU Athletics</span></p>
    <div class="story-page__content__body">
      <p>Bowling Green scored in the final minute to win its conference opener on the road.</p>
      <p>The Falcons return home for their next game with a full week to prepare and a short ride across the conference.</p>
      <p>Ticket information for the next home game is available through the athletics office.</p>
    </div>
  </body></html>`;
  globalThis.fetch = (async () =>
    new Response(metaHtml, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    })) as typeof fetch;
  const metaArticle = await service.fetchArticle(
    "https://bgsufalcons.com/news/2026/12/31/falcons-win-late",
  );
  assert.ok(metaArticle);
  assert.equal(metaArticle.author, "Sam Hughes, BGSU Athletics", "the article keeps its original byline");
  assert.equal(metaArticle.siteName, "Bowling Green State University Athletics");
  assert.equal(metaArticle.publishedAt, "2026-12-31T12:00:00.000Z", "the URL date is used, not the scoreboard time");
  assert.equal(
    metaArticle.imageUrl,
    "https://images.sidearmdev.com/photo.jpg?x=1&y=2",
    "the lead image is read from og:image and decoded",
  );
  assert.equal(metaArticle.summaryOnly, true, "metadata is kept in preview mode");
  console.log("ok - article byline, publisher, image and publication date are retained");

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
