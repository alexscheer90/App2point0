/**
 * Targeted regression checks for the 2.2.0 final beta stabilization pass:
 * - news filters and favorite priority run before pagination;
 * - feed switching drops late pages and pages from the previous school;
 * - a background news refresh fills the feed automatically;
 * - Game Details polling stops for finished games and stays fast only when
 *   a live game or pending data needs it;
 * - radio streams survive a pending/failed refresh and arrive after a
 *   background lookup, and loading is distinct from unavailable.
 *
 * Run with `npm run test:services`.
 */
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
});
const globals = globalThis as unknown as Record<string, unknown>;
globals.window = dom.window;
globals.document = dom.window.document;
globals.HTMLElement = dom.window.HTMLElement;
globals.Node = dom.window.Node;
Object.defineProperty(dom.window.navigator, "onLine", { value: true, configurable: true });
Object.defineProperty(globals, "navigator", {
  value: dom.window.navigator,
  configurable: true,
});
globals.IS_REACT_ACT_ENVIRONMENT = true;

const React = await import("react");
const { act } = React;
const { createRoot } = await import("react-dom/client");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
const { filterAndPrioritizeNews } = await import("../client/src/lib/newsFilter");
const { buildNewsPageParams } = await import("../client/src/services/newsFeedParser");
const { shouldRefreshGameDetails, gameDetailsPollMs } = await import("../shared/gamePolling");
const { hasPlayableGameAudio, mergeGameMedia } = await import("../shared/media");
const mediaService = await import("../server/services/gameMediaService");
const { useNews } = await import("../client/src/hooks/useNews");
type NewsItem = import("../shared/schema").NewsItem;
type Game = import("../shared/schema").Game;

const originalFetch = globalThis.fetch;
let fetchHandler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  if (!fetchHandler) throw new Error("No fetch handler installed for this check.");
  return fetchHandler(input, init);
}) as typeof fetch;

