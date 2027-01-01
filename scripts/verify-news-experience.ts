/**
 * Offline checks for the News & Multimedia experience:
 * - SIDEARM stories keep bylines, skip promo redirects and use same-site news redirects;
 * - duplicated and non-news stories are removed and sorting follows publication date;
 * - Western Michigan RSS keeps category, author and media images;
 * - the conference homepage component JSON becomes a clean conference feed;
 * - article metadata (author, site name, image, publication date) parses from
 *   meta tags, schema.org JSON-LD and the /news/ URL date;
 * - the filtered feed keeps conference stories, removes duplicates and sorts by date;
 * - share links use the in-app reader route for school and conference stories.
 *
 * No external network is used. Run with:
 *   npx tsx scripts/verify-news-experience.ts
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maction-news-experience-"));
process.env.DATA_DB_PATH = path.join(tempDir, "news.sqlite");
process.env.NEWS_READER_MODE = "summary";

const newsService = await import("../server/services/newsService");
const articleService = await import("../server/services/articleService");
const nationalService = await import("../server/services/nationalNewsService");
const fanBlogService = await import("../server/services/fanBlogService");
const sharedFanBlogs = await import("../shared/fanBlogs");
const sharedSchema = await import("../shared/schema");
const { filterAndPrioritizeNews, newsMatchesFollowing } = await import("../client/src/lib/newsFilter");
const { newsArticlePath, newsShareTarget } = await import("../client/src/lib/newsShare");

const originalFetch = globalThis.fetch;

function newsItem(overrides: Record<string, unknown>) {
  return sharedSchema.newsItemSchema.parse({
    id: "test-1",
    schoolId: "ohio",
    title: "Story",
    summary: "Summary",
    publishedAt: "2027-01-01T12:00:00.000Z",
    url: "https://ohiobobcats.com/news/2027/1/1/story",
    ...overrides,
  });
}

async function run(): Promise<void> {
  // 1. SIDEARM stories: bylines, redirects, duplicates and newest-first order.
  const stories = newsService.parseSidearmStories("bowlinggreen", "https://bgsufalcons.com", [
    {
      contentId: 1,
      contentTitle: "Older story",
      contentDate: "2026-12-30T10:00:00",
      contentUrl: "/news/2026/12/30/older",
      byline: "by Sam Hughes, BGSU Athletics",
    },
    {
      contentId: 2,
      contentTitle: "Newest story",
      contentDate: "2027-01-01T10:00:00",
      contentUrl: "/news/2027/1/1/newest?utm_source=rss",
      byline: "Harrison LaLone",
    },
    {
      contentId: 3,
      contentTitle: "Gameday promotion",
      contentDate: "2027-01-02T10:00:00",
      contentUrl: "/news/2027/1/2/promo",
      redirectAbsoluteUrl: "https://bgsufalcons.com/sports/2027/1/2/gameday",
    },
    {
      contentId: 4,
      contentTitle: "Same-site redirect",
      contentDate: "2026-12-31T10:00:00",
      contentUrl: "/news/2026/12/31/old-slug",
      redirectAbsoluteUrl: "/news/2026/12/31/new-slug",
    },
    {
      contentId: 5,
      contentTitle: "Duplicate newest",
      contentDate: "2027-01-01T09:00:00",
      contentUrl: "/news/2027/1/1/newest?utm_medium=email",
      byline: "",
    },
    {
      contentId: 6,
      contentTitle: "Another site",
      contentDate: "2027-01-03T10:00:00",
      contentUrl: "https://example.com/news/2027/1/3/elsewhere",
    },
  ]);
  assert.deepEqual(
    stories.map((item) => item.title),
    ["Newest story", "Same-site redirect", "Older story"],
    "stories stay newest first, with promo, duplicate and off-site records removed",
  );
  assert.equal(stories[0].author, "Harrison LaLone");
  assert.equal(stories[2].author, "Sam Hughes, BGSU Athletics", "a repeated 'by' prefix is removed");
  assert.equal(
    stories[1].url,
    "https://bgsufalcons.com/news/2026/12/31/new-slug",
    "a same-site /news/ redirect becomes the article address",
  );
  assert.equal(
    stories.every((item) => item.url?.startsWith("https://bgsufalcons.com/news/")),
    true,
    "school feeds contain only that school's news articles",
  );
  console.log("ok - SIDEARM stories keep bylines, filter promos and sort by publication date");

  // 2. Western Michigan RSS: category -> sport, author, media image and sorting.
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:dc="http://purl.org/dc/elements/1.1/">
<channel><title>WMU</title>
<item>
  <title><![CDATA[Older football story]]></title>
  <link>https://wmubroncos.com/news/2026/12/30/older</link>
  <pubDate>Wed, 30 Dec 2026 12:00:00 GMT</pubDate>
  <category><![CDATA[Football]]></category>
  <description><![CDATA[Older summary.]]></description>
</item>
<item>
  <title><![CDATA[Hockey wins in overtime]]></title>
  <link>https://wmubroncos.com/news/2027/1/1/hockey</link>
  <pubDate>Fri, 01 Jan 2027 12:00:00 GMT</pubDate>
  <dc:creator><![CDATA[by A. Bronco]]></dc:creator>
  <category><![CDATA[Men's Ice Hockey]]></category>
  <description><![CDATA[The Broncos scored in overtime.]]></description>
  <media:content url="https://wmubroncos.com/images/hockey.jpg?x=1&amp;y=2" />
</item>
</channel></rss>`;
  const rssItems = newsService.parseSchoolRssFeed(
    rss,
    "westernmichigan",
    "https://wmubroncos.com",
  );
  assert.equal(rssItems[0].title, "Hockey wins in overtime", "RSS items are sorted newest first");
  assert.equal(rssItems[0].sport, "Men's Ice Hockey", "the RSS category becomes the sport label");
  assert.equal(rssItems[0].author, "A. Bronco");
  assert.equal(rssItems[0].imageUrl, "https://wmubroncos.com/images/hockey.jpg?x=1&y=2");
  assert.equal(rssItems[1].sport, "Football");
  console.log("ok - WMU RSS keeps author, sport category and media image");

  // 3. Conference homepage component JSON.
  const embedded = JSON.stringify({
    type: "stories",
    data: [
      {
        id: 1,
        headline: "Old conference story",
        date: "2026-12-30T09:00:00",
        url: "/news/2026/12/30/old.aspx",
        sport: { title: "Football" },
        image: { url: "/images/old.jpg" },
      },
      {
        id: 2,
        headline: "New conference story",
        date: "2027-01-01T10:00:00",
        teaser: "<strong>MAC</strong> update from the conference office.",
        url: "/news/2026/12/28/new.aspx",
        sport: { title: "Wrestling" },
        image: { url: "/images/new.jpg" },
      },
      {
        id: 3,
        headline: "External link",
        date: "2027-01-02T10:00:00",
        url: "https://example.com/news/2027/1/2/external",
      },
      {
        id: 4,
        headline: "Duplicate conference story",
        date: "2027-01-01T09:00:00",
        url: "/news/2026/12/28/new.aspx",
      },
      {
        id: 5,
        headline: "Not a news page",
        date: "2027-01-03T10:00:00",
        url: "/sports/2027/1/3/page",
      },
    ],
  });
  const conferenceHtml = `<html><script>var component = ${embedded}; if (!("sidearmComponents" in window)) {}</script></html>`;
  const conferenceItems = newsService.parseConferenceHome(conferenceHtml);
  assert.equal(conferenceItems.length, 2);
  assert.equal(conferenceItems[0].title, "New conference story");
  assert.equal(conferenceItems[0].schoolId, "conference");
  assert.equal(conferenceItems[0].source, "Mid-American Conference");
  assert.equal(conferenceItems[0].sport, "Wrestling");
  assert.equal(conferenceItems[0].summary, "MAC update from the conference office.");
  assert.equal(conferenceItems[0].imageUrl, "https://getsomemaction.com/images/new.jpg");
  assert.equal(conferenceItems[1].title, "Old conference story");
  console.log("ok - conference homepage JSON becomes a clean conference feed");

  // 4. By The Belt keeps its author and stays newest first.
  const btbXml = `<?xml version="1.0"?><rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel>
<item>
  <title><![CDATA[Bowl preview]]></title>
  <link>https://www.bythebelt.com/bowl-preview/</link>
  <pubDate>Fri, 01 Jan 2027 02:30:00 GMT</pubDate>
  <dc:creator><![CDATA[J.H. Jimenez]]></dc:creator>
  <description><![CDATA[A look at the bowl matchup and what to watch.]]></description>
  <content:encoded><![CDATA[<p>Full preview text for the feed.</p>]]></content:encoded>
</item>
<item>
  <title><![CDATA[Older note]]></title>
  <link>https://www.bythebelt.com/older-note/</link>
  <pubDate>Thu, 31 Dec 2026 02:30:00 GMT</pubDate>
  <description><![CDATA[An older conference note.]]></description>
  <content:encoded><![CDATA[<p>Older text.</p>]]></content:encoded>
</item>
</channel></rss>`;
  const btbItems = newsService.parseByTheBeltFeed(btbXml);
  assert.equal(btbItems[0].title, "Bowl preview");
  assert.equal(btbItems[0].author, "J.H. Jimenez");
  assert.equal(btbItems[1].title, "Older note");
  console.log("ok - By The Belt feed keeps its author and publication order");

  // 5. Article metadata from meta tags and URL date.
  const sidearmHtml = `<html><head>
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
  const ghostHtml = `<html><head>
    <meta property="og:title" content="Bowl Preview">
    <meta property="og:image" content="https://storage.ghost.io/c/74/content/images/bowl.jpg">
    <script type="application/ld+json">
      {"@context":"https://schema.org","@type":"Article",
       "publisher":{"@type":"Organization","name":"By The Belt"},
       "author":{"@type":"Person","name":"J.H. Jimenez"},
       "datePublished":"2027-01-01T02:30:00.000Z",
       "image":"https://storage.ghost.io/c/74/content/images/bowl.jpg"}
    </script>
  </head><body>
    <div class="gh-content">
      <p>The Ohio Bobcats meet North Dakota State in the Arizona Bowl after a strong finish to the conference season.</p>
      <p>The preview looks at both offenses, the special teams battle and the players who could decide the game late.</p>
    </div>
  </body></html>`;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    const html = url.includes("bythebelt.com") ? ghostHtml : sidearmHtml;
    return new Response(html, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }) as typeof fetch;
  const sidearmArticle = await articleService.fetchArticle(
    "https://bgsufalcons.com/news/2026/12/31/falcons-win-late",
  );
  assert.ok(sidearmArticle);
  assert.equal(sidearmArticle.author, "Sam Hughes, BGSU Athletics");
  assert.equal(sidearmArticle.siteName, "Bowling Green State University Athletics");
  assert.equal(sidearmArticle.publishedAt, "2026-12-31T12:00:00.000Z");
  assert.equal(sidearmArticle.imageUrl, "https://images.sidearmdev.com/photo.jpg?x=1&y=2");
  assert.equal(sidearmArticle.summaryOnly, true);
  const ghostArticle = await articleService.fetchArticle(
    "https://www.bythebelt.com/bowl-preview/",
  );
  assert.ok(ghostArticle);
  assert.equal(ghostArticle.author, "J.H. Jimenez");
  assert.equal(ghostArticle.siteName, "By The Belt");
  assert.equal(ghostArticle.publishedAt, "2027-01-01T02:30:00.000Z");
  assert.equal(ghostArticle.imageUrl, "https://storage.ghost.io/c/74/content/images/bowl.jpg");
  console.log("ok - articles keep author, source, publication date and lead image");

  // 6. The feed filter keeps the conference and sorts by publication date.
  const feed = [
    newsItem({
      id: "old",
      schoolId: "ohio",
      title: "Old Ohio story",
      url: "https://ohiobobcats.com/news/2026/12/30/old",
      publishedAt: "2026-12-30T12:00:00.000Z",
    }),
    newsItem({
      id: "conference",
      schoolId: "conference",
      source: "Mid-American Conference",
      title: "Conference story",
      url: "https://getsomemaction.com/news/2027/1/1/conf",
      publishedAt: "2027-01-01T12:00:00.000Z",
    }),
    newsItem({
      id: "duplicate",
      schoolId: "ohio",
      title: "Old Ohio story duplicate",
      url: "https://www.ohiobobcats.com/news/2026/12/30/old?utm_source=feed",
      publishedAt: "2026-12-30T12:00:00.000Z",
    }),
    newsItem({
      id: "new",
      schoolId: "ohio",
      title: "New Ohio story",
      url: "https://ohiobobcats.com/news/2027/1/2/new",
      publishedAt: "2027-01-02T12:00:00.000Z",
    }),
  ];
  const filtered = filterAndPrioritizeNews(feed, { schools: ["ohio"], sports: [] });
  assert.deepEqual(
    filtered.map((item) => item.id),
    ["new", "conference", "old"],
    "duplicates are removed, newest date first, and the conference stays visible",
  );
  assert.equal(
    newsMatchesFollowing({ schoolId: "conference", sport: "Football" }, ["ohio"], []),
    true,
    "a conference story matches a reader who follows one school",
  );
  console.log("ok - feed filter deduplicates, sorts by date and keeps conference stories");

  // 7. Share links for in-app articles and external stories.
  const inAppShare = newsShareTarget({
    url: "https://bgsufalcons.com/news/2026/12/31/falcons-win-late",
    external: false,
  });
  assert.equal(
    inAppShare,
    `/news/article?url=${encodeURIComponent("https://bgsufalcons.com/news/2026/12/31/falcons-win-late")}`,
    "school and conference stories share an in-app article link",
  );
  assert.equal(newsArticlePath("javascript:alert(1)"), "/news", "only web URLs become article links");
  assert.equal(
    newsShareTarget({ url: "https://www.espn.com/story", external: true }),
    "https://www.espn.com/story",
    "external outlet stories share the outlet link",
  );
  console.log("ok - sharing produces a working article or outlet link");

  // 8. National cache-first: a fresh cache does not hit providers again.
  const outlet = (await import("../shared/nationalNews")).NATIONAL_NEWS_OUTLETS.find(
    (entry) => entry.id === "cbs",
  )!;
  let providerCalls = 0;
  nationalService.setNationalNewsFetcher(async (url) => {
    providerCalls += 1;
    if (url === outlet.feedUrls[0]) {
      return `<?xml version="1.0"?><rss version="2.0"><channel><title>CBS</title>
        <item><title>Ball State football adds a transfer</title>
        <link>https://www.cbssports.com/college-football/news/ball-state-transfer/</link>
        <pubDate>${new Date().toUTCString()}</pubDate>
        <description>Ball State added a transfer on Tuesday.</description></item></channel></rss>`;
    }
    return `<?xml version="1.0"?><rss version="2.0"><channel><title>Empty</title></channel></rss>`;
  });
  const fresh = await nationalService.fetchNationalNews({ force: true });
  assert.ok(fresh.length >= 1, "a forced national refresh collects fresh stories");
  const callsAfterForce = providerCalls;
  const cached = await nationalService.fetchNationalNews();
  assert.equal(cached.length, fresh.length);
  assert.equal(providerCalls, callsAfterForce, "a fresh cache answers without provider calls");
  assert.equal(typeof nationalService.getNationalNewsLastSuccessAt(), "string");
  nationalService.setNationalNewsFetcher(null);
  console.log("ok - national news uses its fresh cache before network calls");

  // 9. Fan blog author fallback uses the standard RSS <author> element.
  const blogSource = sharedFanBlogs.FAN_BLOG_SOURCE_CONFIGS[0];
  const blogXml = `<?xml version="1.0"?><rss version="2.0"><channel><title>Blog</title>
    <item>
      <title><![CDATA[Cardinals notebook]]></title>
      <link>https://ballstateoftheunion.substack.com/p/cardinals-notebook</link>
      <pubDate>Fri, 01 Jan 2027 12:00:00 GMT</pubDate>
      <author>Mike Writer</author>
      <description><![CDATA[<p>A closer look at the Ball State roster and the week ahead.</p>]]></description>
    </item></channel></rss>`;
  const blogPosts = fanBlogService.parseFeed(blogXml, blogSource);
  assert.equal(blogPosts[0].author, "Mike Writer");
  console.log("ok - fan blog RSS falls back to the standard author tag");

  console.log("All News & Multimedia experience checks passed.");
}

try {
  await run();
} finally {
  globalThis.fetch = originalFetch;
  nationalService.setNationalNewsFetcher(null);
  fs.rmSync(tempDir, { recursive: true, force: true });
}
