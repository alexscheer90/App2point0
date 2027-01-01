/**
 * Checks for the National Media news feed:
 * - keyword filter keeps MAC stories and drops other stories;
 * - short place names only count with a sport word (Buffalo Bills, Toledo Blade);
 * - only the listed outlets stay in the feed;
 * - direct outlet feeds and Google News feeds parse and filter correctly;
 * - old stories are dropped;
 * - non-revenue sports are classified, including field hockey vs hockey;
 * - active MAC affiliates are recognised in their MAC sports and dates;
 * - a partial or empty refresh preserves the last good national stories;
 * - one failing outlet does not stop the feed;
 * - national stories stay out of school news and are marked external.
 *
 * No external network is used. Run with:
 *   npx tsx scripts/verify-national-news.ts
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "maction-national-"));
process.env.DATA_DB_PATH = path.join(tempDir, "national.sqlite");

const shared = await import("../shared/nationalNews");
const service = await import("../server/services/nationalNewsService");
const newsService = await import("../server/services/newsService");

/** An RFC 2822 date some days before now, so the recency check stays stable. */
function rfcDaysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toUTCString();
}

async function run(): Promise<void> {
  // 1. Keyword filter: MAC stories match.
  const keep: [string, string | undefined][] = [
    ["Toledo beats Buffalo for MAC championship", "toledo"],
    ["Ball State hires a new football coach", "ballstate"],
    ["Mid-American Conference announces 2027 schedule", undefined],
    ["Central Michigan fires its coach after 2-10 season", "centralmichigan"],
    ["Miami (OH) stuns Kent State in MAC basketball", "miamioh"],
    ["UMass will join the Mid-American Conference", "massachusetts"],
    ["Eastern Michigan football lands a transfer quarterback", "easternmichigan"],
    ["Bowling Green football hires offensive coordinator", "bowlinggreen"],
    ["Western Michigan wins the MAC West", "westernmichigan"],
    ["Akron Zips fall in the MAC tournament", "akron"],
    ["Ohio Bobcats football adds two commits", "ohio"],
    ["Chippewas rally past Rockets", "centralmichigan"],
    ["National analyst: MACtion is the best weeknight football", undefined],
    ["Miami (Ohio) RedHawks guard earns All-MAC honors", "miamioh"],
    ["Buffalo football hires a new coach", "buffalo"],
    [
      "Toledo: Mike Jacobs is planning to hire Anthony Soto as the new offensive coordinator for the Rockets",
      "toledo",
    ],
    ["Toledo reportedly planning hire Anthony Soto as offensive coordinator", "toledo"],
  ];
  for (const [title, schoolId] of keep) {
    const result = shared.matchMacStory(title);
    assert.equal(result.matched, true, `should keep: ${title}`);
    assert.equal(result.schoolId, schoolId, `school id for: ${title}`);
  }
  assert.equal(
    shared.matchMacStory("Toledo beats Buffalo in MAC football championship").sport,
    "Football",
  );
  console.log("ok - MAC keywords match conference names, school names and nicknames");

  // 2. Keyword filter: other stories do not match.
  const drop = [
    "Ohio State beats Michigan in football",
    "Miami Hurricanes basketball wins ACC opener",
    "Buffalo Bills sign a quarterback",
    "Buffalo Sabres trade a defenseman",
    "Toledo Blade names new sports editor",
    "MAC cosmetics launches a new lipstick line",
    "Massachusetts state football playoffs begin",
    "Pete Thamel reports on Georgia recruiting",
    "Central Florida basketball wins at home",
    "Wild weekend across college football",
    "Illinois vs. Seattle Preview: Illini, Redhawks Put Win Streaks on Line Tuesday",
    "Broncos Won't Mind their Slide in NFL Power Ranking Roundup, They Are in the Playoffs",
    "UAlbany Great Danes vs. UMass Lowell River Hawks: Game Highlights",
    "UMass Lowell men's basketball wins America East opener",
    "University of Massachusetts Boston hockey wins",
  ];
  for (const title of drop) {
    const result = shared.matchMacStory(title);
    assert.equal(result.matched, false, `should drop: ${title}`);
  }
  console.log("ok - unrelated stories are dropped, including short place names");

  // 3. Outlet allowlist for Google News source names.
  assert.equal(shared.outletForGoogleSource("ESPN")?.name, "ESPN");
  assert.equal(shared.outletForGoogleSource("AP News")?.name, "AP News");
  assert.equal(shared.outletForGoogleSource("CBS Sports")?.name, "CBS Sports");
  assert.equal(shared.outletForGoogleSource("Yahoo Sports")?.name, "Yahoo Sports");
  assert.equal(shared.outletForGoogleSource("Athlon Sports")?.name, "Athlon Sports");
  assert.equal(shared.outletForGoogleSource("FootballScoop.com")?.name, "FootballScoop");
  assert.equal(shared.outletForGoogleSource("247Sports")?.name, "247Sports");
  assert.equal(shared.outletForGoogleSource("On3")?.name, "On3");
  assert.equal(shared.outletForGoogleSource("Ball State University Athletics"), undefined);
  assert.equal(shared.outletForGoogleSource("Mid-American Conference"), undefined);
  assert.equal(shared.outletForGoogleSource("The New York Times"), undefined);
  assert.ok(
    shared.NATIONAL_NEWS_GOOGLE_QUERIES.some((query) =>
      query.includes("site:footballscoop.com") && query.includes("coordinator"),
    ),
    "a Google News search covers coaching hires and staff changes",
  );
  console.log("ok - only the listed national outlets stay in the feed");

  // 4. Direct outlet RSS parsing.
  const cbs = shared.NATIONAL_NEWS_OUTLETS.find((outlet) => outlet.id === "cbs")!;
  const directXml = `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
<channel><title>CBS Sports Headlines</title>
<item>
  <title>Ball State hires a new football coach</title>
  <link>https://www.cbssports.com/college-football/news/ball-state-hire/</link>
  <description><![CDATA[<p>Ball State named a new head football coach on Tuesday.</p>]]></description>
  <pubDate>${rfcDaysAgo(0)}</pubDate>
  <dc:creator><![CDATA[By Sam Hughes]]></dc:creator>
  <media:content url="https://sports.cbsimg.net/images/ball-state.jpg" />
</item>
<item>
  <title>Best promo code for tonight&apos;s NBA slate</title>
  <link>https://www.cbssports.com/prediction/news/promo/</link>
  <description>New users can claim a bonus.</description>
  <pubDate>${rfcDaysAgo(0)}</pubDate>
</item>
<item>
  <title>Toledo rallies past Buffalo in the MAC championship game</title>
  <link>https://www.cbssports.com/college-football/news/toledo-mac-title/</link>
  <description>Toledo won its 13th MAC championship.</description>
  <pubDate>${rfcDaysAgo(2)}</pubDate>
</item>
<item>
  <title>Ball State bowl win from an old season</title>
  <link>https://www.cbssports.com/college-football/news/old-ball-state/</link>
  <description>An old story that is too old for the feed.</description>
  <pubDate>${rfcDaysAgo(shared.NATIONAL_NEWS_MAX_AGE_DAYS + 10)}</pubDate>
</item>
</channel></rss>`;
  const direct = service.parseNationalFeed(directXml, cbs);
  assert.equal(direct.length, 2, "only the recent MAC stories from the outlet feed stay");
  assert.equal(direct[0].source, "CBS Sports");
  assert.equal(direct[0].schoolId, "ballstate");
  assert.equal(direct[0].external, true);
  assert.equal(direct[0].sport, "Football");
  assert.equal(direct[0].author, "Sam Hughes", "a feed byline is kept for the article card");
  assert.equal(direct[0].imageUrl, "https://sports.cbsimg.net/images/ball-state.jpg");
  assert.match(direct[0].summary, /named a new head football coach/);
  assert.equal(direct[1].schoolId, "toledo");
  console.log("ok - outlet RSS feeds keep only recent MAC stories with source, school and sport");

  // 5. Google News parsing: allowlisted outlet, MAC topic, no outlet suffix.
  const googleXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Google News</title>
<item>
  <title>Miami (OH) stuns Toledo in MAC basketball - ESPN</title>
  <link>https://news.google.com/rss/articles/cb-1</link>
  <pubDate>${rfcDaysAgo(1)}</pubDate>
  <source url="https://www.espn.com">ESPN</source>
</item>
<item>
  <title>Buffalo Bills sign a quarterback - AP News</title>
  <link>https://news.google.com/rss/articles/cb-2</link>
  <pubDate>${rfcDaysAgo(1)}</pubDate>
  <source url="https://apnews.com">AP News</source>
</item>
<item>
  <title>Ball State football spring game set - Ball State University Athletics</title>
  <link>https://news.google.com/rss/articles/cb-3</link>
  <pubDate>${rfcDaysAgo(1)}</pubDate>
  <source url="https://ballstatesports.com">Ball State University Athletics</source>
</item>
<item>
  <title>Ohio State football preview - ESPN</title>
  <link>https://news.google.com/rss/articles/cb-4</link>
  <pubDate>${rfcDaysAgo(1)}</pubDate>
  <source url="https://www.espn.com">ESPN</source>
</item>
<item>
  <title>Akron football season recap from an old year - ESPN</title>
  <link>https://news.google.com/rss/articles/cb-5</link>
  <pubDate>${rfcDaysAgo(shared.NATIONAL_NEWS_MAX_AGE_DAYS + 10)}</pubDate>
  <source url="https://www.espn.com">ESPN</source>
</item>
</channel></rss>`;
  const google = service.parseGoogleNewsFeed(googleXml);
  assert.equal(google.length, 1, "only a recent MAC story from a listed outlet stays");
  assert.equal(google[0].source, "ESPN");
  assert.equal(google[0].title, "Miami (OH) stuns Toledo in MAC basketball");
  assert.equal(google[0].schoolId, "miamioh");
  assert.equal(google[0].external, true);
  assert.equal(google[0].sport, "Basketball");
  console.log("ok - Google News items keep listed outlets only and drop the outlet suffix");

  // 5b. School coverage in the fixed Google News searches.
  const allQueries = shared.NATIONAL_NEWS_GOOGLE_QUERIES.join(" ");
  for (const school of [
    "Akron",
    "Ball State",
    "Bowling Green",
    "Buffalo",
    "Central Michigan",
    "Eastern Michigan",
    "Kent State",
    "UMass",
    "Miami (OH)",
    "Ohio",
    "Toledo",
    "Western Michigan",
    "Sacramento State",
  ]) {
    assert.ok(allQueries.includes(school), `Google News searches cover ${school}`);
  }
  assert.ok(allQueries.includes("Buffalo Bulls"), "Buffalo is searched as Buffalo Bulls");
  assert.ok(allQueries.includes("Ohio Bobcats"), "Ohio is searched as Ohio Bobcats");
  assert.ok(
    shared.NATIONAL_NEWS_GOOGLE_QUERIES.some((query) => query.includes("site:on3.com") && query.includes("Buffalo")),
    "the recruiting search covers Buffalo and Ohio",
  );
  assert.ok(
    shared.NATIONAL_NEWS_GOOGLE_QUERIES.some(
      (query) => query.includes("field hockey") && query.includes("rowing") && query.includes("golf"),
    ),
    "a Google News search covers non-revenue sports",
  );
  console.log("ok - Google News searches cover every full member, Sacramento State and non-revenue sports");

  // 5c. Non-revenue and gender-specific sport classification.
  const sportCases: [string, string, string][] = [
    ["Miami (OH) wins MAC field hockey title", "miamioh", "Field Hockey"],
    ["Bowling Green volleyball sweeps Toledo", "bowlinggreen", "Volleyball"],
    ["Toledo women's basketball beats Buffalo", "toledo", "Women's Basketball"],
    ["Toledo men's basketball beats Buffalo", "toledo", "Men's Basketball"],
    ["Western Michigan women's tennis wins MAC", "westernmichigan", "Women's Tennis"],
    ["Western Michigan men's golf wins MAC", "westernmichigan", "Men's Golf"],
    ["Central Michigan gymnastics wins MAC", "centralmichigan", "Gymnastics"],
    ["Ohio swimming and diving wins MAC", "ohio", "Swimming & Diving"],
    ["Eastern Michigan cross country wins MAC", "easternmichigan", "Cross Country"],
    ["Akron track and field wins MAC", "akron", "Track & Field"],
    ["Kent State lacrosse beats Central Michigan", "kentstate", "Lacrosse"],
    ["Buffalo rowing wins MAC", "buffalo", "Rowing"],
    ["Toledo soccer beats Miami (OH)", "toledo", "Soccer"],
    ["Ball State baseball beats Ohio", "ballstate", "Baseball"],
    ["Central Michigan softball beats Kent State", "centralmichigan", "Softball"],
  ];
  for (const [title, schoolId, sport] of sportCases) {
    const result = shared.matchMacStory(title);
    assert.equal(result.matched, true, `should keep: ${title}`);
    assert.equal(result.schoolId, schoolId, `school id for: ${title}`);
    assert.equal(result.sport, sport, `sport for: ${title}`);
  }
  assert.notEqual(
    shared.matchMacStory("Miami (OH) wins MAC field hockey title").sport,
    "Hockey",
    "field hockey is not classified as unsupported hockey",
  );
  console.log("ok - non-revenue and gender-specific sports are classified");

  // 5d. Active MAC affiliates are recognised only in their MAC sports and dates.
  const storyDate = new Date("2026-12-30T12:00:00Z");
  const affiliateCases: [string, string, string][] = [
    ["James Madison field hockey wins MAC title", "jmu", "Field Hockey"],
    ["App State field hockey beats Miami (OH)", "appstate", "Field Hockey"],
    ["Sacramento State football joins MAC", "sacramentostate", "Football"],
    ["Bloomsburg wrestling wins MAC title", "bloomsburg", "Wrestling"],
    ["SIUE wrestling wins MAC title", "siuedwardsville", "Wrestling"],
    ["Detroit Mercy lacrosse wins MAC title", "detroitmercy", "Lacrosse"],
    ["Drake men's tennis wins MAC title", "drake", "Men's Tennis"],
    ["Omaha men's tennis wins MAC title", "omaha", "Men's Tennis"],
    ["UIC men's tennis wins MAC title", "uic", "Men's Tennis"],
    ["High Point rowing wins MAC title", "highpoint", "Rowing"],
    ["Delaware rowing wins MAC title", "delaware", "Rowing"],
    ["Temple rowing wins MAC title", "temple", "Rowing"],
    ["Longwood field hockey wins MAC title", "longwood", "Field Hockey"],
    ["Bellarmine field hockey wins MAC title", "bellarmine", "Field Hockey"],
    ["Youngstown State lacrosse wins MAC title", "youngstownstate", "Lacrosse"],
    ["Robert Morris lacrosse wins MAC title", "robertmorris", "Lacrosse"],
    ["George Mason wrestling wins MAC title", "georgemason", "Wrestling"],
    ["Lock Haven wrestling wins MAC title", "lockhaven", "Wrestling"],
    ["Rider wrestling wins MAC title", "rider", "Wrestling"],
    ["Clarion wrestling wins MAC title", "clarion", "Wrestling"],
    ["Edinboro wrestling wins MAC title", "edinboro", "Wrestling"],
  ];
  for (const [title, schoolId, sport] of affiliateCases) {
    const result = shared.matchMacStory(title, "", storyDate);
    assert.equal(result.matched, true, `should keep affiliate story: ${title}`);
    assert.equal(result.schoolId, schoolId, `affiliate school id for: ${title}`);
    assert.equal(result.sport, sport, `affiliate sport for: ${title}`);
  }
  for (const title of [
    "James Madison football hires a coach",
    "Temple football hires a coach",
    "Drake basketball wins a tournament",
    "Delaware State field hockey wins a title",
    "High point of the rowing season comes early",
  ]) {
    const result = shared.matchMacStory(title, "", storyDate);
    assert.equal(result.matched, false, `should drop non-MAC affiliate sport: ${title}`);
  }
  assert.equal(
    shared.matchMacStory("Drake tennis wins MAC title", "", storyDate).schoolId,
    undefined,
    "a tennis affiliate needs the story to name the gender",
  );
  assert.equal(
    shared.matchMacStory("Delaware field hockey wins MAC title", "", storyDate).schoolId,
    undefined,
    "Delaware field hockey is not active before July 2027",
  );
  assert.equal(
    shared.matchMacStory(
      "Delaware field hockey wins MAC title",
      "",
      new Date("2027-08-01T12:00:00Z"),
    ).schoolId,
    "delaware",
    "Delaware field hockey is active for 2027–28",
  );
  console.log("ok - active MAC affiliates are recognised in their sports and dates");

  // 6. All feeds down with no saved copy: a clear error, no invented stories.
  service.setNationalNewsFetcher(async () => {
    throw new Error("503 down");
  });
  await assert.rejects(
    () => service.fetchNationalNews(),
    /503 down/,
    "a total outage gives an error instead of an empty or fake feed",
  );
  assert.equal(newsService.isNewsStale("national"), true, "a failed national feed is stale");
  service.clearNationalNewsCache();
  console.log("ok - a full national outage gives a clear error");

  // 7. Combined fetch: one outlet fails, duplicates collapse, newest first.
  const cbsFeed = cbs.feedUrls[0];
  const googleQueryPrefix = (query: string) =>
    `https://news.google.com/rss/search?q=${encodeURIComponent(query)}`;
  const cbsBasketball = `<?xml version="1.0"?><rss version="2.0"><channel><title>CBS</title>
<item><title>Ball State hires a new football coach</title><link>https://www.cbssports.com/college-football/news/ball-state-hire/</link><pubDate>${rfcDaysAgo(0)}</pubDate><description>Ball State named a new head football coach on Tuesday.</description></item>
<item><title>Kent State basketball wins MAC opener</title><link>https://www.cbssports.com/college-basketball/news/kent-state/</link><pubDate>${rfcDaysAgo(3)}</pubDate><description>Kent State won its MAC opener on Monday night.</description></item>
</channel></rss>`;
  const requested: string[] = [];
  service.setNationalNewsFetcher(async (url) => {
    requested.push(url);
    if (url === cbsFeed) return directXml;
    if (url === cbs.feedUrls[1]) return cbsBasketball;
    if (url.startsWith(googleQueryPrefix(shared.NATIONAL_NEWS_GOOGLE_QUERIES[0]))) {
      return googleXml;
    }
    if (url.startsWith("https://news.google.com/rss/search?q=")) return googleXml;
    throw new Error("503 for " + url);
  });

  const items = await service.fetchNationalNews();
  assert.ok(items.length >= 3, "the feed combines the working sources");
  assert.ok(
    items.every((item) => item.external === true),
    "every national item opens on the outlet site",
  );
  assert.ok(
    items.every((item) =>
      [
        "ESPN",
        "AP News",
        "CBS Sports",
        "Yahoo Sports",
        "Athlon Sports",
        "FootballScoop",
        "247Sports",
        "On3",
      ].includes(item.source ?? ""),
    ),
    "every item names one of the listed outlets",
  );
  const titles = items.map((item) => item.title);
  assert.equal(
    new Set(titles.map((title) => title.toLowerCase())).size,
    titles.length,
    "duplicate stories from two sources are removed",
  );
  for (let index = 1; index < items.length; index += 1) {
    assert.ok(
      new Date(items[index - 1].publishedAt).getTime() >=
        new Date(items[index].publishedAt).getTime(),
      "items are newest first",
    );
  }
  assert.ok(requested.includes(cbsFeed), "the CBS Sports feed was requested");
  assert.ok(
    requested.some((url) => url.startsWith("https://news.google.com/rss/search?q=")),
    "Google News searches were requested",
  );
  const providerStatuses = service.getNationalNewsProviderStatus();
  assert.ok(providerStatuses.length > 0, "each national provider is tracked");
  assert.ok(
    providerStatuses.some((provider) => provider.status === "ok" && provider.lastSuccessAt),
    "working providers report success and a success time",
  );
  assert.ok(
    providerStatuses.some((provider) => provider.status === "failed" && provider.error),
    "a failing provider is recorded on its own without disabling the others",
  );
  console.log("ok - the combined feed survives a failing source, tracks each provider and removes repeats");

  // 8. The news route uses the same source and reports stale state correctly.
  const viaNews = await newsService.fetchNews("national");
  assert.equal(viaNews.length, items.length, "fetchNews('national') returns the national feed");
  assert.equal(newsService.isNewsStale("national"), false, "fresh national news is not stale");
  assert.equal(newsService.isNewsStale(), false, "school news stale state ignores national news");
  console.log("ok - /api/news?schoolId=national serves the national feed");

  // 9. Merge helper: fresh items win, older good stories fill the gaps.
  const { mergePreservedNewsItems } = await import("../server/lib/newsMerge");
  type NewsItem = import("../shared/schema").NewsItem;
  const story = (overrides: Partial<NewsItem>): NewsItem =>
    ({
      id: "test",
      schoolId: "toledo",
      title: "Story",
      summary: "Summary",
      publishedAt: new Date().toISOString(),
      url: "https://example.com/story",
      ...overrides,
    }) as NewsItem;
  const oldA = story({ id: "old-a", title: "Old A", url: "https://example.com/a", publishedAt: new Date(Date.now() - 3600_000).toISOString() });
  const oldB = story({ id: "old-b", title: "Old B", url: "https://example.com/b", publishedAt: new Date(Date.now() - 7200_000).toISOString() });
  const freshA = story({ id: "fresh-a", title: "Fresh A", url: "https://example.com/a", publishedAt: new Date().toISOString() });
  const freshC = story({ id: "fresh-c", title: "Fresh C", url: "https://example.com/c", publishedAt: new Date(Date.now() - 60_000).toISOString() });
  const merged = mergePreservedNewsItems([oldA, oldB], [freshA, freshC], 100);
  assert.deepEqual(merged.map((item) => item.title), ["Fresh A", "Fresh C", "Old B"]);
  assert.equal(merged.length, 3, "new stories replace the same URL and old stories stay");
  console.log("ok - degraded refreshes merge with the last good stories");

  // 10. A partial national refresh keeps stories from the failed sources.
  const partialXml = `<?xml version="1.0"?><rss version="2.0"><channel><title>CBS</title>
<item><title>Toledo football adds a transfer</title><link>https://www.cbssports.com/college-football/news/toledo-transfer/</link><pubDate>${rfcDaysAgo(0)}</pubDate><description>Toledo added a transfer on Tuesday.</description></item>
</channel></rss>`;
  service.setNationalNewsFetcher(async (url) => {
    if (url === cbsFeed) return partialXml;
    throw new Error("503 for " + url);
  });
  const preserved = await service.fetchNationalNews({ force: true });
  assert.ok(
    preserved.some((item) => item.title === "Toledo football adds a transfer"),
    "the fresh story from the working source is added",
  );
  assert.ok(
    preserved.some((item) => item.title === "Ball State hires a new football coach"),
    "good stories from the failed sources stay in the feed",
  );
  assert.ok(preserved.length >= items.length, "a partial refresh does not shrink the feed");
  console.log("ok - a partial national refresh keeps earlier good stories");

  // 11. An empty national refresh must not erase the last good feed.
  service.setNationalNewsFetcher(async () =>
    `<?xml version="1.0"?><rss version="2.0"><channel><title>Empty</title></channel></rss>`,
  );
  const afterEmpty = await service.fetchNationalNews({ force: true });
  assert.ok(afterEmpty.length >= preserved.length, "an empty answer keeps the saved stories");
  assert.ok(
    afterEmpty.some((item) => item.title === "Toledo football adds a transfer"),
    "the last good list is still served after an empty answer",
  );
  assert.equal(newsService.isNewsStale("national"), true, "the failure is marked stale");
  console.log("ok - an empty national answer does not overwrite good stories");

  console.log("All national media checks passed.");
}

try {
  await run();
} finally {
  service.setNationalNewsFetcher(null);
  fs.rmSync(tempDir, { recursive: true, force: true });
}
