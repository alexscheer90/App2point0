/**
 * Offline regression checks for the shared in-app publisher browser.
 *
 * These checks cover URL classification, native plugin sync, browser helper
 * safety, routing of every article entry point, privacy text and the
 * physical-device checklist. Runtime target/failure checks live in
 * scripts/verify-article-routing.ts. Device behavior itself is NOT VERIFIED
 * until it is run on real iOS and Android hardware; see
 * docs/in-app-publisher-browser.md.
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

// 1. Shared URL classifier and server allowlist agree.
check(NATIVE_NEWS_READER_HOSTS.length >= 16, "shared native reader allowlist should list the school and conference hosts");
for (const host of ["getsomemaction.com", "gozips.com", "ballstatesports.com", "bythebelt.com"]) {
  check(NATIVE_NEWS_READER_HOSTS.includes(host as (typeof NATIVE_NEWS_READER_HOSTS)[number]), `allowlist should include ${host}`);
}
for (const url of [
  "https://gozips.com/news/2027/1/2/story",
  "https://www.bgsufalcons.com/news/story",
  "http://getsomemaction.com/news/story",
]) {
  check(isNativeNewsReaderUrl(url), `native reader should accept ${url}`);
  check(isSafePublisherUrl(url), `publisher URL check should accept ${url}`);
  check(isAllowedNewsUrl(url), `server allowlist should accept ${url}`);
}
for (const url of [
  "https://gozips.com.evil.example/news/story",
  "https://evil.example/gozips.com/news/story",
  "https://notgozips.com/news/story",
  "https://user:pass@gozips.com/news/story",
  "javascript:alert(1)",
  "https://example.com/news/story",
]) {
  check(!isNativeNewsReaderUrl(url), `native reader should reject ${url}`);
  check(!isAllowedNewsUrl(url), `server allowlist should reject ${url}`);
}
for (const url of [
  "https://gozips.com.evil.example/news/story",
  "https://example.com/news/story",
]) {
  check(isSafePublisherUrl(url), `publisher URL check should safely allow any web URL: ${url}`);
}
for (const url of ["https://user:pass@gozips.com/news/story", "javascript:alert(1)", "file:///etc/passwd"]) {
  check(!isSafePublisherUrl(url), `publisher URL check should reject unsafe URL: ${url}`);
}
check(hostMatchesDomain("GOZIPS.COM.", ["gozips.com"]), "host matching should be case-insensitive and allow a trailing dot");
check(
  publisherHostLabel("https://www.espn.com/story") === "espn.com",
  "publisher label should be a short host without www",
);
includes("server urlAllowlist", read("server/lib/urlAllowlist.ts"), [
  "import { NATIVE_NEWS_READER_HOSTS } from \"../../shared/newsReader\"",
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
  "import { Browser } from \"@capacitor/browser\"",
  "attemptInAppOpen",
  "Browser.open({ url: next, presentationStyle: \"fullscreen\" })",
  "Capacitor.isNativePlatform()",
  "window.open(\"\", \"_blank\")",
  "opened.opener = null",
  "window.open(target, \"_system\", \"noopener,noreferrer\")",
  "isNativeNewsReaderUrl(url)",
  "isSafePublisherUrl(url)",
]);
excludes("publisherBrowser", helper, [
  "<iframe",
  "iframe",
  "loadUrl(",
  "allowNavigation",
  "window.location",
  "location.assign",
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
  "role=\"alertdialog\"",
]);
const actions = read("client/src/components/PublisherBrowserActions.tsx");
includes("PublisherBrowserActions", actions, [
  "openPublisherInApp",
  "openPublisherExternal",
  "Open in External Browser",
  "reportPublisherFailure",
]);

// 4. Every article entry point opens automatically. Non-native and summary
//    mode stories use the in-app browser; allowed full stories use the reader.
const nativeReaderPage = read("client/src/pages/NewsArticlePage.tsx");
includes("NewsArticlePage", nativeReaderPage, [
  "hasNativeArticleReader(articleUrl)",
  "useArticle(shouldFetchArticle ? articleUrl : null)",
  "getNewsReaderMode",
  "openPublisherInApp(browserTarget)",
  "openPublisherExternal(browserTarget)",
  "Retry",
  "Open in External Browser",
  "role={failed ? \"alert\" : undefined}",
  "Return to the news feed",
  "fromChampionships",
]);
excludes("NewsArticlePage", nativeReaderPage, ["PublisherBrowserActions", "Read full story on"]);
includes("TodayPage", read("client/src/pages/TodayPage.tsx"), [
  "useArticleOpener",
  "external: item.external",
  "void openArticle({",
]);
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
includes("FanBlogsPage", read("client/src/pages/FanBlogsPage.tsx"), [
  "useArticleOpener",
  "post.url",
  "source.siteUrl",
  "external: true",
]);
includes("ExternalFanBlogPostPage", read("client/src/pages/ExternalFanBlogPostPage.tsx"), [
  "openPublisherInApp(postUrl)",
  "openPublisherExternal(postUrl)",
  "Retry",
  "Open in External Browser",
]);
includes("ChampionshipTrackerPage", read("client/src/pages/ChampionshipTrackerPage.tsx"), [
  "useArticleOpener",
  "entry.sourceUrl",
  "from: \"championships\"",
  "returnTo: \"/championships\"",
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
includes("App deep-link routing", read("client/src/App.tsx"), [
  "openArticleFromAppPath(path, setLocation)",
  "preloadNewsReaderMode()",
  "<PublisherBrowserFailureDialog />",
]);
includes("server reader-mode route", read("server/routes.ts"), [
  "app.get(\"/api/news/reader-mode\"",
  "getNewsReaderMode()",
]);

// 5. Full-text extraction stays off by default; only the allowlisted native
//    hosts with full mode use the native article route.
const articleService = read("server/services/articleService.ts");
includes("articleService default mode", articleService, [
  "process.env.NEWS_READER_MODE ?? \"\"",
  ".toLowerCase() === \"full\"",
  "? \"full\"",
  ": \"summary\"",
]);

// 6. Privacy policy and data inventories disclose direct publisher connections.
const legal = read("shared/legal.ts");
includes("legal policy", legal, [
  "January 2, 2027",
  "in-app browser",
  "directly to the publisher",
  "IP address",
  "Open in External Browser",
  "does not give the publisher access to the app's native features",
]);
includes("third-party privacy inventory", read("docs/third-party-privacy-inventory.md"), [
  "January 2, 2027",
  "Publisher websites",
  "shared in-app browser",
  "Safari View Controller on iOS",
  "Chrome Custom Tabs on Android",
  "no app native bridge",
]);
includes("privacy data inventory", read("docs/privacy-data-inventory.md"), [
  "January 2, 2027",
  "Publisher page in shared in-app browser",
  "Device connects directly to publisher",
]);

// 7. Device checklist and scope record exist; device execution stays unverified.
const doc = read("docs/in-app-publisher-browser.md");
includes("in-app browser document", doc, [
  "NOT VERIFIED on physical devices",
  "SFSafariViewController",
  "Chrome Custom Tabs",
  "Open in External Browser",
  "Done",
  "Retry",
  "no confirmation",
  "TestFlight",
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