function flush(ms = 20) {
  return act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function newsItem(
  id: string,
  schoolId: string,
  sport: string,
  publishedAt: string,
  url = `https://example.test/${id}`,
): NewsItem {
  return {
    id,
    schoolId,
    title: `Story ${id}`,
    summary: "",
    publishedAt,
    url,
    sport,
  } as NewsItem;
}

try {
  // ---------------------------------------------------------------------------
  // 1. News filter and favorite priority run before pagination.
  // ---------------------------------------------------------------------------
  const latest = "2026-12-31T12:00:00.000Z";
  const older = (hours: number) => new Date(Date.parse(latest) - hours * 3600_000).toISOString();
  const feed: NewsItem[] = [
    newsItem("ohio-basketball-1", "ohio", "Men's Basketball", older(1)),
    newsItem("toledo-football-1", "toledo", "Football", older(2)),
    newsItem("buffalo-football-1", "buffalo", "Football", older(3)),
    newsItem("ohio-football-1", "ohio", "Football", older(4)),
    newsItem("toledo-football-2", "toledo", "Football", older(5)),
    newsItem("toledo-basketball-1", "toledo", "Men's Basketball", older(6)),
    newsItem("toledo-football-3", "toledo", "Football", older(7)),
    // The same link appears on two school feeds and must appear only once.
    newsItem("toledo-football-dup", "toledo", "Football", older(8), "https://example.test/shared-story"),
    newsItem("ohio-football-dup", "ohio", "Football", older(8), "https://example.test/shared-story"),
  ];

  const filtered = filterAndPrioritizeNews(feed, {
    schools: ["toledo"],
    sports: ["football"],
  });
  assert.deepEqual(
    filtered.map((item) => item.id),
    ["toledo-football-1", "toledo-football-2", "toledo-football-3", "toledo-football-dup"],
    "school and sport filters apply to the whole feed before a page is cut",
  );
  // The unfiltered page 1 (first two stories) has no Toledo football stories.
  // After filtering, matching stories that were beyond that page are on page 1.
  const firstFilteredPage = filtered.slice(0, 2);
  assert.deepEqual(
    firstFilteredPage.map((item) => item.id),
    ["toledo-football-1", "toledo-football-2"],
    "matching stories beyond the unfiltered first page are not hidden",
  );
  assert.equal(filtered.length, 4, "the total count is the filtered count");

  const prioritized = filterAndPrioritizeNews(feed, {
    schools: ["toledo", "ohio"],
    sports: ["football"],
    favoriteSchoolId: "toledo",
  });
  assert.deepEqual(
    prioritized.map((item) => item.id),
    [
      "toledo-football-1",
      "toledo-football-2",
      "ohio-football-1",
      "toledo-football-3",
      "toledo-football-dup",
    ],
    "favorite stories lead and duplicate links collapse before pagination",
  );
  assert.equal(
    new Set(prioritized.map((item) => item.url)).size,
    prioritized.length,
    "no duplicate article link reaches a page",
  );

  const params = buildNewsPageParams("all", {
    limit: 30,
    offset: 30,
    schools: ["toledo", "ohio", "toledo"],
    sports: ["football"],
    favoriteSchoolId: "toledo",
  });
  assert.equal(params.get("schoolId"), null, "all-school request has no schoolId");
  assert.equal(params.get("schools"), "ohio,toledo", "school filters are sorted and unique");
  assert.equal(params.get("sports"), "football");
  assert.equal(params.get("favorite"), "toledo");
  assert.equal(params.get("offset"), "30");
  console.log("ok - news filters and favorite priority apply before pagination");

  // ---------------------------------------------------------------------------
  // 2. Game Details polling only for live games or pending data.
  // ---------------------------------------------------------------------------
  const now = Date.parse("2026-12-31T18:00:00.000Z");
  const at = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
  const game = (status: Game["status"], startMinutes: number, refreshing = false) =>
    ({
      status,
      startTime: at(startMinutes),
      scheduledTime: at(startMinutes),
      refreshing,
    }) as Pick<Game, "status" | "startTime" | "scheduledTime"> & { refreshing?: boolean };

  assert.equal(
    shouldRefreshGameDetails(game("final", -60, true), now),
    false,
    "a final game close to its start time is not refreshed",
  );
  assert.equal(gameDetailsPollMs(game("final", -60, true), now), false, "polling stops after a final");
  assert.equal(gameDetailsPollMs(game("cancelled", -30, true), now), false, "cancelled games stop at once");
  assert.equal(
    gameDetailsPollMs(game("postponed", -30, true), now),
    false,
    "postponed games stop at once",
  );

  assert.equal(shouldRefreshGameDetails(game("live", -45), now), true);
  assert.equal(gameDetailsPollMs(game("live", -45), now), 15_000, "live games use the normal poll");
  assert.equal(
    gameDetailsPollMs(game("live", -45, true), now),
    2500,
    "live games with a pending refresh check faster",
  );
  assert.equal(
    shouldRefreshGameDetails(game("delayed", -20), now),
    true,
    "delayed games can resume",
  );
  assert.equal(gameDetailsPollMs(game("suspended", -20), now), 15_000);
  assert.equal(
    shouldRefreshGameDetails(game("scheduled", 60), now),
    true,
    "a game near tip-off is pending data",
  );
  assert.equal(gameDetailsPollMs(game("scheduled", 60), now), 60_000);
  assert.equal(gameDetailsPollMs(game("scheduled", 60, true), now), 2500);
  assert.equal(
    shouldRefreshGameDetails(game("scheduled", 8 * 60), now),
    false,
    "a game hours away does not ask the provider",
  );
  assert.equal(gameDetailsPollMs(game("scheduled", 8 * 60), now), false);
  assert.equal(
    gameDetailsPollMs(game("scheduled", -10 * 60, true), now),
    false,
    "an old scheduled game outside the pending window stops polling",
  );
  console.log("ok - Game Details polling stops for finished games and is faster only when needed");

  // ---------------------------------------------------------------------------
  // 3. Radio stream cache: background lookup, verified preservation, state merge.
  // ---------------------------------------------------------------------------
  const audioGame = {
    id: "test-media-game",
    sportId: "football",
    homeTeamId: "toledo",
    awayTeamId: "ohio",
    homeTeamName: "Toledo",
    awayTeamName: "Ohio",
    startTime: at(0),
    scheduledTime: at(0),
    status: "live",
    links: { s_audio: "https://www.iheart.com/live/test-station-1234/" },
  } as unknown as Game;

  const iheartResponse = (html: string, streams: Record<string, string>) =>
    async (input: RequestInfo | URL): Promise<Response> => {
      const url = String(input);
      if (url.includes("api.iheart.com")) {
        return new Response(JSON.stringify({ hits: [{ streams }] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(html, { status: 200, headers: { "content-type": "text/html" } });
    };

  // (a) A stale verified stream answers at once and survives a failed refresh.
  mediaService.resetGameMediaCacheForTests();
  const verifiedAudio = {
    available: true,
    provider: "iHeartRadio",
    streamUrl: "https://stream.revma.ihrhls.com/zc1234",
    externalUrl: "https://www.iheart.com/live/test-station-1234/",
    externalLabel: "Open on iHeartRadio",
  };
  mediaService.seedGameMediaCacheForTests(audioGame, verifiedAudio, Date.now() - 6 * 60_000);
  const pendingRefresh = deferred<Response>();
  fetchHandler = () => pendingRefresh.promise;
  const duringRefresh = await mediaService.resolveGameMedia(audioGame);
  assert.equal(duringRefresh.audio?.available, true, "verified stream stays available during refresh");
  assert.equal(duringRefresh.audio?.streamUrl, verifiedAudio.streamUrl);
  assert.equal(
    mediaService.isGameMediaRefreshing(audioGame),
    true,
    "the server reports that audio is still refreshing",
  );
  pendingRefresh.resolve(new Response("<html>no stream listed</html>", { status: 200 }));
  await flush(30);
  assert.equal(mediaService.isGameMediaRefreshing(audioGame), false);
  const afterFailedRefresh = await mediaService.resolveGameMedia(audioGame);
  assert.equal(
    afterFailedRefresh.audio?.streamUrl,
    verifiedAudio.streamUrl,
    "a failed refresh never replaces the previously verified stream",
  );

  // (b) A cached unavailable answer refreshes in the background and the stream
  // becomes available on a later request without a manual refresh.
  mediaService.resetGameMediaCacheForTests();
  mediaService.seedGameMediaCacheForTests(
    audioGame,
    { available: false, provider: "iHeartRadio" },
    Date.now() - 3 * 60_000,
  );
  const firstLookup = deferred<Response>();
  let fetchCount = 0;
  fetchHandler = async (input, init) => {
    fetchCount += 1;
    if (fetchCount === 1) return firstLookup.promise;
    return iheartResponse('"stream":1234', {
      secure_shoutcast_stream: "http://stream.revma.ihrhls.com/zc1234",
    })(input, init);
  };
  const pendingMedia = await mediaService.resolveGameMedia(audioGame);
  assert.equal(pendingMedia.audio?.available, false, "cached unavailable is returned while loading");
  assert.equal(
    mediaService.isGameMediaRefreshing(audioGame),
    true,
    "loading is marked as refreshing, not as a final unavailable state",
  );
  firstLookup.resolve(new Response('<html>"stream":1234</html>', { status: 200 }));
  await flush(40);
  assert.equal(mediaService.isGameMediaRefreshing(audioGame), false);
  const resolvedMedia = await mediaService.resolveGameMedia(audioGame);
  assert.equal(resolvedMedia.audio?.available, true, "the stream becomes available after background loading");
  assert.equal(resolvedMedia.audio?.streamUrl, "https://stream.revma.ihrhls.com/zc1234");

  // (c) A game with no audio link is genuinely unavailable without refreshing.
  mediaService.resetGameMediaCacheForTests();
  const noAudioGame = { ...audioGame, id: "test-no-audio", links: {} } as unknown as Game;
  const noAudio = await mediaService.resolveGameMedia(noAudioGame);
  assert.equal(noAudio.audio, null);
  assert.equal(mediaService.isGameMediaRefreshing(noAudioGame), false);

  // (d) The client keeps a verified stream while a pending response has none,
  // and accepts a completed unavailable answer as genuinely unavailable.
  const prior = {
    gameId: audioGame.id,
    audio: verifiedAudio,
    watch: [],
  };
  assert.equal(hasPlayableGameAudio(prior), true);
  const pending = mergeGameMedia(prior, {
    gameId: audioGame.id,
    audio: null,
    watch: [],
    refreshing: true,
  });
  assert.deepEqual(pending.audio, verifiedAudio, "pending refresh does not wipe the playable stream");
  assert.equal(pending.refreshing, true);
  const unavailable = mergeGameMedia(
    { ...prior, audio: { available: false, provider: "iHeartRadio" } },
    { gameId: audioGame.id, audio: null, watch: [], refreshing: true },
  );
  assert.equal(unavailable.audio, null, "a pending response replaces an unavailable cache");
  assert.equal(unavailable.refreshing, true);
  const settled = mergeGameMedia(prior, {
    gameId: audioGame.id,
    audio: null,
    watch: [],
    refreshing: false,
  });
  assert.equal(settled.audio, null, "a finished response is taken as the latest answer");
  assert.equal(settled.refreshing, false);
  console.log("ok - radio streams survive refresh, arrive after loading and distinguish pending/unavailable");

  // ---------------------------------------------------------------------------
  // 4. useNews: switching schools drops late pages; background refresh fills.
  // ---------------------------------------------------------------------------
  let latestHook: ReturnType<typeof useNews> | null = null;
  let client: InstanceType<typeof QueryClient> | null = null;
  let root: ReturnType<typeof createRoot> | null = null;
  let container: HTMLElement | null = null;

  function Probe({ schoolId }: { schoolId: string }) {
    latestHook = useNews(schoolId, undefined, null, {});
    return null;
  }

  async function renderProbe(schoolId: string, reset = false) {
    if (reset) {
      if (root) {
        await act(async () => root?.unmount());
        root = null;
      }
      container?.remove();
      dom.window.localStorage.clear();
      container = document.createElement("div");
      document.body.appendChild(container);
      root = createRoot(container);
      client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      latestHook = null;
    }
    assert.ok(client && root, "hook harness is ready");
    await act(async () => {
      root!.render(
        React.createElement(
          QueryClientProvider,
          { client: client! },
          React.createElement(Probe, { schoolId }),
        ),
      );
    });
    await flush(30);
  }

  const envelope = (items: NewsItem[], extra: Record<string, unknown> = {}) => ({
    items,
    total: items.length,
    offset: 0,
    limit: 30,
    hasMore: false,
    nextOffset: null,
    updatedAt: latest,
    lastSuccessAt: latest,
    stale: false,
    refreshing: false,
    ...extra,
  });
  const json = (value: unknown) =>
    new Response(JSON.stringify(value), {
      status: 200,
      headers: { "content-type": "application/json" },
    });

  const lateToledoPage = deferred<Response>();
  const requested: string[] = [];
  fetchHandler = async (input) => {
    const url = new URL(String(input), "http://localhost");
    requested.push(url.pathname + url.search);
    const schoolId = url.searchParams.get("schoolId");
    const offset = Number(url.searchParams.get("offset") ?? "0");
    if (schoolId === "toledo" && offset === 0) {
      const story = newsItem("toledo-1", "toledo", "Football", latest);
      return json(envelope([story], { hasMore: true, nextOffset: 30, total: 2 }));
    }
    if (schoolId === "toledo" && offset === 30) return lateToledoPage.promise;
    if (schoolId === "ohio" && offset === 0) {
      const story = newsItem("ohio-1", "ohio", "Football", latest);
      return json(envelope([story], { total: 1 }));
    }
    return json(envelope([]));
  };

  await renderProbe("toledo", true);
  assert.deepEqual(
    latestHook?.items.map((item) => item.id),
    ["toledo-1"],
    "the first school renders its own page",
  );
  await act(async () => latestHook?.loadMore());
  await flush(20);
  assert.ok(
    requested.some((url) => url.includes("schoolId=toledo") && url.includes("offset=30")),
    "Load more requests the next page for the current school",
  );

  await renderProbe("ohio");
  assert.deepEqual(
    latestHook?.items.map((item) => item.id),
    ["ohio-1"],
    "switching schools shows only the new school's stories",
  );
  assert.equal(latestHook?.isLoadingMore, false, "the new feed does not inherit loading state");
  lateToledoPage.resolve(
    json(
      envelope([newsItem("toledo-30", "toledo", "Football", older(10))], {
        offset: 30,
        total: 2,
        nextOffset: null,
      }),
    ),
  );
  await flush(30);
  assert.deepEqual(
    latestHook?.items.map((item) => item.id),
    ["ohio-1"],
    "a late page from the previous school is dropped",
  );
  assert.equal(latestHook?.isLoadingMore, false);

  // A cached refresh response fills the feed automatically after it finishes.
  let buffaloCalls = 0;
  fetchHandler = async (input) => {
    const url = new URL(String(input), "http://localhost");
    if (url.searchParams.get("schoolId") !== "buffalo") return json(envelope([]));
    buffaloCalls += 1;
    if (buffaloCalls === 1) {
      return json(envelope([], { stale: true, refreshing: true }));
    }
    return json(envelope([newsItem("buffalo-1", "buffalo", "Wrestling", latest)], { total: 1 }));
  };
  await renderProbe("buffalo", true);
  assert.equal(latestHook?.items.length, 0, "the cached refresh starts with no rows yet");
  assert.equal(latestHook?.refreshing, true, "the feed reports the background refresh");
  await flush(3200);
  assert.ok(buffaloCalls >= 2, "the feed polls while the background refresh is running");
  assert.deepEqual(
    latestHook?.items.map((item) => item.id),
    ["buffalo-1"],
    "the completed background refresh populates the feed without a manual refresh",
  );
  assert.equal(latestHook?.refreshing, false);

  if (root) await act(async () => root?.unmount());
  client?.clear();
  console.log("ok - news feed switching drops old pages and background refreshes fill automatically");

  // A large conference calendar must stay in local storage so a new tab or a
  // cold start can show it before fresh data arrives, without an API wait.
  const { writeCachedData, readCachedData } = await import("../client/src/lib/persistentCache");
  dom.window.localStorage.clear();
  dom.window.sessionStorage.clear();
  const largeCalendar = {
    games: Array.from({ length: 2600 }, (_, index) => ({
      id: `game-${index}`,
      description: "x".repeat(100),
    })),
  };
  writeCachedData("calendar:all", largeCalendar, { staleAfterMs: 300_000 });
  const storedLocal = dom.window.localStorage.getItem("mac-cache:v3:calendar:all");
  assert.ok(
    storedLocal && storedLocal.length > 250_000 && storedLocal.length <= 450_000,
    "the large calendar uses the allowed persistent cache size",
  );
  assert.equal(
    dom.window.sessionStorage.getItem("mac-cache:v3:calendar:all"),
    null,
    "the large calendar is saved in local storage, not only the current tab",
  );
  dom.window.sessionStorage.clear();
  assert.deepEqual(
    readCachedData<typeof largeCalendar>("calendar:all")?.data,
    largeCalendar,
    "a new tab can read the large calendar from local storage",
  );
  console.log("ok - large cached feeds stay available across tabs in local storage");

  console.log("All stabilization regression checks passed.");
  dom.window.close();
  process.exit(0);
} finally {
  globalThis.fetch = originalFetch;
}
