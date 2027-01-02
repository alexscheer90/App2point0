/**
 * Offline regression checks for native-reader article routing and recovery.
 *
 * Every safe story URL routes to the native reader. Publisher pages open only
 * from an explicit original-source action, and the shared browser failure
 * dialog keeps Retry plus an optional external-browser fallback.
 *
 * Physical-device behavior is NOT VERIFIED here.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  chooseArticleOpenTarget,
  isSafePublisherUrl,
  parseArticleReaderPath,
} from "../shared/newsReader";
import {
  NEWS_SOURCE_CONFIGS,
  SCHOOL_NEWS_SOURCE_IDS,
  getNewsSourceById,
  getNewsSourceByName,
  getNewsSourceForUrl,
} from "../shared/newsSources";
import {
  attemptInAppOpen,
  clearPublisherFailure,
  getPublisherFailure,
  reportPublisherFailure,
  subscribePublisherFailure,
} from "../client/src/lib/publisherBrowserCore";
import { articleReaderPath, newsArticlePath, newsShareTarget } from "../client/src/lib/newsShare";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string): string => readFileSync(path.join(root, relative), "utf8");
let checks = 0;
const check = (condition: unknown, message: string): void => {
  assert.ok(condition, message);
  checks += 1;
};
const includes = (label: string, source: string, needles: string[]): void => {
  for (const needle of needles) check(source.includes(needle), `${label} should include: ${needle}`);
};
const excludes = (label: string, source: string, needles: string[]): void => {
  for (const needle of needles) check(!source.includes(needle), `${label} should not include: ${needle}`);
};

// 1. Every safe story tap routes to the native reader, regardless of outlet.
const nativeUrl = "https://gozips.com/news/2027/1/2/story";
const nationalUrl = "https://www.espn.com/college-football/story";
const cbsUrl = "https://www.cbssports.com/college-football/news/story/";
const yahooUrl = "https://sports.yahoo.com/college-football/story/";
const blogUrl = "https://ballstateoftheunion.substack.com/p/cardinals-notebook";
const cases: Array<{
  label: string;
  input: { url: unknown; external?: boolean; readerMode?: "full" | "summary" };
  expected: string | null;
}> = [
  { label: "school story uses the native reader", input: { url: nativeUrl }, expected: "native-reader" },
  {
    label: "school story uses the native reader in legacy summary mode",
    input: { url: nativeUrl, readerMode: "summary" },
    expected: "native-reader",
  },
  {
    label: "external national story uses the native reader too",
    input: { url: nationalUrl, external: true, readerMode: "summary" },
    expected: "native-reader",
  },
  { label: "CBS story uses the native reader", input: { url: cbsUrl, external: true }, expected: "native-reader" },
  { label: "Yahoo story uses the native reader", input: { url: yahooUrl, external: true }, expected: "native-reader" },
  { label: "fan blog story uses the native reader", input: { url: blogUrl, external: true }, expected: "native-reader" },
  { label: "javascript URL is rejected", input: { url: "javascript:alert(1)" }, expected: null },
  {
    label: "URL with embedded credentials is rejected",
    input: { url: "https://user:pass@gozips.com/story" },
    expected: null,
  },
  { label: "missing URL is rejected", input: { url: null }, expected: null },
];
for (const entry of cases) {
  check(chooseArticleOpenTarget(entry.input) === entry.expected, `routing: ${entry.label}`);
}
check(isSafePublisherUrl(nativeUrl), "safe publisher URL should accept an https URL");
check(!isSafePublisherUrl("ftp://gozips.com/story"), "safe publisher URL should reject non-http protocols");
check(!isSafePublisherUrl("https://user:pass@gozips.com/story"), "safe publisher URL should reject credentials");

// 2. Source-specific permissions and RSS availability.
check(NEWS_SOURCE_CONFIGS.length >= 25, "source configs cover schools, conference, blogs and national outlets");
check(SCHOOL_NEWS_SOURCE_IDS.length === 12, "all 12 school news sources are configured");
for (const schoolId of SCHOOL_NEWS_SOURCE_IDS) {
  const source = getNewsSourceById(schoolId);
  check(source?.policy === "authorized-full", `${schoolId} should be an authorized-full source`);
  check(source?.rssContent === "excerpt", `${schoolId} RSS should be recorded as an excerpt feed`);
  check(
    source?.articleSource === (schoolId === "westernmichigan" ? "page" : "sidearm-api"),
    `${schoolId} should use its verified article source`,
  );
}
const expectedPolicies: Array<[string, string, string]> = [
  ["conference", "authorized-full", "page"],
  ["bythebelt", "authorized-full", "rss"],
  ["cbs", "feed-excerpt", "rss"],
  ["yahoo", "awaiting-permission", "rss"],
  ["athlon", "awaiting-permission", "rss"],
  ["footballscoop", "summary-only", "summary"],
  ["espn", "summary-only", "summary"],
  ["ap", "summary-only", "summary"],
  ["247sports", "summary-only", "summary"],
  ["on3", "summary-only", "summary"],
  ["google-news", "summary-only", "summary"],
  ["ballstate-of-the-union", "feed-excerpt", "fan-blog-feed"],
  ["bg-football-talk", "feed-excerpt", "fan-blog-feed"],
];
for (const [id, policy, articleSource] of expectedPolicies) {
  const source = getNewsSourceById(id);
  check(source?.policy === policy, `${id} should use policy ${policy}`);
  check(source?.articleSource === articleSource, `${id} should use article source ${articleSource}`);
}
check(getNewsSourceById("bythebelt")?.rssContent === "full", "By The Belt RSS should be recorded as full");
check(getNewsSourceById("yahoo")?.rssContent === "full", "Yahoo RSS carries full content but awaits permission");
check(getNewsSourceById("athlon")?.rssContent === "full", "Athlon RSS carries full content but awaits permission");
check(getNewsSourceById("footballscoop")?.rssContent === "summary", "FootballScoop RSS should be recorded as summary-only");
check(getNewsSourceForUrl("https://www.gozips.com/news/2027/1/2/story")?.id === "akron");
check(getNewsSourceForUrl("https://sports.yahoo.com/college-football/rss/")?.id === "yahoo");
check(getNewsSourceForUrl("https://www.cbssports.com/rss/headlines/college-football/")?.id === "cbs");
check(getNewsSourceForUrl("https://news.google.com/rss/articles/cb-1")?.id === "google-news");
check(getNewsSourceForUrl("https://substack.com/@ballstateoftheunion")?.id === undefined);
check(getNewsSourceForUrl("https://example.com/story") === undefined, "unknown hosts are not authorized by default");
check(getNewsSourceByName("CBS Sports")?.id === "cbs");
check(getNewsSourceByName("ESPN.com")?.id === "espn");
check(getNewsSourceByName("Associated Press")?.id === "ap");
check(getNewsSourceByName("Unknown Outlet") === undefined);

// 3. Native article route parsing and return targets.
const encodedNative = encodeURIComponent(nativeUrl);
const parsed = parseArticleReaderPath(
  `/news/article?url=${encodedNative}&from=championships&returnTo=${encodeURIComponent("/schools/ohio?sport=football")}`,
);
check(parsed?.url === nativeUrl, "article route should parse the publisher URL");
check(parsed?.fromChampionships === true, "article route should parse from=championships");
check(parsed?.returnTo === "/schools/ohio?sport=football", "article route should keep a safe internal return screen");
check(parseArticleReaderPath("/news/article?url=javascript%3Aalert(1)") === null, "article route should reject javascript URLs");
check(parseArticleReaderPath("/news") === null, "other routes are not article routes");
const unsafeReturn = parseArticleReaderPath(
  `/news/article?url=${encodedNative}&returnTo=${encodeURIComponent("//evil.example/news")}`,
);
check(unsafeReturn?.returnTo === null, "article route should reject protocol-relative return targets");
const selfReturn = parseArticleReaderPath(
  `/news/article?url=${encodedNative}&returnTo=${encodeURIComponent(`/news/article?url=${encodedNative}`)}`,
);
check(selfReturn?.returnTo === null, "article route should reject a return target on the article route itself");
check(newsArticlePath(nativeUrl) === `/news/article?url=${encodedNative}`, "share article path stays unchanged");
check(newsArticlePath("javascript:alert(1)") === "/news", "unsafe story links do not become article routes");
check(
  articleReaderPath(nativeUrl, { from: "championships", returnTo: "/championships" }) ===
    `/news/article?url=${encodedNative}&from=championships&returnTo=%2Fchampionships`,
  "native reader path should carry its return context",
);
check(
  articleReaderPath(nativeUrl, { returnTo: "//evil.example" }) === newsArticlePath(nativeUrl),
  "native reader path should drop unsafe return targets",
);
check(
  newsShareTarget({ url: nativeUrl, external: false }).includes(`/news/article?url=${encodedNative}`),
  "non-external stories share the in-app article route",
);
check(
  newsShareTarget({ url: nationalUrl, external: true }).includes(
    `/news/article?url=${encodeURIComponent(nationalUrl)}`,
  ),
  "national outlet stories also share the in-app article route",
);

// 4. In-app browser failure handling and recovery state.
let openerCalls = 0;
const openOk = await attemptInAppOpen(nationalUrl, async (target) => {
  openerCalls += 1;
  assert.equal(target, nationalUrl);
});
check(openOk === true && openerCalls === 1, "successful in-app open should return true");
const openFailed = await attemptInAppOpen(nationalUrl, async () => {
  throw new Error("native browser rejected");
});
check(openFailed === false, "rejected in-app browser open should return false for recovery UI");
let invalidCalled = false;
const invalidOpen = await attemptInAppOpen("javascript:alert(1)", () => {
  invalidCalled = true;
});
check(invalidOpen === false && !invalidCalled, "unsafe URL should fail before calling any browser");

clearPublisherFailure();
check(getPublisherFailure() === null, "failure state should start clear");
let notifications = 0;
const unsubscribe = subscribePublisherFailure(() => {
  notifications += 1;
});
reportPublisherFailure({ url: nationalUrl, label: "ESPN", reason: "in-app" });
check(notifications === 1, "reporting a browser failure should notify the recovery dialog");
check(
  getPublisherFailure()?.url === nationalUrl &&
    getPublisherFailure()?.label === "ESPN" &&
    getPublisherFailure()?.reason === "in-app",
  "failure state should keep the URL and publisher label for retry and external fallback",
);
reportPublisherFailure({ url: nationalUrl, label: "ESPN", reason: "external" });
check(notifications === 2, "a second failure should update listeners again");
clearPublisherFailure();
check(getPublisherFailure() === null && notifications === 3, "clearing failure should reset the dialog state");
clearPublisherFailure();
check(notifications === 3, "clearing an empty failure should not notify");
unsubscribe();
reportPublisherFailure({ url: nationalUrl, label: "ESPN" });
check(notifications === 3, "unsubscribed listeners should stop receiving failure updates");
clearPublisherFailure();

// 5. Every article entry point lands on the native reader; the publisher
// browser appears only from explicit source actions.
const articlePage = read("client/src/pages/NewsArticlePage.tsx");
includes("NewsArticlePage", articlePage, [
  "useArticle(validArticleUrl ? articleUrl : null)",
  "openPublisherInApp(sourceUrl)",
  "Read original story on",
  "ShareButton",
  "article.fullText",
  "partialReason",
  "Retry",
  "fromChampionships",
  "isAllowedAppPath",
  "Return to the news feed",
]);
excludes("NewsArticlePage", articlePage, [
  "getNewsReaderMode",
  "hasNativeArticleReader",
  "browserTarget",
  "openPublisherInApp(browserTarget)",
  "openPublisherExternal",
  "browserState",
  "useEffect",
  "Opening story on",
]);

const failureDialog = read("client/src/components/PublisherBrowserFailureDialog.tsx");
includes("PublisherBrowserFailureDialog", failureDialog, [
  "Retry",
  "Open in External Browser",
  "openPublisherInApp(failure.url)",
  "openPublisherExternal(failure.url)",
  "clearPublisherFailure",
  'role="alertdialog"',
]);
const appSource = read("client/src/App.tsx");
includes("App failure dialog mount", appSource, [
  "PublisherBrowserFailureDialog",
  "openArticleFromAppPath(path, setLocation)",
  "<PublisherBrowserFailureDialog />",
]);
excludes("App", appSource, ["preloadNewsReaderMode"]);

const launcher = read("client/src/lib/articleLauncher.ts");
includes("articleLauncher", launcher, [
  "newsArticlePath",
  "articleReaderPath",
  "openArticleFromAppPath",
  "parseArticleReaderPath",
  'return "native-reader"',
]);
excludes("articleLauncher", launcher, [
  "openPublisherInApp",
  "getNewsReaderMode",
  "Capacitor",
  "window.location.assign",
  "chooseArticleOpenTarget",
]);

const hook = read("client/src/hooks/useArticleOpener.ts");
includes("useArticleOpener", hook, ["openArticleForReading", "returnTo: input.returnTo ?? location"]);

check(!existsSync(path.join(root, "client/src/lib/newsReaderMode.ts")), "old global client reader mode file should be removed");

includes("TodayPage", read("client/src/pages/TodayPage.tsx"), [
  "useArticleOpener",
  "void openArticle({",
  "event.preventDefault()",
]);
excludes("TodayPage", read("client/src/pages/TodayPage.tsx"), ["openPublisherInApp"]);

const newsPage = read("client/src/pages/NewsPage.tsx");
includes("NewsPage", newsPage, ["useArticleOpener", "void openArticle({", "external: newsItem.external"]);
excludes("NewsPage", newsPage, ["PublisherBrowserActions", "Dialog", "Read Full Article", "selectedNews", "showNewsDialog"]);

const schoolProfile = read("client/src/pages/SchoolProfile.tsx");
includes("SchoolProfile", schoolProfile, ["useArticleOpener", "void openArticle({", "external: newsItem.external"]);
excludes("SchoolProfile", schoolProfile, ["PublisherBrowserActions", "Dialog", "Read Full Article", "selectedNews", "showNewsDialog"]);

const fanBlogs = read("client/src/pages/FanBlogsPage.tsx");
includes("FanBlogsPage", fanBlogs, [
  "Link",
  "/blogs/${encodeURIComponent(post.sourceId)}/${encodeURIComponent(post.slug)}",
  "openPublisherInApp(source.siteUrl)",
  "reportPublisherFailure",
  "Open on {source.platform}",
]);
excludes("FanBlogsPage", fanBlogs, ["useArticleOpener", "external: true", "openArticle({"]);

const blogPost = read("client/src/pages/ExternalFanBlogPostPage.tsx");
includes("ExternalFanBlogPostPage", blogPost, [
  "useFanBlogPost",
  "openOriginal(postUrl",
  "Read original post on",
  "ShareButton",
  "Back to Fan Blogs",
  "useFanBlogPost",
]);
excludes("ExternalFanBlogPostPage", blogPost, [
  "useEffect",
  "browserState",
  "openPublisherInApp(postUrl)",
  "openPublisherExternal",
  "useArticleOpener",
]);

includes("ChampionshipTrackerPage", read("client/src/pages/ChampionshipTrackerPage.tsx"), [
  "useArticleOpener",
  "void openArticle({",
  'from: "championships"',
  'returnTo: "/championships"',
]);
excludes("ChampionshipTrackerPage", read("client/src/pages/ChampionshipTrackerPage.tsx"), ["openPublisherInApp"]);

includes("StandingsPage", read("client/src/pages/StandingsPage.tsx"), [
  "useArticleOpener",
  "void openArticle({",
  "event.preventDefault()",
]);
excludes("StandingsPage", read("client/src/pages/StandingsPage.tsx"), ["openPublisherInApp"]);

const notificationSource = read("client/src/services/notificationService.ts");
includes("notificationService", notificationSource, [
  "openArticleForReading",
  "external: newsItem.external",
  "window.location.assign(path)",
]);
excludes("notificationService", notificationSource, ["openPublisherInApp", "newsArticlePath"]);

includes("FeaturedNewsItem", read("client/src/components/FeaturedNewsItem.tsx"), [
  "onClick={() => onClick(news)}",
  "event.stopPropagation()",
]);

// 6. Server routing, policies and source/content separation.
const routes = read("server/routes.ts");
includes("server reader-mode route", routes, [
  'app.get("/api/news/reader-mode", newsLimiter',
  'mode: "native"',
  "NEWS_SOURCE_CONFIGS.map",
]);
includes("server article route", routes, [
  'app.get("/api/news/article", articleLimiter',
  "isSafePublisherUrl(rawUrl)",
  "fetchArticle(rawUrl)",
  "res.status(422)",
]);
excludes("server routes", routes, ["getNewsReaderMode", "isAllowedNewsUrl(url)"]);

const articleService = read("server/services/articleService.ts");
includes("articleService", articleService, [
  "effectiveNewsPolicy",
  "buildFeedArticle",
  "getArticleOverride",
  "saveArticleOverride",
  "htmlToArticleBlocks",
  "fetchSidearmStoryArticle",
  "fetchAuthorizedPageArticle",
  "fullText: true",
  "summaryOnly: false",
  "partialReason",
]);
includes("articleService source kinds", articleService, ['"sidearm-api"', '"page"', '"summary"']);
excludes("articleService old preview mode", articleService, [
  "buildPublisherPreview",
  "applyReaderMode",
  "getNewsReaderMode",
  "SUMMARY_MAX_BLOCKS",
]);

const newsServiceSource = read("server/services/newsService.ts");
includes("newsService", newsServiceSource, [
  "readFeedEntryFields",
  "extractFeedEntries",
  "registerFeedArticles",
  "rememberNewsItems",
  "feedHasFullText",
  "htmlToArticleBlocks",
  "parseSchoolRssEntries",
  "parseByTheBeltEntries",
]);
excludes("newsService old regex parser", newsServiceSource, ["function pickTag(", "function findFeedImage("]);

const newsContentStore = read("server/services/newsContentStore.ts");
includes("newsContentStore", newsContentStore, [
  "news-content:source:",
  "news-content:article:",
  "effectiveNewsPolicy",
  "fullText",
  "summaryOnly",
  "partialReason",
  '"rss"',
  'String(process.env.NEWS_READER_MODE ?? "").trim().toLowerCase() === "summary"',
]);
check(
  !newsContentStore.includes("news:") || newsContentStore.includes("news-content:"),
  "article content uses a separate news-content key prefix",
);

const pkg = JSON.parse(read("package.json")) as { scripts?: Record<string, string> };
check(
  String(pkg.scripts?.["test:services"] ?? "").includes("verify-article-routing.ts"),
  "test:services should run verify-article-routing.ts",
);

console.log(`Article routing checks passed (${checks} assertions).`);
