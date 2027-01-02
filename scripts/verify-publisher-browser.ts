/**
 * Offline regression checks for the explicit publisher browser and native
 * reader privacy/documentation.
 *
 * These checks cover URL classification, native plugin sync, browser helper
 * safety, explicit-only routing of every article entry point, per-source
 * policy coverage, privacy text and the physical-device checklist. Device
 * behavior itself is NOT VERIFIED until it is run on real iOS and Android
 * hardware; see docs/native-article-reader.md.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  NATIVE_NEWS_READER_HOSTS,
  hostMatchesDomain,
  isNativeNewsReaderUrl,
  isSafePublisherUrl,
  publisherHostLabel,
} from "../shared/newsReader";
import {
  NEWS_SOURCE_CONFIGS,
  SCHOOL_NEWS_SOURCE_IDS,
  getNewsSourceById,
  getNewsSourceForUrl,
} from "../shared/newsSources";
import { isAllowedNewsUrl } from "../server/lib/urlAllowlist";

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

// 1. Shared URL classifier and server allowlist agree for authorized page reads.
check(NATIVE_NEWS_READER_HOSTS.length >= 16, "shared authorized host list should list school, conference and By The Belt hosts");
for (const host of ["getsomemaction.com", "gozips.com", "ballstatesports.com", "bythebelt.com"]) {
  check(NATIVE_NEWS_READER_HOSTS.includes(host as (typeof NATIVE_NEWS_READER_HOSTS)[number]), `allowlist should include ${host}`);
}
for (const url of [
  "https://gozips.com/news/2027/1/2/story",
  "https://www.bgsufalcons.com/news/story",
  "http://getsomemaction.com/news/story",
]) {
  check(isNativeNewsReaderUrl(url), `authorized host should accept ${url}`);
  check(isSafePublisherUrl(url), `publisher URL check should accept ${url}`);
  check(isAllowedNewsUrl(url), `server page allowlist should accept ${url}`);
}
for (const url of [
  "https://gozips.com.evil.example/news/story",
  "https://evil.example/gozips.com/news/story",
  "https://notgozips.com/news/story",
  "https://user:pass@gozips.com/news/story",
  "javascript:alert(1)",
  "https://example.com/news/story",
]) {
  check(!isNativeNewsReaderUrl(url), `authorized page fetch should reject ${url}`);
  check(!isAllowedNewsUrl(url), `server page allowlist should reject ${url}`);
}
for (const url of [
  "https://gozips.com.evil.example/news/story",
  "https://example.com/news/story",
  "https://news.google.com/rss/articles/cb-1",
]) {
  check(isSafePublisherUrl(url), `native reader should accept any safe web URL: ${url}`);
}
for (const url of ["https://user:pass@gozips.com/news/story", "javascript:alert(1)", "file:///etc/passwd"]) {
  check(!isSafePublisherUrl(url), `publisher URL check should reject unsafe URL: ${url}`);
}
for (const host of ["example.com", "www.espn.com", "sports.yahoo.com", "news.google.com"]) {
  check(!isAllowedNewsUrl(`https://${host}/story`), `non-authorized hosts are not page-fetchable: ${host}`);
}
check(hostMatchesDomain("GOZIPS.COM.", ["gozips.com"]), "host matching should be case-insensitive and allow a trailing dot");
check(
  publisherHostLabel("https://www.espn.com/story") === "espn.com",
  "publisher label should be a short host without www",
);
includes("server urlAllowlist", read("server/lib/urlAllowlist.ts"), [
  'import { NATIVE_NEWS_READER_HOSTS } from "../../shared/newsReader"',
  "const NEWS_HOSTS = NATIVE_NEWS_READER_HOSTS",
]);

// 2. Official Capacitor Browser plugin is installed and synced into both shells.
const pkg = JSON.parse(read("package.json")) as {
  dependencies?: Record<string, string>;
  scripts?: Record<string, string>;
};
check(Boolean(pkg.dependencies?.["@capacitor/browser"]), "package.json should depend on @capacitor/browser");
includes("iOS SPM package", read("ios/App/CapApp-SPM/Package.swift"), [
  "CapacitorBrowser",
  "@capacitor/browser",
]);
includes("Android settings", read("android/capacitor.settings.gradle"), [
  "include ':capacitor-browser'",
  "node_modules/@capacitor/browser/android",
]);
includes("Android app build", read("android/app/capacitor.build.gradle"), [
  "implementation project(':capacitor-browser')",
]);

// 3. Browser helper uses the system browser view and never puts a publisher in
//    the Capacitor WebView or injects app credentials.
const helper = read("client/src/lib/publisherBrowser.ts");
includes("publisherBrowser", helper, [
  'import { Browser } from "@capacitor/browser"',
  "attemptInAppOpen",
  'Browser.open({ url: next, presentationStyle: "fullscreen" })',
  "Capacitor.isNativePlatform()",
  'window.open("", "_blank")',
  "opened.opener = null",
  'window.open(target, "_system", "noopener,noreferrer")',
  "isSafePublisherUrl(url)",
]);
excludes("publisherBrowser", helper, [
  "<iframe",
  "iframe",
  "loadUrl(",
  "allowNavigation",
  "window.location",
  "location.assign",
  "hasNativeArticleReader",
  "isNativeNewsReaderUrl",
]);
const core = read("client/src/lib/publisherBrowserCore.ts");
includes("publisherBrowserCore", core, [
  "export async function attemptInAppOpen",
  "return false",
  "export function reportPublisherFailure",
  "export function clearPublisherFailure",
  "export function subscribePublisherFailure",
]);
const failureDialog = read("client/src/components/PublisherBrowserFailureDialog.tsx");
includes("PublisherBrowserFailureDialog", failureDialog, [
  "Retry",
  "Open in External Browser",
  "openPublisherInApp(failure.url)",
  "openPublisherExternal(failure.url)",
  "publisherHostLabel",
  "clearPublisherFailure",
  'role="alertdialog"',
]);
const actions = read("client/src/components/PublisherBrowserActions.tsx");
includes("PublisherBrowserActions", actions, [
  "openPublisherInApp",
  "openPublisherExternal",
  "Open in External Browser",
  "reportPublisherFailure",
]);

// 4. Every article entry point routes to the native reader. Publisher browser
//    actions appear only in explicit source-selection handlers.
const nativeReaderPage = read("client/src/pages/NewsArticlePage.tsx");
includes("NewsArticlePage", nativeReaderPage, [
  "useArticle(validArticleUrl ? articleUrl : null)",
  "openPublisherInApp(sourceUrl)",
  "Read original story on",
  "ShareButton",
  "article.fullText",
  "partialReason",
  "Retry",
  "fromChampionships",
  "Return to the news feed",
]);
excludes("NewsArticlePage", nativeReaderPage, [
  "hasNativeArticleReader",
  "getNewsReaderMode",
  "browserTarget",
  "openPublisherInApp(browserTarget)",
  "openPublisherExternal",
  "browserState",
  "useEffect",
]);
includes("TodayPage", read("client/src/pages/TodayPage.tsx"), [
  "useArticleOpener",
  "external: item.external",
  "void openArticle({",
]);
excludes("TodayPage", read("client/src/pages/TodayPage.tsx"), ["openPublisherInApp"]);
includes("NewsPage", read("client/src/pages/NewsPage.tsx"), [
  "useArticleOpener",
  "external: newsItem.external",
  "void openArticle({",
]);
excludes("NewsPage", read("client/src/pages/NewsPage.tsx"), ["Dialog", "PublisherBrowserActions", "Read Full Article"]);
includes("SchoolProfile", read("client/src/pages/SchoolProfile.tsx"), [
  "useArticleOpener",
  "external: newsItem.external",
  "void openArticle({",
]);
excludes("SchoolProfile", read("client/src/pages/SchoolProfile.tsx"), [
  "Dialog",
  "PublisherBrowserActions",
  "Read Full Article",
]);
const fanBlogs = read("client/src/pages/FanBlogsPage.tsx");
includes("FanBlogsPage", fanBlogs, [
  "Link",
  "/blogs/${encodeURIComponent(post.sourceId)}/${encodeURIComponent(post.slug)}",
  "openPublisherInApp(source.siteUrl)",
  "Open on {source.platform}",
  "reportPublisherFailure",
]);
excludes("FanBlogsPage", fanBlogs, ["useArticleOpener", "external: true", "openArticle({"]);
const blogPost = read("client/src/pages/ExternalFanBlogPostPage.tsx");
includes("ExternalFanBlogPostPage", blogPost, [
  "useFanBlogPost",
  "openOriginal(postUrl",
  "Read original post on",
  "ShareButton",
  "Back to Fan Blogs",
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
  "entry.sourceUrl",
  'from: "championships"',
  'returnTo: "/championships"',
]);
includes("StandingsPage", read("client/src/pages/StandingsPage.tsx"), [
  "useArticleOpener",
  "selectedChampion.sourceUrl",
  "void openArticle({",
]);
includes("notificationService", read("client/src/services/notificationService.ts"), [
  "openArticleForReading",
  "external: newsItem.external",
  "window.location.assign(path)",
]);
const appSource = read("client/src/App.tsx");
includes("App deep-link routing", appSource, [
  "openArticleFromAppPath(path, setLocation)",
  "<PublisherBrowserFailureDialog />",
]);
excludes("App old reader-mode preload", appSource, ["preloadNewsReaderMode"]);
const routesSource = read("server/routes.ts");
includes("server reader-mode route", routesSource, [
  'app.get("/api/news/reader-mode"',
  'mode: "native"',
  "NEWS_SOURCE_CONFIGS.map",
]);
includes("server article route", routesSource, [
  'app.get("/api/news/article"',
  "isSafePublisherUrl(rawUrl)",
  "fetchArticle(rawUrl)",
]);
excludes("server old reader-mode calls", routesSource, ["getNewsReaderMode", "isAllowedNewsUrl(url)"]);

// 5. Policy coverage and native reader service shape.
check(NEWS_SOURCE_CONFIGS.length >= 25, "source configs cover every feed and blog");
check(SCHOOL_NEWS_SOURCE_IDS.length === 12, "12 school sources are configured");
check(SCHOOL_NEWS_SOURCE_IDS.every((id) => getNewsSourceById(id)?.policy === "authorized-full"));
check(getNewsSourceById("conference")?.policy === "authorized-full");
check(getNewsSourceById("conference")?.articleSource === "page");
check(getNewsSourceById("bythebelt")?.policy === "authorized-full");
check(getNewsSourceById("bythebelt")?.rssContent === "full");
check(getNewsSourceById("bythebelt")?.articleSource === "rss");
check(getNewsSourceById("cbs")?.policy === "feed-excerpt");
check(getNewsSourceById("cbs")?.rssContent === "excerpt");
check(getNewsSourceById("yahoo")?.policy === "awaiting-permission");
check(getNewsSourceById("yahoo")?.rssContent === "full");
check(getNewsSourceById("athlon")?.policy === "awaiting-permission");
check(getNewsSourceById("athlon")?.rssContent === "full");
for (const id of ["footballscoop", "espn", "ap", "247sports", "on3", "google-news"]) {
  check(getNewsSourceById(id)?.policy === "summary-only", `${id} should be summary-only`);
}
for (const id of ["ballstate-of-the-union", "bg-football-talk"]) {
  check(getNewsSourceById(id)?.policy === "feed-excerpt", `${id} should be feed-excerpt`);
  check(getNewsSourceById(id)?.articleSource === "fan-blog-feed", `${id} should use fan-blog-feed`);
}
check(getNewsSourceForUrl("https://www.gozips.com/news/2027/1/2/story")?.id === "akron");
check(getNewsSourceForUrl("https://sports.yahoo.com/college-football/rss/")?.id === "yahoo");
check(getNewsSourceForUrl("https://www.cbssports.com/college-football/news/story/")?.id === "cbs");
check(getNewsSourceForUrl("https://example.com/story") === undefined);

const articleService = read("server/services/articleService.ts");
includes("articleService native resolver", articleService, [
  "effectiveNewsPolicy",
  "buildFeedArticle",
  "getArticleOverride",
  "saveArticleOverride",
  "htmlToArticleBlocks",
  "fetchSidearmStoryArticle",
  "fetchAuthorizedPageArticle",
  "partialReason",
]);
excludes("articleService old preview mode", articleService, [
  "buildPublisherPreview",
  "applyReaderMode",
  "getNewsReaderMode",
  "SUMMARY_MAX_BLOCKS",
  "process.env.NEWS_READER_MODE",
]);
const newsService = read("server/services/newsService.ts");
includes("newsService feed body separation", newsService, [
  "readFeedEntryFields",
  "extractFeedEntries",
  "registerFeedArticles",
  "rememberNewsItems",
  "feedHasFullText",
  "htmlToArticleBlocks",
]);
excludes("newsService old regex parser", newsService, ["function pickTag(", "function findFeedImage("]);

// 6. Privacy policy and data inventories disclose native-reader content and
//    explicit-only publisher connections.
const legal = read("shared/legal.ts");
includes("legal policy", legal, [
  "January 2, 2027",
  "native reader",
  "original-source link",
  "in-app browser",
  "directly to the publisher",
  "IP address",
  "Open in External Browser",
  "does not give the publisher access to the app's native features",
]);
const thirdParty = read("docs/third-party-privacy-inventory.md");
includes("third-party privacy inventory", thirdParty, [
  "January 2, 2027",
  "Publisher websites",
  "shared in-app browser",
  "Safari View Controller on iOS",
  "Chrome Custom Tabs on Android",
  "no app native bridge",
  "explicitly selects an original-source action",
  "story taps never load a publisher page automatically",
]);
const privacyInventory = read("docs/privacy-data-inventory.md");
includes("privacy data inventory", privacyInventory, [
  "January 2, 2027",
  "Native reader article payload",
  "Publisher page in shared in-app browser",
  "Device connects directly to publisher",
  "Explicit only; no automatic page load on story tap",
  "news-content:*",
]);

// 7. Device checklist, source report and scope records exist; device execution
//    stays unverified.
const doc = read("docs/in-app-publisher-browser.md");
includes("in-app browser document", doc, [
  "NOT VERIFIED on physical devices",
  "SFSafariViewController",
  "Chrome Custom Tabs",
  "Open in External Browser",
  "Done",
  "Retry",
  "no confirmation step",
  "TestFlight",
  "explicitly taps an original-source action",
]);
const nativeDoc = read("docs/native-article-reader.md");
includes("native reader document", nativeDoc, [
  "NOT VERIFIED",
  "Sidearm story detail API",
  "content:encoded",
  "news-content:*",
  "explicit original-source button",
  "NEWS_READER_MODE=summary",
]);
const sourceReport = read("docs/news-source-content-report.md");
includes("source content report", sourceReport, [
  "By The Belt",
  "awaiting-permission",
  "summary-only",
  "authorized-full",
  "Sidearm story detail API",
  "content:encoded",
  "Yahoo Sports",
  "Athlon Sports",
  "FootballScoop",
  "Google News",
]);
const rights = read("docs/ip-content-rights-register.md");
includes("rights register", rights, [
  "January 2, 2027",
  "Native article reader",
  "shared/newsSources.ts",
  "news-source-content-report.md",
  "explicit original-source link",
]);
check(
  String(pkg.scripts?.["test:services"] ?? "").includes("verify-publisher-browser.ts"),
  "test:services should run verify-publisher-browser.ts",
);
check(
  String(pkg.scripts?.["test:services"] ?? "").includes("verify-article-routing.ts"),
  "test:services should run verify-article-routing.ts",
);

console.log(`Publisher browser checks passed (${checks} assertions).`);
