/**
 * Release readiness checks for the 2.1.1 TestFlight release:
 * - production API address and release workflow safeguards;
 * - news share links point at real in-app routes or the original outlet;
 * - podcast show filters never show unrelated episodes;
 * - This Year's Champions marks a phase complete only when every applicable
 *   MAC championship is decided;
 * - preference storage keys stay unchanged for app upgrades;
 * - the fetch helper retries a sleeping server, then recovers;
 * - affiliate national stories stay visible when a reader follows schools.
 *
 * Run with `npm run test:services`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PRODUCTION_API_BASE_URL } from "../shared/appConfig";
import {
  getPhaseProgress,
  isSeasonComplete,
  CHAMPIONSHIP_ENTRIES,
  CHAMPIONSHIP_REQUIREMENTS,
  TRACKER_SEASON,
  type ChampionshipEntry,
} from "../client/src/data/championshipTracker";
import {
  BETA_DIAGNOSTICS_STORAGE_KEY,
  BETA_INSTALL_ID_STORAGE_KEY,
  BOTTOM_TABS_STORAGE_KEY,
  FAVORITE_SCHOOL_STORAGE_KEY,
  FOLLOWING_STORAGE_KEY,
  GAME_ALERTS_STORAGE_KEY,
  GAME_PUSH_TOKEN_STORAGE_KEY,
  LIVE_ACTIVITIES_STORAGE_KEY,
  NOTIFICATION_PREFERENCES_STORAGE_KEY,
  SECURITY_OUTBOX_STORAGE_KEY,
  SECURITY_SENT_STORAGE_KEY,
} from "../client/src/lib/storageKeys";
import { newsArticlePath, newsShareTarget } from "../client/src/lib/newsShare";
import { parseFollowing } from "../client/src/hooks/useFollowing";
import { newsMatchesFollowing } from "../client/src/lib/newsFilter";
import {
  fetchWithRetry,
  getServerStatus,
  resetServerStatus,
  subscribeServerStatus,
  type ServerStatusEvent,
} from "../client/src/lib/http";

const root = process.cwd();
const read = (relative: string) => readFileSync(path.join(root, relative), "utf8");

async function run(): Promise<void> {
  // 1. Production API address and release workflow.
  assert.equal(PRODUCTION_API_BASE_URL, "https://mobile-maction-api.onrender.com");
  const codemagic = read("codemagic.yaml");
  assert.match(codemagic, /ios-testflight:/, "the TestFlight workflow is retained");
  assert.match(codemagic, /bundle_identifier:\s*"CSC-POD\.MAC-APP-Like-ESPN"/);
  assert.match(codemagic, /APP_STORE_APPLE_ID:\s*"6463467308"/);
  assert.match(codemagic, /submit_to_testflight:\s*true/, "uploads builds to TestFlight");
  assert.doesNotMatch(
    codemagic,
    /^\s*-\s*MAC Chat\s*$/m,
    "2.1.1 is not distributed to the external MAC Chat group before owner authorization",
  );
  assert.doesNotMatch(
    codemagic,
    /^\s*beta_groups:\s*$/m,
    "the 2.1.1 upload assigns no TestFlight beta group before owner authorization",
  );
  const codemagicActive = codemagic
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
  assert.doesNotMatch(
    codemagicActive,
    /testFlightInternalTestingOnly|custom-export-options/i,
    "the build is not permanently marked TestFlight Internal Only, so MAC Chat can receive it later",
  );
  assert.match(codemagic, /initial(ly)?.*internal testing only|internal testing only/i, "workflow documents the internal-only rollout guard");
  assert.match(
    codemagic,
    /PlugIns\/LiveActivityWidgetExtension\.appex/,
    "Codemagic verifies the embedded Live Activity widget in the signed IPA",
  );
  assert.match(
    codemagic,
    /aps-environment/,
    "Codemagic verifies the signed app's push entitlement",
  );
  assert.match(
    codemagic,
    /test "\$APS_ENVIRONMENT" = "production"/,
    "Codemagic requires the production APNs environment in the signed app",
  );
  assert.match(codemagic, /Assets\.car/, "Codemagic verifies the widget's bundled logo assets");
  assert.match(
    codemagic,
    /com\.apple\.widgetkit-extension/,
    "Codemagic verifies the embedded widget extension configuration",
  );
  assert.match(codemagic, /NSSupportsLiveActivities/, "Codemagic verifies Live Activities are enabled in the signed app");
  assert.match(codemagic, /expire_build_submitted_for_review:\s*false/);
  assert.match(codemagic, /submit_to_app_store:\s*false/);
  assert.match(codemagic, /CURRENT_PROJECT_VERSION=\$NEXT_BUILD_NUMBER/, "the build number increments");
  assert.match(codemagic, /npm run verify:deps/, "Codemagic runs the dependency security check");
  assert.match(codemagic, /VITE_APP_BUILD=\$NEXT_BUILD_NUMBER/, "the final build number is put in VITE_APP_BUILD");
  const stepIndex = (label: string): number => {
    const index = codemagic.indexOf(label);
    assert.ok(index >= 0, `Codemagic has the step: ${label}`);
    return index;
  };
  assert.ok(
    stepIndex("Install npm dependencies") < stepIndex("Calculate iOS build number"),
    "the build number is calculated after dependencies are installed",
  );
  assert.ok(
    stepIndex("Calculate iOS build number") <
      stepIndex("Build web app with the final iOS build number"),
    "the final iOS build number is set before the web app is built",
  );
  assert.ok(
    stepIndex("Build web app with the final iOS build number") <
      stepIndex("Sync Capacitor iOS project"),
    "the web app is built before Capacitor copies it into the iOS shell",
  );
  assert.match(
    codemagic,
    /verify-native-build\.ts --web-dir dist\/public --expect "\$NEXT_BUILD_NUMBER"/,
    "Codemagic checks the embedded build number in the built web files",
  );
  assert.match(
    codemagic,
    /verify-native-build\.ts --web-dir "\$APP_PATH\/public" --expect "\$SIGNED_BUILD"/,
    "Codemagic checks the signed app's embedded build number against CFBundleVersion",
  );
  assert.match(codemagic, /PlistBuddy[^\n]*CFBundleVersion/, "Codemagic reads CFBundleVersion from the signed app");
  assert.doesNotMatch(codemagic, /APP_TESTER_VERSION/, "the build workflow does not announce an update");
  assert.match(
    codemagic,
    /mobile-maction-api\.onrender\.com/,
    "Codemagic checks the production API address",
  );
  const nativeWorkflow = read(".github/workflows/native-builds.yml");
  assert.match(
    nativeWorkflow,
    /default:\s*"https:\/\/mobile-maction-api\.onrender\.com"/,
    "native CI builds default to the production API",
  );
  assert.match(
    nativeWorkflow,
    /VITE_APP_BUILD=\$VERSION_CODE/,
    "Android CI embeds its versionCode as the web build number",
  );
  assert.match(
    nativeWorkflow,
    /VITE_APP_BUILD=\$PROJECT_BUILD/,
    "iOS CI embeds its project build number",
  );
  assert.match(
    nativeWorkflow,
    /verify-native-build\.ts --web-dir "\$app\/public" --expect "\$BUILT_BUILD"/,
    "iOS CI checks the simulator app build number and embedded web build",
  );
  const envExample = read(".env.example");
  assert.match(envExample, /VITE_API_BASE_URL=https:\/\/mobile-maction-api\.onrender\.com/);
  const pbx = read("ios/App/App.xcodeproj/project.pbxproj");
  assert.match(pbx, /PRODUCT_BUNDLE_IDENTIFIER = "CSC-POD\.MAC-APP-Like-ESPN";/);
  assert.equal((pbx.match(/PRODUCT_BUNDLE_IDENTIFIER = "CSC-POD\.MAC-APP-Like-ESPN";/g) ?? []).length, 2);
  assert.match(
    pbx,
    /PRODUCT_BUNDLE_IDENTIFIER = "CSC-POD\.MAC-APP-Like-ESPN\.LiveActivityWidget";/,
    "the Lock Screen widget extension has its own bundle ID",
  );
  assert.equal(
    (pbx.match(/CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/g) ?? []).length,
    1,
    "the Debug app build keeps the development entitlements file",
  );
  assert.match(
    pbx,
    /CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements\.release;/,
    "the Release app build uses the production entitlements file",
  );
  assert.match(
    read("ios/App/App/App.entitlements.release"),
    /<key>aps-environment<\/key>\s*<string>production<\/string>/,
    "the Release entitlement requests the production APNs environment",
  );
  const bridge = read("ios/App/App/CapacitorView.swift");
  assert.match(
    bridge,
    /registerPluginInstance\(SecurityChecksPlugin\(\)\)/,
    "the iOS bridge keeps the security checks plugin",
  );
  assert.match(
    bridge,
    /registerPluginInstance\(LiveActivityPlugin\(\)\)/,
    "the iOS bridge registers the Live Activity plugin used by Follow Live",
  );
  const androidManifestSource = read("android/app/src/main/AndroidManifest.xml");
  assert.match(
    androidManifestSource,
    /android:allowBackup="false"/,
    "Android backups stay disabled in the app manifest",
  );
  assert.match(
    androidManifestSource,
    /tools:replace="[^"]*android:allowBackup[^"]*"/,
    "the app manifest overrides a library allowBackup value in the manifest merger",
  );
  const dataExtractionRules = read("android/app/src/main/res/xml/data_extraction_rules.xml");
  assert.equal(
    (dataExtractionRules.match(/<exclude domain="root" path="\." \/>/g) ?? []).length,
    2,
    "cloud backup and device transfer both exclude the app data root",
  );
  const nativeWorkflowSource = read(".github/workflows/native-builds.yml");
  assert.match(
    nativeWorkflowSource,
    /merged Android manifest keeps backups disabled/,
    "Android CI checks the merged manifest keeps allowBackup=false",
  );
  assert.match(
    nativeWorkflowSource,
    /PlugIns\/LiveActivityWidgetExtension\.appex/,
    "native CI verifies the embedded Live Activity widget extension",
  );
  assert.match(nativeWorkflowSource, /Assets\.car/, "native CI verifies the widget logo assets");
  const widgetPlist = read("ios/App/LiveActivityWidget/Info.plist");
  assert.match(
    widgetPlist,
    /<key>NSExtensionPointIdentifier<\/key>\s*<string>com\.apple\.widgetkit-extension<\/string>/,
    "the widget is configured as a WidgetKit extension",
  );
  const gradle = read("android/app/build.gradle");
  assert.match(gradle, /applicationId "com\.mobilemaction\.app"/);
  assert.match(gradle, /versionName "2\.2\.0"/);
  assert.match(gradle, /versionCode 5/, "the Android build number is bumped for 2.2.0");
  const serverRouteSource = read("server/routes.ts");
  assert.match(
    serverRouteSource,
    /app\.use\('\/api\/operations', operationsLimiter, operationsRoutes\)/,
    "admin operations diagnostics are registered with their own rate limit",
  );
  const operationsRoute = read("server/routes/operations.ts");
  assert.match(operationsRoute, /crypto\.timingSafeEqual/, "operations diagnostics use constant-time admin key checks");
  assert.match(operationsRoute, /NODE_ENV === "production"/, "operations diagnostics close in production without a key");
  assert.match(operationsRoute, /Cache-Control/, "operations diagnostics are never cached");
  const liveRoutesSource = read("server/routes/liveActivities.ts");
  assert.match(
    liveRoutesSource,
    /LIVE_ACTIVITY_SECRET_HEADER/,
    "Live Activity routes enforce the installation-scoped credential header",
  );
  const liveServiceSource = read("server/services/liveActivityService.ts");
  assert.match(liveServiceSource, /crypto\.timingSafeEqual/, "Live Activity credentials use a constant-time compare");
  assert.match(liveServiceSource, /ORPHANED_TOKENLESS_MS/, "failed native starts do not leave orphaned server rows");
  const pushServiceSource = read("server/services/pushService.ts");
  assert.match(pushServiceSource, /crypto\.createPrivateKey/, "APNs keys are parsed at configuration time");
  assert.match(pushServiceSource, /auth_refresh/, "APNs authentication failures refresh the provider JWT once");
  assert.match(pushServiceSource, /getApnsConfigurationStatus/, "APNs configuration status is sanitized");
  console.log("ok - production API, bundle ID, workflow and production URL safeguards");

  // 2. News share links.
  const internalUrl = "https://utrockets.com/news/2026/12/1/toledo-wins.aspx?a=1&b=2";
  assert.equal(
    newsArticlePath(internalUrl),
    `/news/article?url=${encodeURIComponent(internalUrl)}`,
  );
  assert.equal(newsArticlePath(""), "/news");
  // In the browser siteUrl() adds window.location.origin; under Node it keeps
  // the path. The source check below confirms sharing goes through siteUrl().
  assert.equal(
    newsShareTarget({ url: internalUrl, external: false }),
    `/news/article?url=${encodeURIComponent(internalUrl)}`,
  );
  assert.equal(
    newsShareTarget({ url: "https://www.espn.com/college-football/story/_/id/1", external: true }),
    `/news/article?url=${encodeURIComponent("https://www.espn.com/college-football/story/_/id/1")}`,
    "a national story shares the native reader link too",
  );
  assert.equal(newsShareTarget({ url: "", external: false }), "/news");
  const newsShareSource = read("client/src/lib/newsShare.ts");
  assert.ok(
    newsShareSource.includes("siteUrl(newsArticlePath(clean))") &&
      !newsShareSource.includes("return siteUrl(clean)"),
    "every shared article link uses the native reader and is made absolute through siteUrl()",
  );
  const newsItemSource = read("client/src/components/NewsItem.tsx");
  const featuredSource = read("client/src/components/FeaturedNewsItem.tsx");
  assert.doesNotMatch(newsItemSource, /\/news\/\$\{news\.id\}/);
  assert.doesNotMatch(featuredSource, /\/news\/\$\{news\.id\}/);
  console.log("ok - news sharing uses the native article reader route for every story");

  // 3. Podcast filtering never falls back to unrelated episodes.
  const { filterPodcastEpisodes } = await import("../client/src/services/podcastFeedParser");
  const episodes = [
    { id: "1", title: "This Week in Ball State Sports: Football recap", description: "", date: "", duration: "", audioUrl: "" },
    { id: "2", title: "Cardinal Sports Update: Basketball preview", description: "", date: "", duration: "", audioUrl: "" },
    { id: "3", title: "  this week in ball state sports: Baseball  ", description: "", date: "", duration: "", audioUrl: "" },
  ];
  const filtered = filterPodcastEpisodes(episodes, "This Week in Ball State Sports");
  assert.deepEqual(filtered.map((episode) => episode.id), ["1", "3"]);
  assert.deepEqual(
    filterPodcastEpisodes(episodes, "A Show That Is Not In This Feed"),
    [],
    "no match returns an empty list, not the full feed",
  );
  assert.equal(filterPodcastEpisodes(episodes, undefined).length, 3);
  assert.equal(filterPodcastEpisodes(episodes, "   ").length, 3);
  const podcastHook = read("client/src/hooks/usePodcast.ts");
  assert.doesNotMatch(
    podcastHook,
    /filteredEpisodes\.length > 0 \? filteredEpisodes : allEpisodes/,
    "the fallback to all episodes is removed",
  );
  console.log("ok - podcast filters return an empty list when no episode matches");

  // 4. This Year's Champions completion rules.
  const seasonEntries = CHAMPIONSHIP_ENTRIES.filter((entry) => entry.season === TRACKER_SEASON);
  const fall = getPhaseProgress(seasonEntries, TRACKER_SEASON, "Fall");
  const winter = getPhaseProgress(seasonEntries, TRACKER_SEASON, "Winter");
  const spring = getPhaseProgress(seasonEntries, TRACKER_SEASON, "Spring");
  assert.equal(fall.complete, true, "all Fall 2026–27 championships are decided");
  assert.equal(fall.decided, fall.required);
  assert.equal(fall.required, 9);
  assert.equal(winter.complete, false, "Winter is not complete");
  assert.equal(winter.decided, 0);
  assert.ok(winter.required > 0, "Winter has applicable championships");
  assert.equal(spring.complete, false, "Spring is not complete");
  assert.equal(spring.decided, 0);
  assert.ok(spring.required > 0, "Spring has applicable championships");
  assert.equal(isSeasonComplete(seasonEntries, TRACKER_SEASON), false);

  // One missing Fall title makes Fall incomplete, even with eight entries.
  const fallWithoutVolleyballTournament = seasonEntries.filter(
    (entry) => !(entry.sport === "Volleyball" && entry.titleType === "regular_season"),
  );
  const partialFall = getPhaseProgress(fallWithoutVolleyballTournament, TRACKER_SEASON, "Fall");
  assert.equal(partialFall.complete, false, "one missing Fall title keeps Fall incomplete");
  assert.equal(partialFall.decided, 8);
  assert.equal(partialFall.missing.length, 1);

  // Synthetic complete season: every requirement in every phase is decided.
  const synthetic: ChampionshipEntry[] = [...seasonEntries];
  let index = 0;
  for (const requirement of CHAMPIONSHIP_REQUIREMENTS) {
    if (requirement.phase === "Fall") continue;
    index += 1;
    synthetic.push({
      season: TRACKER_SEASON,
      phase: requirement.phase,
      sport: requirement.sport,
      school: "Test School",
      titleType: requirement.titleType,
      date: `2027-01-${String(index).padStart(2, "0")}`,
      sourceUrl: "https://example.com/source",
    });
  }
  assert.equal(isSeasonComplete(synthetic, TRACKER_SEASON), true, "all phases complete = season complete");
  assert.equal(
    isSeasonComplete(synthetic.slice(0, -1), TRACKER_SEASON),
    false,
    "one missing championship keeps the season incomplete",
  );
  assert.equal(
    getPhaseProgress(seasonEntries, "2025–26", "Fall").complete,
    false,
    "entries from another season are not counted",
  );
  const trackerPage = read("client/src/pages/ChampionshipTrackerPage.tsx");
  assert.doesNotMatch(
    trackerPage,
    /seasonEntries\.some\(\(entry\) => entry\.phase === phase\)/,
    "the page no longer marks a phase complete from any single entry",
  );
  console.log("ok - a phase is complete only when all applicable championships are decided");

  // 5. Preference storage keys stay stable across app updates.
  assert.equal(FAVORITE_SCHOOL_STORAGE_KEY, "mac-favorite-school-v1");
  assert.equal(FOLLOWING_STORAGE_KEY, "mac-following-v1");
  assert.equal(BOTTOM_TABS_STORAGE_KEY, "mac-bottom-tabs-v2");
  assert.equal(GAME_ALERTS_STORAGE_KEY, "mac-game-alerts-v1");
  assert.equal(GAME_PUSH_TOKEN_STORAGE_KEY, "mac-game-push-token-v1");
  assert.equal(NOTIFICATION_PREFERENCES_STORAGE_KEY, "mac-notification-preferences-v1");
  assert.equal(LIVE_ACTIVITIES_STORAGE_KEY, "mac-live-activities-v1");
  assert.equal(BETA_DIAGNOSTICS_STORAGE_KEY, "mac-beta-diagnostics-v1");
  assert.equal(BETA_INSTALL_ID_STORAGE_KEY, "mac-beta-install-id-v1");
  assert.equal(SECURITY_SENT_STORAGE_KEY, "mac-security-sent-v1");
  assert.equal(SECURITY_OUTBOX_STORAGE_KEY, "mac-security-outbox-v1");
  assert.deepEqual(
    parseFollowing(JSON.stringify({ schools: ["toledo", "buffalo"], sports: ["football"], filterOn: true })),
    { schools: ["toledo", "buffalo"], sports: ["football"], filterOn: true },
  );
  assert.deepEqual(parseFollowing(JSON.stringify({ schools: ["toledo"] })), {
    schools: ["toledo"],
    sports: [],
    filterOn: false,
  });
  assert.deepEqual(parseFollowing("not json"), { schools: [], sports: [], filterOn: false });
  assert.deepEqual(parseFollowing(null), { schools: [], sports: [], filterOn: false });
  assert.deepEqual(parseFollowing(JSON.stringify({ schools: ["toledo", 7], sports: ["football", null] })), {
    schools: ["toledo"],
    sports: ["football"],
    filterOn: false,
  });
  for (const file of [
    "client/src/lib/favoriteSchool.ts",
    "client/src/hooks/useFollowing.ts",
    "client/src/lib/bottomTabs.tsx",
    "client/src/lib/pushAlerts.ts",
    "client/src/lib/betaMonitoring.ts",
  ]) {
    const source = read(file);
    assert.doesNotMatch(
      source,
      /localStorage\.clear\(/,
      `${file} does not clear saved preferences`,
    );
  }
  console.log("ok - preference storage keys and parsers keep existing data");

  // 6. Affiliate national stories remain visible with a school filter on.
  const affiliateItem = {
    id: "national-jmu",
    schoolId: "jmu",
    source: "ESPN",
    external: true,
    title: "James Madison field hockey wins",
    summary: "",
    publishedAt: new Date().toISOString(),
    url: "https://www.espn.com/story",
    sport: "Field Hockey",
  };
  assert.equal(
    newsMatchesFollowing(affiliateItem, ["toledo"], ["football"]),
    false,
    "a followed sport filter still applies",
  );
  assert.equal(
    newsMatchesFollowing(affiliateItem, ["toledo"], []),
    true,
    "affiliate stories stay visible when schools are followed",
  );
  assert.equal(
    newsMatchesFollowing({ ...affiliateItem, schoolId: "buffalo" }, ["toledo"], []),
    false,
    "another school's story is still filtered out",
  );
  assert.equal(
    newsMatchesFollowing({ ...affiliateItem, schoolId: "national" }, ["toledo"], []),
    true,
  );
  console.log("ok - affiliate national stories stay visible with a school filter");

  // 7. Fetch helper: cold-start retries, recovery and no unsafe retries.
  const originalFetch = globalThis.fetch;
  const events: ServerStatusEvent[] = [];
  const unsubscribe = subscribeServerStatus((event) => events.push(event));
  try {
    resetServerStatus();

    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      if (calls < 3) {
        return new Response("starting", { status: 503, headers: { "retry-after": "1" } });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;
    events.length = 0;
    const ok = await fetchWithRetry("https://example.test/api/health", {
      sleep: async () => {},
    });
    assert.equal(ok.status, 200);
    assert.equal(calls, 3, "two 503 answers are retried");
    assert.ok(events.some((event) => event.state === "retrying"), "retrying status is reported");
    assert.equal(getServerStatus().state, "online", "status returns to online after success");
    assert.deepEqual(await ok.json(), { ok: true });

    calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response("missing", { status: 404 });
    }) as typeof fetch;
    const missing = await fetchWithRetry("https://example.test/api/missing", {
      sleep: async () => {},
    });
    assert.equal(missing.status, 404);
    assert.equal(calls, 1, "a 404 is not retried");
    assert.equal(getServerStatus().state, "online", "a 404 means the server is awake");

    calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response("down", { status: 503 });
    }) as typeof fetch;
    events.length = 0;
    const stillDown = await fetchWithRetry("https://example.test/api/news", {
      attempts: 3,
      sleep: async () => {},
    });
    assert.equal(stillDown.status, 503);
    assert.equal(calls, 3);
    assert.equal(getServerStatus().state, "failed");

    calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      throw new TypeError("Failed to fetch");
    }) as typeof fetch;
    await assert.rejects(
      () =>
        fetchWithRetry("https://example.test/api/news", {
          attempts: 2,
          sleep: async () => {},
        }),
      /Failed to fetch/,
    );
    assert.equal(calls, 2, "network failures are retried");

    calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response("busy", { status: 503 });
    }) as typeof fetch;
    const post = await fetchWithRetry("https://example.test/api/push/subscribe", {
      method: "POST",
      body: "{}",
      sleep: async () => {},
    });
    assert.equal(post.status, 503);
    assert.equal(calls, 1, "a POST is not retried automatically");

    calls = 0;
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      calls += 1;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    }) as typeof fetch;
    await assert.rejects(
      () =>
        fetchWithRetry("https://example.test/api/slow", {
          attempts: 2,
          timeoutMs: 15,
          sleep: async () => {},
        }),
      (error: unknown) => (error as { name?: string })?.name === "TimeoutError",
      "a hung request times out and retries",
    );
    assert.equal(calls, 2);
    console.log("ok - fetch helper retries cold starts, recovers and skips unsafe retries");
  } finally {
    globalThis.fetch = originalFetch;
    unsubscribe();
    resetServerStatus();
  }

  console.log("All release readiness checks passed.");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
