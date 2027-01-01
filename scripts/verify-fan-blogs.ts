/**
 * Checks for MACtion Media:
 * - fan blog RSS parsing and block cleaning (no scripts, promo text or
 *   images from other hosts; preview word cap);
 * - per-source live, stale and unavailable status;
 * - the saved-post archive keeps old posts and their original URLs, both in
 *   SQLite and in the in-memory fallback;
 * - the two /api/fan-blogs routes answer on a real server with fixtures;
 * - the podcast list keeps the archive and uses valid links.
 *
 * No external network is used. Run with:
 *   npx tsx scripts/verify-fan-blogs.ts
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FanBlogBlock, FanBlogFeedResponse, FanBlogPost } from "@shared/fanBlogs";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maction-fanblogs-"));
process.env.DATA_DB_PATH = path.join(tempDir, "fanblogs.sqlite");
delete process.env.FAN_BLOG_TEST_FIXTURES;

const sqlite = await import("../server/lib/sqliteDb");
const fanBlogs = await import("../server/services/fanBlogService");
const shared = await import("../shared/fanBlogs");
const { MAC_PODCASTS } = await import("../client/src/data/macPodcasts");
const { PODCAST_FEEDS } = await import("../shared/podcasts");

const substackSource = shared.FAN_BLOG_SOURCE_CONFIGS.find(
  (source) => source.id === "ballstate-of-the-union",
)!;
const mediumSource = shared.FAN_BLOG_SOURCE_CONFIGS.find(
  (source) => source.id === "bg-football-talk",
)!;
assert.ok(substackSource && mediumSource, "the two real fan blog sources are configured");
assert.equal(shared.FAN_BLOG_SOURCE_CONFIGS.length, 2, "no extra or placeholder source was added");

interface FeedItem {
  title: string;
  link: string;
  pubDate: string;
  creator?: string;
  content: string;
}

function rss(items: FeedItem[]): string {
  const body = items
    .map(
      (item) =>
        `<item><title><![CDATA[${item.title}]]></title>` +
        `<link>${item.link}</link>` +
        `<pubDate>${item.pubDate}</pubDate>` +
        `<dc:creator><![CDATA[${item.creator ?? "Test Author"}]]></dc:creator>` +
        `<content:encoded><![CDATA[${item.content}]]></content:encoded></item>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
<channel><title>Test fan blog</title><link>https://example.test/</link>${body}</channel></rss>`;
}

const substackContent = `
<p>First real paragraph about the Cardinals.</p>
<script>alert("bad script")</script>
<p>Thanks for reading Ball State of the Union! Subscribe for free to receive new posts.</p>
<p>Second paragraph with <a href="https://evil.example/x">a link</a>.</p>
<figure><img src="https://substackcdn.com/image/fetch/abc.jpg" alt="Players" /><figcaption>Caption here</figcaption></figure>
<img src="https://evil.example/tracker.png" alt="bad image" />
<img src="http://substackcdn.com/insecure.jpg" alt="http image" />
<blockquote>A quote to keep.</blockquote>
<ul><li>Point one</li><li>Share</li></ul>
<p>Final wrap paragraph.</p>
`;

const substackAlphaXml = rss([
  {
    title: "Cardinals Win Opener",
    link: "https://ballstateoftheunion.substack.com/p/cardinals-win-opener?source=rss-test&utm_source=x",
    pubDate: "Mon, 21 Dec 2026 15:00:00 GMT",
    creator: "Union Writer",
    content: substackContent,
  },
]);

const substackBetaXml = rss([
  {
    title: "Cardinals Add Transfer",
    link: "https://ballstateoftheunion.substack.com/p/cardinals-add-transfer",
    pubDate: "Tue, 22 Dec 2026 15:00:00 GMT",
    creator: "Union Writer",
    content: "<p>A newer story about a transfer.</p>",
  },
]);

const mediumContent = `
<p>Falcons story paragraph.</p>
<img src="https://medium.com/_/stat?event=post.clientViewed" alt="pixel" />
<figure><img src="https://miro.medium.com/v2/photo.jpg" alt="Falcon" /><figcaption>Falcons photo</figcaption></figure>
<p>Read more</p>
`;

const mediumXml = rss([
  {
    title: "Falcons Bowl Preview",
    link: "https://medium.com/@bgfootballtalk/falcons-bowl-preview-abc123?source=rss-1",
    pubDate: "Sat, 20 Dec 2026 12:00:00 GMT",
    creator: "BG Talk",
    content: mediumContent,
  },
  {
    title: "Off-site copy",
    link: "https://evil.example/not-medium",
    pubDate: "Sat, 20 Dec 2026 10:00:00 GMT",
    content: "<p>This item is from a host we do not allow.</p>",
  },
]);

type ImageBlock = Extract<FanBlogBlock, { type: "image" }>;
type ListBlock = Extract<FanBlogBlock, { type: "list" }>;

function blocksWords(blocks: FanBlogBlock[]): number {
  return blocks.reduce((total, block) => {
    if (block.type === "image") return total;
    const text = block.type === "list" ? block.items.join(" ") : block.text;
    return total + text.split(/\s+/).filter(Boolean).length;
  }, 0);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function run(): Promise<void> {
  // -------------------------------------------------------------------------
  // 1. RSS parsing and block cleaning.
  // -------------------------------------------------------------------------
  const parsed = fanBlogs.parseFeed(substackAlphaXml, substackSource);
  assert.equal(parsed.length, 1, "one valid RSS item becomes one post");
  const post = parsed[0];
  assert.equal(post.slug, "cardinals-win-opener");
  assert.equal(
    post.url,
    "https://ballstateoftheunion.substack.com/p/cardinals-win-opener",
    "the original post link is kept and tracking parameters are removed",
  );
  assert.equal(post.author, "Union Writer");
  const flatText = JSON.stringify(post.blocks);
  assert.match(flatText, /First real paragraph/);
  assert.match(flatText, /Second paragraph/);
  assert.doesNotMatch(flatText, /bad script|alert\(/, "script content is removed");
  assert.doesNotMatch(flatText, /Thanks for reading|Subscribe for free/, "promo text is removed");
  assert.doesNotMatch(flatText, /Share/, "promo list items are removed");
  const images = post.blocks.filter((block): block is ImageBlock => block.type === "image");
  assert.equal(images.length, 1, "only the allowed HTTPS image is kept");
  assert.equal(images[0].src, "https://substackcdn.com/image/fetch/abc.jpg");
  assert.equal(images[0].alt, "Players");
  const list = post.blocks.find((block): block is ListBlock => block.type === "list");
  assert.deepEqual(list?.items, ["Point one"]);
  assert.ok(
    post.blocks.some((block) => block.type === "quote" && block.text === "A quote to keep."),
    "a quote block is kept",
  );
  assert.ok(
    post.blocks.some((block) => block.type === "paragraph" && block.text === "Final wrap paragraph."),
  );

  const mediumPosts = fanBlogs.parseFeed(mediumXml, mediumSource);
  assert.equal(mediumPosts.length, 1, "a post link from an unknown host is skipped");
  const mediumImages = mediumPosts[0].blocks.filter(
    (block): block is ImageBlock => block.type === "image",
  );
  assert.equal(mediumImages.length, 1, "the Medium view counter pixel is not an image");
  assert.equal(mediumImages[0].src, "https://miro.medium.com/v2/photo.jpg");
  assert.equal(
    mediumPosts[0].url,
    "https://medium.com/@bgfootballtalk/falcons-bowl-preview-abc123",
  );
  assert.equal(
    mediumPosts[0].blocks.some((block) => block.type === "paragraph" && /Read more/.test(block.text)),
    false,
    "promo paragraph is removed",
  );
  console.log("ok - RSS parsing keeps feed text and allowed images, and drops scripts and promo");

  // -------------------------------------------------------------------------
  // 2. The in-app reader shows a preview, not a full copy of the post.
  // -------------------------------------------------------------------------
  const longParagraphs = Array.from(
    { length: 300 },
    (_value, index) => `<p>word${index} ${"story ".repeat(15)}end${index}.</p>`,
  ).join("");
  const longBlocks = fanBlogs.htmlToBlocks(longParagraphs, "Long Post", substackSource);
  const longWords = blocksWords(longBlocks);
  assert.ok(longWords > 0 && longWords <= 1205, `preview stays near 1200 words (got ${longWords})`);
  const lastBlock = longBlocks[longBlocks.length - 1];
  assert.ok(
    lastBlock && lastBlock.type !== "image" && lastBlock.type !== "list" && lastBlock.text.endsWith("…"),
    "the cut paragraph ends with an ellipsis",
  );
  console.log("ok - the in-app reader keeps a preview of about 1200 words");

  // -------------------------------------------------------------------------
  // 3. Live feed, per-source status and the SQLite archive.
  // -------------------------------------------------------------------------
  const feedXmls = new Map<string, string>([
    [substackSource.feedUrl, substackAlphaXml],
    [mediumSource.feedUrl, mediumXml],
  ]);
  const failing = new Set<string>();
  fanBlogs.setFanBlogFetcher(async (input) => {
    if (failing.has(input)) return new Response("down", { status: 503 });
    const xml = feedXmls.get(input);
    if (!xml) return new Response("missing", { status: 404 });
    return new Response(xml, { status: 200, headers: { "content-type": "application/rss+xml" } });
  });

  let feed = await fanBlogs.getFanBlogsFeed();
  assert.equal(feed.stale, false);
  assert.deepEqual(feed.unavailableSources, []);
  assert.equal(feed.sourceStatus.length, 2);
  assert.ok(
    feed.sourceStatus.every((status) => status.state === "live" && typeof status.lastSuccessAt === "string"),
    "each live source reports when its feed was read",
  );
  assert.deepEqual(
    feed.posts.map((item) => item.sourceId).sort(),
    [substackSource.id, mediumSource.id],
    "both real sources return their posts",
  );
  assert.equal(feed.posts[0].title, "Cardinals Win Opener", "newest post comes first");
  assert.equal(feed.posts[0].blocks, undefined, "the list holds summaries, not full blocks");

  assert.equal(await sqlite.initDatabase(), true, "the durable store is open for the fan blog archive check");
  const archivedCount = Number(
    (await sqlite.dbGet<{ count: number }>("SELECT COUNT(*) AS count FROM fan_blog_posts"))?.count ?? 0,
  );
  assert.equal(archivedCount, 2, "each post from the feed is saved in the archive");

  // The old post rotates out of the RSS feed.
  feedXmls.set(substackSource.feedUrl, substackBetaXml);
  fanBlogs.resetFanBlogMemoryForTests();
  // A cold start serves the saved archive at once and refreshes in the background.
  feed = await fanBlogs.getFanBlogsFeed();
  assert.ok(
    feed.posts.some((item) => item.slug === "cardinals-win-opener"),
    "saved posts appear immediately while the feed refreshes in the background",
  );
  assert.equal(
    feed.sourceStatus.find((status) => status.id === substackSource.id)?.state,
    "stale",
    "saved posts are marked stale until the background refresh finishes",
  );
  const coldStartNewPost = await fanBlogs.getFanBlogPost(
    substackSource.id,
    "cardinals-add-transfer",
  );
  assert.ok(coldStartNewPost, "a new shared post opens on a cold start after one refresh");
  assert.notEqual(coldStartNewPost?.archived, true, "the new shared post comes from the live feed");
  // Wait for the forced refresh, which joins any refresh already running.
  feed = await fanBlogs.getFanBlogsFeed({ force: true });
  assert.equal(
    feed.posts.some((item) => item.slug === "cardinals-win-opener"),
    false,
    "the rotated post leaves the latest list after the refresh",
  );
  const oldPost = await fanBlogs.getFanBlogPost(substackSource.id, "cardinals-win-opener");
  assert.ok(oldPost, "a post that rotated out of the feed still opens");
  assert.equal(oldPost?.archived, true);
  assert.equal(
    oldPost?.url,
    "https://ballstateoftheunion.substack.com/p/cardinals-win-opener",
    "the saved post keeps its original article URL",
  );
  assert.ok((oldPost?.blocks.length ?? 0) > 0, "the saved post keeps its text blocks");
  console.log("ok - live feeds save posts, and old links still open after RSS rotation");

  // -------------------------------------------------------------------------
  // 4. Per-source failure: stale saved posts, then unavailable.
  // -------------------------------------------------------------------------
  fanBlogs.resetFanBlogMemoryForTests();
  failing.add(mediumSource.feedUrl);
  feed = await fanBlogs.getFanBlogsFeed({ force: true });
  const mediumStatus = feed.sourceStatus.find((status) => status.id === mediumSource.id);
  const substackStatus = feed.sourceStatus.find((status) => status.id === substackSource.id);
  assert.equal(substackStatus?.state, "live");
  assert.equal(mediumStatus?.state, "stale", "a failed feed with saved posts is stale");
  assert.equal(typeof mediumStatus?.lastSuccessAt, "string");
  assert.equal(feed.stale, true);
  assert.deepEqual(feed.unavailableSources, []);
  const staleMediumPost = feed.posts.find((item) => item.sourceId === mediumSource.id);
  assert.equal(staleMediumPost?.archived, true, "saved posts stay visible when a feed fails");
  assert.equal(staleMediumPost?.url, "https://medium.com/@bgfootballtalk/falcons-bowl-preview-abc123");

  await sqlite.dbRun("DELETE FROM fan_blog_posts WHERE source_id = ?", [mediumSource.id]);
  fanBlogs.resetFanBlogMemoryForTests();
  feed = await fanBlogs.getFanBlogsFeed({ force: true });
  const goneStatus = feed.sourceStatus.find((status) => status.id === mediumSource.id);
  assert.equal(goneStatus?.state, "unavailable", "a failed feed with no saved posts is unavailable");
  assert.deepEqual(feed.unavailableSources, [mediumSource.name]);
  assert.equal(feed.stale, true, "an unavailable source marks the feed as not fully fresh");
  failing.delete(mediumSource.feedUrl);
  console.log("ok - per-source status names the blog that failed and shows stale or unavailable");

  // -------------------------------------------------------------------------
  // 5. In-memory archive fallback when the database is not available.
  // -------------------------------------------------------------------------
  await sqlite.closeDatabase();
  const notAFolder = path.join(tempDir, "not-a-folder");
  fs.writeFileSync(notAFolder, "x");
  process.env.DATA_DB_PATH = path.join(notAFolder, "fanblogs.sqlite");
  feedXmls.set(substackSource.feedUrl, substackAlphaXml);
  fanBlogs.resetFanBlogMemoryForTests({ archive: true });
  feed = await fanBlogs.getFanBlogsFeed();
  assert.equal(feed.sourceStatus.find((status) => status.id === substackSource.id)?.state, "live");
  feedXmls.set(substackSource.feedUrl, substackBetaXml);
  fanBlogs.resetFanBlogMemoryForTests({ archive: false });
  const memoryOldPost = await fanBlogs.getFanBlogPost(substackSource.id, "cardinals-win-opener");
  assert.equal(memoryOldPost?.archived, true, "the memory archive serves an old post");
  assert.equal(memoryOldPost?.url, "https://ballstateoftheunion.substack.com/p/cardinals-win-opener");
  process.env.DATA_DB_PATH = path.join(tempDir, "restored.sqlite");
  await sqlite.closeDatabase();
  console.log("ok - a bounded memory archive works when the database is not available");

  // -------------------------------------------------------------------------
  // 6. The two API routes on a real server, using feed fixtures (no network).
  // -------------------------------------------------------------------------
  const fixturesPath = path.join(tempDir, "fixtures.json");
  fs.writeFileSync(
    fixturesPath,
    JSON.stringify({
      [substackSource.feedUrl]: substackAlphaXml,
      [mediumSource.feedUrl]: mediumXml,
    }),
  );
  const port = 3112;
  const child = spawn(path.resolve("node_modules/.bin/tsx"), ["server/index.ts"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DB_PATH: path.join(tempDir, "api-server.sqlite"),
      FAN_BLOG_TEST_FIXTURES: fixturesPath,
      NODE_ENV: "development",
      VITE_ALLOWED_HOSTS: "localhost",
    },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  let serverLog = "";
  child.stdout?.on("data", (chunk) => {
    serverLog += String(chunk);
  });
  child.stderr?.on("data", (chunk) => {
    serverLog += String(chunk);
  });
  const stopServer = () => {
    try {
      if (child.pid) process.kill(-child.pid, "SIGTERM");
    } catch {
      // The server already exited.
    }
  };
  try {
    const deadline = Date.now() + 45_000;
    let ready = false;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) break;
      try {
        const probe = await fetch(`http://127.0.0.1:${port}/api/fan-blogs`);
        if (probe.ok) {
          ready = true;
          break;
        }
      } catch {
        // Keep waiting for the server to listen.
      }
      await sleep(500);
    }
    assert.ok(ready, `the test server started (log: ${serverLog.slice(-400)})`);

    const feedResponse = await fetch(`http://127.0.0.1:${port}/api/fan-blogs`);
    assert.equal(feedResponse.status, 200);
    const feedBody = (await feedResponse.json()) as FanBlogFeedResponse;
    assert.ok(Array.isArray(feedBody.sources) && feedBody.sources.length === 2);
    assert.ok(Array.isArray(feedBody.sourceStatus) && feedBody.sourceStatus.length === 2);
    assert.ok(feedBody.sourceStatus.every((status) => status.state === "live"));
    assert.ok(feedBody.posts.length >= 2);
    assert.equal(feedBody.stale, false);
    assert.deepEqual(feedBody.unavailableSources, []);

    const first = feedBody.posts.find((item) => item.sourceId === substackSource.id)!;
    assert.ok(first, "the feed route lists the Substack post");
    const postResponse = await fetch(
      `http://127.0.0.1:${port}/api/fan-blogs/${encodeURIComponent(first.sourceId)}/${encodeURIComponent(first.slug)}`,
    );
    assert.equal(postResponse.status, 200);
    const postBody = (await postResponse.json()) as { post: FanBlogPost };
    assert.equal(postBody.post.id, first.id);
    assert.ok(Array.isArray(postBody.post.blocks) && postBody.post.blocks.length > 0);
    assert.equal(postBody.post.url, first.url);

    const missingResponse = await fetch(
      `http://127.0.0.1:${port}/api/fan-blogs/${encodeURIComponent(substackSource.id)}/no-such-post`,
    );
    assert.equal(missingResponse.status, 404, "an unknown post answers 404");
    console.log("ok - /api/fan-blogs and /api/fan-blogs/:source/:slug answer correctly");
  } finally {
    stopServer();
    await sleep(500);
  }

  // -------------------------------------------------------------------------
  // 7. Podcast list data: active shows, the archive, and valid links.
  // -------------------------------------------------------------------------
  assert.equal(MAC_PODCASTS.length, 8);
  assert.equal(new Set(MAC_PODCASTS.map((podcast) => podcast.id)).size, MAC_PODCASTS.length);
  for (const podcast of MAC_PODCASTS) {
    assert.ok(
      podcast.category === "fan" || podcast.category === "school",
      `${podcast.id} is marked as a fan or school show`,
    );
  }
  assert.deepEqual(
    MAC_PODCASTS.filter((podcast) => podcast.category === "fan")
      .map((podcast) => podcast.id)
      .sort(),
    [
      "ballstate-of-the-union-podcast",
      "mac-sports-connection",
      "midnight-blue-gold-launchpad",
    ],
    "fan podcasts stay on the fan side",
  );
  assert.deepEqual(
    MAC_PODCASTS.filter((podcast) => podcast.category === "school")
      .map((podcast) => podcast.id)
      .sort(),
    [
      "bgsu-ziggycast",
      "bobcattracks",
      "call-to-maction",
      "sportsbeat",
      "this-week-in-ball-state-sports",
    ],
    "school podcasts stay on the school side",
  );
  assert.equal(
    PODCAST_FEEDS["ballstate-of-the-union-podcast"],
    "https://anchor.fm/s/ff2439e8/podcast/rss",
    "the Ball State of the Union fan show uses its own feed",
  );
  const archived = MAC_PODCASTS.filter((podcast) => podcast.archived);
  assert.deepEqual(
    archived.map((podcast) => podcast.id),
    ["mac-sports-connection"],
    "only the ended MAC Sports Connection show is marked archived",
  );
  assert.ok(
    archived[0].links.some((link) => link.internal && link.url === "/podcast"),
    "the MAC Sports Connection archive page stays linked",
  );
  assert.deepEqual(
    Object.keys(PODCAST_FEEDS).sort(),
    MAC_PODCASTS.map((podcast) => podcast.id).sort(),
    "every listed podcast has one allowed RSS feed",
  );
  for (const [id, url] of Object.entries(PODCAST_FEEDS)) {
    assert.match(url, /^https:\/\//, `${id} feed URL uses HTTPS`);
  }
  for (const podcast of MAC_PODCASTS) {
    const inApp = podcast.links.find((link) => link.internal);
    assert.ok(inApp, `${podcast.id} has an in-app listening link`);
    const expectedPath = podcast.id === "mac-sports-connection"
      ? "/podcast"
      : `/podcasts/${podcast.id}`;
    assert.equal(inApp.url, expectedPath, `${podcast.id} in-app link opens its show page`);
    for (const link of podcast.links) {
      if (link.internal) {
        assert.ok(link.url.startsWith("/"), `${podcast.id} internal link is an app path`);
      } else {
        assert.match(link.url, /^https:\/\//, `${podcast.id} external link uses HTTPS`);
      }
    }
  }
  console.log("ok - podcast list keeps fan and school shows apart, with the archive, allowed feeds and in-app links");

  console.log("All fan blog and podcast checks passed.");
}

try {
  await run();
} finally {
  fanBlogs.setFanBlogFetcher(null);
  await sqlite.closeDatabase();
  fs.rmSync(tempDir, { recursive: true, force: true });
}
