/**
 * Offline regression checks for the shared in-app publisher browser.
 *
 * These checks cover URL classification, native plugin sync, routing of every
 * news entry point, privacy text and the physical-device checklist. Device
 * behavior itself is NOT VERIFIED until it is run on real iOS and Android
 * hardware; see docs/in-app-publisher-browser.md.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  NATIVE_NEWS_READER_HOSTS,
  hostMatchesDomain,
  isNativeNewsReaderUrl,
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
  "Browser.open({ url: target, presentationStyle: \"fullscreen\" })",
  "Capacitor.isNativePlatform()",
  "window.open(target, \"_system\", \"noopener,noreferrer\")",
  "url.username || url.password",
  "url.protocol !== \"https:\" && url.protocol !== \"http:\"",
  "isNativeNewsReaderUrl(url)",
]);
excludes("publisherBrowser", helper, ["<iframe", "iframe", "loadUrl(", "location.href", "allowNavigation"]);
const actions = read("client/src/components/PublisherBrowserActions.tsx");
includes("PublisherBrowserActions", actions, [
  "openPublisherInApp",
  "openPublisherExternal",
  "Open in External Browser",
  "Read full story on",
]);

// 4. Every news entry point sends non-native stories to the in-app browser,
//    while permitted native sources keep the existing native reader.
const nativeReaderPage = read("client/src/pages/NewsArticlePage.tsx");
includes("NewsArticlePage", nativeReaderPage, [
  "hasNativeArticleReader(articleUrl)",
  "useArticle(nativeReader ? articleUrl : null)",
  "PublisherBrowserActions",
  "Return to the news feed",
  "fromChampionships",
]);
includes("TodayPage", read("client/src/pages/TodayPage.tsx"), [
  "hasNativeArticleReader(item.url, item.external)",
  "openPublisherInApp(item.url)",
]);
includes("NewsPage", read("client/src/pages/NewsPage.tsx"), [
  "hasNativeArticleReader",
  "PublisherBrowserActions",
]);
includes("SchoolProfile", read("client/src/pages/SchoolProfile.tsx"), [
  "hasNativeArticleReader(selectedNews.url, selectedNews.external)",
  "PublisherBrowserActions",
]);
includes("FanBlogsPage", read("client/src/pages/FanBlogsPage.tsx"), [
  "openPublisherInApp(source.siteUrl)",
  "event.preventDefault()",
]);
includes("ExternalFanBlogPostPage", read("client/src/pages/ExternalFanBlogPostPage.tsx"), [
  "PublisherBrowserActions",
]);
includes("ChampionshipTrackerPage", read("client/src/pages/ChampionshipTrackerPage.tsx"), [
  "hasNativeArticleReader(entry.sourceUrl)",
  "openPublisherInApp(entry.sourceUrl)",
]);
includes("StandingsPage", read("client/src/pages/StandingsPage.tsx"), [
  "hasNativeArticleReader(selectedChampion.sourceUrl)",
  "openPublisherInApp(selectedChampion.sourceUrl)",
]);
includes("notificationService", read("client/src/services/notificationService.ts"), [
  "hasNativeArticleReader(newsItem.url, newsItem.external)",
  "openPublisherInApp(newsItem.url)",
  "newsArticlePath(newsItem.url)",
]);

// 5. Full-text extraction stays off by default; only the allowlisted native
//    hosts use the native article route.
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
]);
check(
  String(pkg.scripts?.["test:services"] ?? "").includes("verify-publisher-browser.ts"),
  "test:services should run verify-publisher-browser.ts",
);

console.log(`Publisher browser checks passed (${checks} assertions).`);
