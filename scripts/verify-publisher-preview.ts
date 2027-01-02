/**
 * Native reader ingestion and permission-policy checks:
 * - incoming HTML is sanitized into paragraphs, headings, lists, quotes and
 *   captioned images; scripts, forms and unsafe image URLs are removed;
 * - RSS content:encoded, description, media fields and Atom content/summary
 *   parse separately from the 200-character card summary;
 * - per-source policies shape full text, feed excerpts, summaries and
 *   permission-limited content in the separate news-content store;
 * - authorized schools use the Sidearm detail API (no page request) and the
 *   saved full story answers from cache on the next tap;
 * - non-authorized publishers are never fetched; NEWS_READER_MODE=summary is
 *   only an emergency cap for full-text sources.
 *
 * Run with `npx tsx scripts/verify-publisher-preview.ts`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maction-native-reader-"));
process.env.DATA_DB_PATH = path.join(tempDir, "reader.sqlite");
delete process.env.NEWS_READER_MODE;

const { htmlToArticleBlocks } = await import("../server/lib/articleBlocks");
const { extractFeedEntries, readFeedEntryFields } = await import("../server/lib/feedXml");
const store = await import("../server/services/newsContentStore");
const articleService = await import("../server/services/articleService");
const newsService = await import("../server/services/newsService");
const { getNewsSourceById } = await import("../shared/newsSources");

const originalFetch = globalThis.fetch;
let checks = 0;
const check = (condition: unknown, message: string): void => {
  assert.ok(condition, message);
  checks += 1;
};
const blockText = (block: {
  type: string;
  text?: string;
  items?: string[];
}): string => (block.type === "list" ? (block.items ?? []).join(" ") : block.text ?? "");

function makeSeed(
  url: string,
  options: {
    summary: string;
    excerpt: string[];
    full?: string[];
    feedHasFullText: boolean;
    title?: string;
  },
) {
  return {
    url,
    title: options.title ?? "Reader test story",
    author: "Test Author",
    publishedAt: "2027-01-02T12:00:00.000Z",
    imageUrl: "https://publisher.example/lead.jpg",
    summary: options.summary,
    blocks: (options.full ?? options.excerpt).map((text) => ({ type: "paragraph" as const, text })),
    excerptBlocks: options.excerpt.map((text) => ({ type: "paragraph" as const, text })),
    feedHasFullText: options.feedHasFullText,
  };
}

async function run(): Promise<void> {
  // 1. HTML sanitizer keeps supported structure and drops unsafe markup.
  const rawHtml = `<article>
    <h2>Second half</h2>
    <p>First <strong>paragraph</strong> with a <a href="https://evil.example">link label</a>.</p>
    <script>window.evil = "SCRIPT_SENTINEL";</script>
    <iframe src="https://ads.example/frame"></iframe>
    <form><input value="FORM_SENTINEL"><button>Subscribe</button></form>
    <ul><li>First item</li><li>Second item</li></ul>
    <blockquote>Quoted analysis.</blockquote>
    <figure><img src="/images/action.jpg" alt="Game action"><figcaption>Falcons celebrate.</figcaption></figure>
    <img src="javascript:alert(1)" alt="bad">
    <img src="data:image/png;base64,AAAA" alt="bad">
    <aside class="sidearm-story-template-links">Story Links</aside>
    <p>Story Links</p>
  </article>`;
  const blocks = htmlToArticleBlocks(rawHtml, "https://publisher.example/news/2027/1/2/story");
  check(blocks[0]?.type === "heading" && blockText(blocks[0]) === "Second half", "heading is preserved");
  check(blocks[1]?.type === "paragraph" && blockText(blocks[1]!).includes("link label"), "paragraph keeps link label");
  check(blocks.some((block) => block.type === "list" && block.items.join("|") === "First item|Second item"));
  check(blocks.some((block) => block.type === "quote" && block.text === "Quoted analysis."));
  const figure = blocks.find((block) => block.type === "image");
  check(figure?.type === "image" && figure.src === "https://publisher.example/images/action.jpg");
  check(figure?.type === "image" && figure.caption === "Falcons celebrate.", "figure caption is kept");
  const serializedBlocks = JSON.stringify(blocks);
  check(!serializedBlocks.includes("SCRIPT_SENTINEL"), "scripts are removed");
  check(!serializedBlocks.includes("FORM_SENTINEL"), "forms and buttons are removed");
  check(!serializedBlocks.includes("iframe"), "iframes are removed");
  check(!serializedBlocks.includes("javascript:") && !serializedBlocks.includes("data:image"), "unsafe image URLs are dropped");
  check(!serializedBlocks.includes("Story Links"), "story-links promo chrome is removed");
  check(
    (blocks.filter((block) => block.type === "image")).length === 1,
    "only the safe image survives",
  );
  console.log("ok - article HTML is sanitized and preserves headings, lists, quotes and captioned images");

  // 2. RSS and Atom fields stay separate for callers.
  const rssXml = `<?xml version="1.0"?><rss version="2.0"
    xmlns:content="http://purl.org/rss/1.0/modules/content/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:media="http://search.yahoo.com/mrss/">
    <channel><title>Feed</title><item>
      <title><![CDATA[RSS Story Title]]></title>
      <link>https://publisher.example/rss-story</link>
      <pubDate>Sat, 02 Jan 2027 10:00:00 GMT</pubDate>
      <dc:creator><![CDATA[by RSS Writer]]></dc:creator>
      <category><![CDATA[Football]]></category>
      <description><![CDATA[<p>Short RSS excerpt.</p>]]></description>
      <content:encoded><![CDATA[<h2>Full RSS heading</h2><p>Full RSS body paragraph.</p>]]></content:encoded>
      <media:content url="https://publisher.example/media.jpg" medium="image" />
    </item></channel></rss>`;
  const rssEntries = extractFeedEntries(rssXml);
  check(rssEntries.kind === "rss" && rssEntries.blocks.length === 1);
  const rssFields = readFeedEntryFields(rssEntries.blocks[0], "https://publisher.example/");
  check(rssFields.title === "RSS Story Title");
  check(rssFields.link === "https://publisher.example/rss-story");
  check(rssFields.summaryHtml.includes("Short RSS excerpt."), "RSS description stays in summaryHtml");
  check(rssFields.contentHtml.includes("Full RSS heading"), "content:encoded stays separate from description");
  check(rssFields.imageUrl === "https://publisher.example/media.jpg");
  check(rssFields.author === "RSS Writer", "dc:creator is decoded without the By prefix");
  check(rssFields.category === "Football");

  const atomXml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">
    <entry>
      <title>Atom Story Title</title>
      <link rel="alternate" type="text/html" href="/posts/atom-story" />
      <published>2027-01-02T09:00:00Z</published>
      <author><name>Atom Writer</name></author>
      <summary type="html">&lt;p&gt;Atom summary text.&lt;/p&gt;</summary>
      <content type="html">&lt;h2&gt;Atom heading&lt;/h2&gt;&lt;p&gt;Atom content body.&lt;/p&gt;&lt;img src="/img/atom.jpg" /&gt;</content>
    </entry>
  </feed>`;
  const atomEntries = extractFeedEntries(atomXml);
  check(atomEntries.kind === "atom" && atomEntries.blocks.length === 1);
  const atomFields = readFeedEntryFields(atomEntries.blocks[0], "https://publisher.example/");
  check(atomFields.title === "Atom Story Title");
  check(atomFields.link === "https://publisher.example/posts/atom-story", "Atom alternate link resolves");
  check(atomFields.summaryHtml.includes("Atom summary text."), "Atom summary stays separate");
  check(atomFields.contentHtml.includes("Atom heading"), "Atom content stays separate");
  check(atomFields.author === "Atom Writer");
  check(atomFields.imageUrl === "https://publisher.example/img/atom.jpg");
  check(!Number.isNaN(new Date(atomFields.publishedRaw).getTime()), "Atom published date is read");
  console.log("ok - RSS content:encoded, description, media and Atom content/summary parse separately");

  // 3. Card summaries stay capped at 200 characters while full feed body waits separately.
  const longBody = `<h2>Bowl preview</h2>${"Full preview paragraph text. ".repeat(40)}BTB_FEED_TAIL`;
  const btbXml = `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel>
    <item><title>Bowl preview</title><link>https://www.bythebelt.com/bowl-preview/</link>
      <pubDate>Sat, 02 Jan 2027 10:00:00 GMT</pubDate><dc:creator>J.H. Jimenez</dc:creator>
      <description><![CDATA[Short feed excerpt for the card.]]></description>
      <content:encoded><![CDATA[${longBody}]]></content:encoded>
    </item></channel></rss>`;
  const btbCard = newsService.parseByTheBeltFeed(btbXml)[0];
  check(btbCard.summary.length <= 200, "By The Belt card summary stays within 200 characters");
  check(!btbCard.summary.includes("BTB_FEED_TAIL"), "card summary excludes the full body");

  const schoolXml = `<?xml version="1.0"?><rss version="2.0"><channel><item>
    <title>Long school description</title>
    <link>https://gozips.com/news/2027/1/2/long-description</link>
    <pubDate>Sat, 02 Jan 2027 10:00:00 GMT</pubDate>
    <description><![CDATA[${"School release sentence. ".repeat(30)}SCHOOL_TAIL]]></description>
  </item></channel></rss>`;
  const schoolCard = newsService.parseSchoolRssFeed(schoolXml, "akron", "https://gozips.com")[0];
  check(schoolCard.summary.length <= 200 && schoolCard.summary.endsWith("..."), "school card summary keeps the 200-character cap");
  check(!schoolCard.summary.includes("SCHOOL_TAIL"), "school card summary excludes the description tail");
  console.log("ok - card summaries stay capped at 200 characters and separate from article bodies");

  // 4. Per-source policies shape the reader payload.
  store.clearNewsContentMemory();
  const bythebeltUrl = "https://www.bythebelt.com/policy-preview/";
  await store.registerFeedArticles("bythebelt", [
    makeSeed(bythebeltUrl, {
      summary: "Short card summary.",
      excerpt: ["Short excerpt."],
      full: ["Full body first paragraph.", "Full body second paragraph."],
      feedHasFullText: true,
    }),
  ]);
  const btbFull = store.buildFeedArticle(bythebeltUrl);
  check(btbFull?.fullText === true && btbFull.blocks.length === 2, "authorized RSS source shows full body");
  check(btbFull?.sourcePolicy === "authorized-full" && btbFull.contentSource === "rss");
  check(btbFull?.summary === "Short card summary.", "summary stays separate metadata");

  await store.registerFeedArticles("cbs", [
    makeSeed("https://www.cbssports.com/college-football/news/policy-cbs/", {
      summary: "CBS card summary.",
      excerpt: ["CBS feed excerpt."],
      full: ["CBS should not use this full block."],
      feedHasFullText: true,
    }),
  ]);
  const cbsArticle = store.buildFeedArticle("https://www.cbssports.com/college-football/news/policy-cbs/");
  check(cbsArticle?.fullText === false && cbsArticle.sourcePolicy === "feed-excerpt");
  check(cbsArticle?.partialReason === "excerpt" && cbsArticle.blocks.length === 1);
  check(blockText(cbsArticle!.blocks[0]).includes("CBS feed excerpt"), "feed-excerpt policy shows the excerpt");

  await store.registerFeedArticles("yahoo", [
    makeSeed("https://sports.yahoo.com/college-football/policy-yahoo/", {
      summary: "Yahoo card summary.",
      excerpt: ["Yahoo feed excerpt."],
      full: ["Yahoo full RSS block must stay hidden."],
      feedHasFullText: true,
    }),
  ]);
  const yahooArticle = store.buildFeedArticle("https://sports.yahoo.com/college-football/policy-yahoo/");
  check(yahooArticle?.fullText === false && yahooArticle.sourcePolicy === "awaiting-permission");
  check(yahooArticle?.partialReason === "permission", "Yahoo awaits permission and shows only the excerpt");
  check(
    yahooArticle?.blocks.length === 1 && blockText(yahooArticle.blocks[0]) === "Yahoo feed excerpt.",
    "pending-permission full content is not rendered",
  );

  await store.registerFeedArticles("athlon", [
    makeSeed("https://athlonsports.com/college-football/policy-athlon", {
      summary: "Athlon card summary.",
      excerpt: ["Athlon feed excerpt."],
      full: ["Athlon full RSS block must stay hidden."],
      feedHasFullText: true,
    }),
  ]);
  const athlonArticle = store.buildFeedArticle("https://athlonsports.com/college-football/policy-athlon");
  check(athlonArticle?.fullText === false && athlonArticle.partialReason === "permission");

  await store.registerFeedArticles("espn", [
    makeSeed("https://news.google.com/rss/articles/policy-espn", {
      summary: "National college sports coverage from ESPN.",
      excerpt: [],
      feedHasFullText: false,
    }),
  ]);
  const espnArticle = store.buildFeedArticle("https://news.google.com/rss/articles/policy-espn");
  check(espnArticle?.fullText === false && espnArticle.sourcePolicy === "summary-only");
  check(espnArticle?.partialReason === "summary" && espnArticle.blocks.length === 0);
  check(espnArticle?.summary === "National college sports coverage from ESPN.");

  await store.registerFeedArticles("akron", [
    makeSeed("https://gozips.com/news/2027/1/2/feed-excerpt-only", {
      summary: "School card summary.",
      excerpt: ["School RSS excerpt."],
      feedHasFullText: false,
    }),
  ]);
  const schoolFeedArticle = store.buildFeedArticle("https://gozips.com/news/2027/1/2/feed-excerpt-only");
  check(schoolFeedArticle?.fullText === false && schoolFeedArticle.partialReason === "excerpt");
  check(schoolFeedArticle?.sourcePolicy === "authorized-full", "school keeps full permission for API/page reading");

  process.env.NEWS_READER_MODE = "summary";
  store.clearNewsContentMemory();
  await store.hydrateSourceArticles("bythebelt");
  const cappedBtb = store.buildFeedArticle(bythebeltUrl);
  check(cappedBtb?.fullText === false, "legacy NEWS_READER_MODE=summary caps full-text sources");
  check(cappedBtb?.partialReason === "excerpt" && cappedBtb.blocks.length === 1);
  check(blockText(cappedBtb!.blocks[0]) === "Short excerpt.", "emergency cap shows feed excerpt only");
  store.clearNewsContentMemory();
  await store.hydrateSourceArticles("yahoo");
  const cappedYahoo = store.buildFeedArticle("https://sports.yahoo.com/college-football/policy-yahoo/");
  check(cappedYahoo?.sourcePolicy === "awaiting-permission", "per-source policy remains unchanged under the cap");
  check(cappedYahoo?.partialReason === "permission" && cappedYahoo.fullText === false);
  delete process.env.NEWS_READER_MODE;
  console.log("ok - source policies keep full, excerpt, summary and permission-limited content separate");

  // 5. Authorized school uses the Sidearm detail API and caches the full story.
  store.clearNewsContentMemory();
  articleService.clearArticleServiceMemory();
  const sidearmUrl = "https://gozips.com/news/2027/1/2/sidearm-api-test";
  const sidearmItem = {
    id: "akron-987654",
    schoolId: "akron",
    title: "Sidearm API Story",
    summary: "Feed teaser for the card.",
    publishedAt: "2027-01-02T10:00:00.000Z",
    url: sidearmUrl,
    imageUrl: "https://gozips.com/images/lead.jpg",
    author: "Jane Doe",
  };
  store.rememberNewsItems("akron", [sidearmItem]);
  const sidearmBody = `<h2>Coach's take</h2><p>${"Complete story paragraph. ".repeat(18)}SIDEARM_FULL_SENTINEL</p><ul><li>First key</li><li>Second key</li></ul><figure><img src="/images/practice.jpg" alt="Practice"><figcaption>Practice photo</figcaption></figure><script>window.bad = true;</script>`;
  const sidearmCalls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    sidearmCalls.push(url);
    if (url === "https://gozips.com/api/v2/stories/987654") {
      return new Response(
        JSON.stringify({
          contentId: 987654,
          contentTitle: "Sidearm API Story",
          byline: "By Jane Doe",
          contentDate: "2027-01-02T10:00:00",
          imageSourceFullUrl: "https://gozips.com/images/lead.jpg",
          content: sidearmBody,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    throw new Error(`unexpected publisher request: ${url}`);
  }) as typeof fetch;
  const sidearmArticle = await articleService.fetchArticle(sidearmUrl);
  check(sidearmArticle?.fullText === true, "Sidearm detail API returns the complete authorized story");
  check(sidearmArticle?.contentSource === "sidearm-api" && sidearmArticle.sourcePolicy === "authorized-full");
  check(sidearmArticle?.summaryOnly === false && sidearmArticle.partialReason === undefined);
  check(sidearmArticle?.title === "Sidearm API Story");
  check(sidearmArticle?.author === "Jane Doe");
  check(sidearmArticle?.publishedAt === "2027-01-02T10:00:00.000Z");
  check(sidearmArticle?.imageUrl === "https://gozips.com/images/lead.jpg");
  check(sidearmArticle?.blocks.some((block) => block.type === "heading" && block.text === "Coach's take"));
  check(sidearmArticle?.blocks.some((block) => block.type === "list" && block.items.length === 2));
  const sidearmFigure = sidearmArticle?.blocks.find((block) => block.type === "image");
  check(sidearmFigure?.type === "image" && sidearmFigure.src === "https://gozips.com/images/practice.jpg");
  check(sidearmFigure?.type === "image" && sidearmFigure.caption === "Practice photo");
  check(!JSON.stringify(sidearmArticle?.blocks ?? []).includes("window.bad"), "Sidearm HTML is sanitized");
  check(sidearmCalls.length === 1 && sidearmCalls[0].includes("/api/v2/stories/987654"), "no page request is made when the Sidearm API works");

  const cachedSidearmArticle = await articleService.fetchArticle(sidearmUrl);
  check(cachedSidearmArticle?.fullText === true && sidearmCalls.length === 1, "saved full story loads from cache immediately");
  console.log("ok - authorized school reader uses Sidearm detail API and reuses saved full content");

  // 6. Non-authorized sources never trigger a publisher fetch.
  const noFetchCalls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    noFetchCalls.push(String(input));
    throw new Error("non-authorized publisher must not be fetched");
  }) as typeof fetch;
  store.clearNewsContentMemory();
  articleService.clearArticleServiceMemory();
  const nonAuthorizedCases = [
    {
      sourceId: "yahoo",
      url: "https://sports.yahoo.com/college-football/policy-yahoo/",
      title: "Yahoo policy story",
      policy: "awaiting-permission",
      reason: "permission",
    },
    {
      sourceId: "cbs",
      url: "https://www.cbssports.com/college-football/news/policy-cbs/",
      title: "CBS policy story",
      policy: "feed-excerpt",
      reason: "excerpt",
    },
    {
      sourceId: "espn",
      url: "https://news.google.com/rss/articles/policy-espn",
      title: "ESPN policy story",
      policy: "summary-only",
      reason: "summary",
    },
  ];
  store.rememberNewsItems(
    "espn",
    nonAuthorizedCases
      .filter((entry) => entry.sourceId === "espn")
      .map((entry) => ({
        id: "national-espn-policy",
        schoolId: "national",
        source: "ESPN",
        external: true,
        title: entry.title,
        summary: "National college sports coverage from ESPN.",
        publishedAt: "2027-01-02T10:00:00.000Z",
        url: entry.url,
      })),
  );
  store.rememberNewsItems(
    "yahoo",
    nonAuthorizedCases
      .filter((entry) => entry.sourceId === "yahoo")
      .map((entry) => ({
        id: "national-yahoo-policy",
        schoolId: "national",
        source: "Yahoo Sports",
        external: true,
        title: entry.title,
        summary: "Yahoo card summary.",
        publishedAt: "2027-01-02T10:00:00.000Z",
        url: entry.url,
      })),
  );
  store.rememberNewsItems(
    "cbs",
    nonAuthorizedCases
      .filter((entry) => entry.sourceId === "cbs")
      .map((entry) => ({
        id: "national-cbs-policy",
        schoolId: "national",
        source: "CBS Sports",
        external: true,
        title: entry.title,
        summary: "CBS card summary.",
        publishedAt: "2027-01-02T10:00:00.000Z",
        url: entry.url,
      })),
  );
  for (const sourceId of ["yahoo", "cbs", "espn"]) await store.hydrateSourceArticles(sourceId);
  for (const entry of nonAuthorizedCases) {
    const article = await articleService.fetchArticle(entry.url);
    check(article?.fullText === false, `${entry.sourceId} does not return full text`);
    check(article?.sourcePolicy === entry.policy, `${entry.sourceId} carries its source policy`);
    check(article?.partialReason === entry.reason, `${entry.sourceId} explains the permitted fallback`);
  }
  check(noFetchCalls.length === 0, "Yahoo, CBS and ESPN never trigger a publisher request");
  console.log("ok - feed-excerpt, summary-only and awaiting-permission sources never trigger publisher fetches");

  // 7. Authorized full sources stay capped by NEWS_READER_MODE=summary.
  globalThis.fetch = (async () => {
    throw new Error("legacy summary cap must not fetch a publisher page");
  }) as typeof fetch;
  store.clearNewsContentMemory();
  articleService.clearArticleServiceMemory();
  await store.hydrateSourceArticles("akron");
  const capUrl = "https://gozips.com/news/2027/1/2/feed-excerpt-only";
  store.rememberNewsItems("akron", [
    {
      id: "akron-111222",
      schoolId: "akron",
      title: "Capped school story",
      summary: "School card summary.",
      publishedAt: "2027-01-02T12:00:00.000Z",
      url: capUrl,
    },
  ]);
  process.env.NEWS_READER_MODE = "summary";
  const cappedArticle = await articleService.fetchArticle(capUrl);
  delete process.env.NEWS_READER_MODE;
  check(cappedArticle?.fullText === false, "emergency summary cap disables full page/API reading");
  check(cappedArticle?.partialReason === "excerpt", "capped authorized source shows its feed excerpt");
  console.log("ok - NEWS_READER_MODE=summary is only an emergency cap, not unrestricted full-text mode");

  // 8. Policy config exposes the verified RSS availability audit to callers.
  check(getNewsSourceById("bythebelt")?.rssContent === "full");
  check(getNewsSourceById("gozips" as string) === undefined);
  console.log(`All native reader ingestion checks passed (${checks} assertions).`);
}

try {
  await run();
} finally {
  delete process.env.NEWS_READER_MODE;
  globalThis.fetch = originalFetch;
  fs.rmSync(tempDir, { recursive: true, force: true });
}
