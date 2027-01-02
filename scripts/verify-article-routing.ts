/**
 * Offline regression checks for article routing and browser failure recovery.
 *
 * Runtime checks cover the shared target decision, article path parsing,
 * reader-mode configuration, in-app open failure handling and the shared
 * recovery dialog state. Source checks make sure every article entry point
 * uses the shared launcher instead of an extra confirmation dialog or button.
 * Physical-device browser behavior is NOT VERIFIED here.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  chooseArticleOpenTarget,
  isSafePublisherUrl,
  parseArticleReaderPath,
  type ArticleOpenTarget,
} from "../shared/newsReader";
import {
  attemptInAppOpen,
  clearPublisherFailure,
  getPublisherFailure,
  reportPublisherFailure,
  subscribePublisherFailure,
} from "../client/src/lib/publisherBrowserCore";
import { getNewsReaderMode } from "../server/services/articleService";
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

// 1. Reader mode defaults to summary and only becomes full when configured.
const previousMode = process.env.NEWS_READER_MODE;
try {
  delete process.env.NEWS_READER_MODE;
  check(getNewsReaderMode() === "summary", "NEWS_READER_MODE should default to summary");
  process.env.NEWS_READER_MODE = "full";
  check(getNewsReaderMode() === "full", "NEWS_READER_MODE=full should enable the themed full reader");
} finally {
  if (previousMode === undefined) delete process.env.NEWS_READER_MODE;
  else process.env.NEWS_READER_MODE = previousMode;
}

// 2. Article tap routing: themed reader only for authorized native hosts.
const nativeUrl = "https://gozips.com/news/2027/1/2/story";
const nationalUrl = "https://www.espn.com/college-football/story";
const cases: Array<{
  label: string;
  input: { url: unknown; external?: boolean; readerMode: "full" | "summary" };
  expected: ArticleOpenTarget | null;
}> = [
  {
    label: "allowlisted host in summary mode opens the in-app browser",
    input: { url: nativeUrl, readerMode: "summary" },
    expected: "in-app-browser",
  },
  {
    label: "allowlisted host in full mode uses the themed reader",
    input: { url: nativeUrl, readerMode: "full" },
    expected: "native-reader",
  },
  {
    label: "external allowlisted story still opens the in-app browser",
    input: { url: nativeUrl, external: true, readerMode: "full" },
    expected: "in-app-browser",
  },
  {
    label: "national outlet opens the in-app browser even in full mode",
    input: { url: nationalUrl, readerMode: "full" },
    expected: "in-app-browser",
  },
  {
    label: "javascript URL is rejected",
    input: { url: "javascript:alert(1)", readerMode: "full" },
    expected: null,
  },
  {
    label: "URL with embedded credentials is rejected",
    input: { url: "https://user:pass@gozips.com/story", readerMode: "full" },
    expected: null,
  },
];
for (const entry of cases) {
  check(
    chooseArticleOpenTarget(entry.input) === entry.expected,
    `routing: ${entry.label}`,
  );
}
check(isSafePublisherUrl(nativeUrl), "safe publisher URL should accept an https URL");
check(!isSafePublisherUrl("ftp://gozips.com/story"), "safe publisher URL should reject non-http protocols");
check(!isSafePublisherUrl("https://user:pass@gozips.com/story"), "safe publisher URL should reject credentials");

// 3. In-app article route parsing and return targets.
const encodedNative = encodeURIComponent(nativeUrl);
const parsed = parseArticleReaderPath(
  `/news/article?url=${encodedNative}&from=championships&returnTo=${encodeURIComponent("/schools/ohio?sport=football")}`,
);
check(parsed?.url === nativeUrl, "article route should parse the publisher URL");
check(parsed?.fromChampionships === true, "article route should parse from=championships");
check(
  parsed?.returnTo === "/schools/ohio?sport=football",
  "article route should keep a safe internal return screen",
);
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

// 5. Every article entry point uses the shared automatic launcher, and all
// failure surfaces keep Retry plus an optional external-browser fallback.
const articlePage = read("client/src/pages/NewsArticlePage.tsx");
includes("NewsArticlePage", articlePage, [
  "getNewsReaderMode",
  "openPublisherInApp(browserTarget)",
  "openPublisherExternal(browserTarget)",
  'setBrowserState(opened ? "opened" : "failed")',
  "Retry",
  "Open in External Browser",
  'role={failed ? "alert" : undefined}',
  "Return to the news feed",
  "fromChampionships",
  "isAllowedAppPath",
]);
excludes("NewsArticlePage", articlePage, ["PublisherBrowserActions", "Read full story on"]);

const failureDialog = read("client/src/components/PublisherBrowserFailureDialog.tsx");
includes("PublisherBrowserFailureDialog", failureDialog, [
  "Retry",
  "Open in External Browser",
  "openPublisherInApp(failure.url)",
  "openPublisherExternal(failure.url)",
  "clearPublisherFailure",
  'role="alertdialog"',
]);
includes("App failure dialog mount", read("client/src/App.tsx"), [
  "PublisherBrowserFailureDialog",
  "openArticleFromAppPath(path, setLocation)",
  "preloadNewsReaderMode()",
  "<PublisherBrowserFailureDialog />",
]);

const launcher = read("client/src/lib/articleLauncher.ts");
includes("articleLauncher", launcher, [
  "chooseArticleOpenTarget",
  "openPublisherInApp(clean)",
  "reportPublisherFailure",
  "navigate(path)",
  "Capacitor.isNativePlatform()",
  "articleReaderPath",
  "openArticleFromAppPath",
  "parseArticleReaderPath",
]);
excludes("articleLauncher", launcher, ["window.location.assign", "window.location.href ="]);

const hook = read("client/src/hooks/useArticleOpener.ts");
includes("useArticleOpener", hook, ["openArticleForReading", "returnTo: input.returnTo ?? location"]);

const readerMode = read("client/src/lib/newsReaderMode.ts");
includes("newsReaderMode", readerMode, ["/api/news/reader-mode", "peekNewsReaderMode", "getNewsReaderMode", 'return "summary" as const']);

includes("TodayPage", read("client/src/pages/TodayPage.tsx"), [
  "useArticleOpener",
  "event.preventDefault()",
  "void openArticle({",
]);
excludes("TodayPage", read("client/src/pages/TodayPage.tsx"), ["openPublisherInApp", "openNewsRow"]);

const newsPage = read("client/src/pages/NewsPage.tsx");
includes("NewsPage", newsPage, ["useArticleOpener", "void openArticle({", "external: newsItem.external"]);
excludes("NewsPage", newsPage, ["PublisherBrowserActions", "Dialog", "Read Full Article", "selectedNews", "showNewsDialog"]);

const schoolProfile = read("client/src/pages/SchoolProfile.tsx");
includes("SchoolProfile", schoolProfile, ["useArticleOpener", "void openArticle({", "external: newsItem.external"]);
excludes("SchoolProfile", schoolProfile, [
  "PublisherBrowserActions",
  "Dialog",
  "Read Full Article",
  "selectedNews",
  "showNewsDialog",
]);

const fanBlogs = read("client/src/pages/FanBlogsPage.tsx");
includes("FanBlogsPage", fanBlogs, ["useArticleOpener", "external: true", "post.url", "source.siteUrl"]);
excludes("FanBlogsPage", fanBlogs, ["openPublisherInApp"]);

const blogPost = read("client/src/pages/ExternalFanBlogPostPage.tsx");
includes("ExternalFanBlogPostPage", blogPost, [
  "openPublisherInApp(postUrl)",
  "openPublisherExternal(postUrl)",
  "Retry",
  "Open in External Browser",
  "Back to Fan Blogs",
]);
excludes("ExternalFanBlogPostPage", blogPost, ["PublisherBrowserActions"]);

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

const routes = read("server/routes.ts");
includes("server reader-mode route", routes, [
  'app.get("/api/news/reader-mode", newsLimiter',
  "getNewsReaderMode()",
  "Cache-Control",
]);

const pkg = JSON.parse(read("package.json")) as { scripts?: Record<string, string> };
check(
  String(pkg.scripts?.["test:services"] ?? "").includes("verify-article-routing.ts"),
  "test:services should run verify-article-routing.ts",
);

console.log(`Article routing checks passed (${checks} assertions).`);
