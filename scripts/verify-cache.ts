/**
 * Regression checks for the persistent last-good cache.
 *
 * - Switching to a new cache key during a slow load never shows the previous
 *   key's data.
 * - A failed or unavailable request for one key never shows or overwrites data
 *   that belongs to another key.
 * - Failed, stale, unavailable, empty or missing responses never replace the
 *   last good cached copy.
 * - A request that finishes after the screen moved to another key writes only
 *   its own key.
 *
 * The hook tests use the real useCachedQuery hook with React Query and a small
 * jsdom window, so the test exercises the same code path as the app.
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
const { useCachedQuery } = await import("../client/src/hooks/useCachedQuery");
const {
  clearCachedData,
  isPersistableCachedData,
  readCachedData,
  writeCachedData,
} = await import("../client/src/lib/persistentCache");

interface ProbeState {
  data: unknown;
  status: string;
  isError: boolean;
  isLoading: boolean;
  isFetching: boolean;
}

interface ProbeProps {
  cacheKey: string;
  queryFn: () => Promise<unknown>;
  persist?: boolean;
  forCache?: (data: any) => unknown;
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

let latest: ProbeState | null = null;
let root: ReturnType<typeof createRoot> | null = null;
let container: HTMLElement | null = null;
let client: InstanceType<typeof QueryClient> | null = null;

function Probe({ cacheKey, queryFn, persist = true, forCache }: ProbeProps) {
  const result = useCachedQuery<unknown>({
    queryKey: ["verify-cache", cacheKey],
    cacheKey,
    queryFn,
    persist,
    forCache,
    staleTime: 0,
    retry: false,
    gcTime: 60_000,
  });
  latest = {
    data: result.data,
    status: result.status,
    isError: result.isError,
    isLoading: result.isLoading,
    isFetching: result.isFetching,
  };
  return null;
}

async function flush(ms = 25) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

async function resetHarness(options: { clearCache?: boolean } = {}) {
  if (root) {
    await act(async () => {
      root?.unmount();
    });
    root = null;
  }
  container?.remove();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 0, gcTime: 60_000 },
    },
  });
  latest = null;
  if (options.clearCache) {
    dom.window.localStorage.clear();
    dom.window.sessionStorage.clear();
  }
}

async function renderProbe(props: ProbeProps) {
  const currentClient = client;
  const currentRoot = root;
  assert.ok(currentClient && currentRoot, "test harness is ready");
  await act(async () => {
    currentRoot.render(
      React.createElement(
        QueryClientProvider,
        { client: currentClient },
        React.createElement(Probe, props),
      ),
    );
  });
  await flush();
}

// --- (a) switching keys during a slow load never shows the old key's data ---
await resetHarness({ clearCache: true });
writeCachedData("A", [{ id: "A1" }]);
const slowA = deferred<unknown>();
await renderProbe({ cacheKey: "A", queryFn: () => slowA.promise });
assert.deepEqual(latest?.data, [{ id: "A1" }], "A shows its own saved copy at once");
assert.equal(latest?.isFetching, true, "A starts a slow background refresh");

const slowB = deferred<unknown>();
await renderProbe({ cacheKey: "B", queryFn: () => slowB.promise });
assert.equal(latest?.data, undefined, "B must not show A's saved data while it loads");
assert.equal(latest?.isLoading, true, "a key with no cache starts in loading state");
assert.equal(latest?.status, "pending");
assert.equal(readCachedData("B"), null, "B has no saved copy yet");

// A's request finishes after the screen moved to B. It may update A's cache,
// but it must not touch B's display or B's cache.
slowA.resolve([{ id: "A2" }]);
await flush();
assert.equal(latest?.data, undefined, "A's late response must not appear under B");
assert.deepEqual(
  readCachedData("A")?.data,
  [{ id: "A2" }],
  "A's late response saves to A's own key",
);
assert.equal(readCachedData("B"), null, "A's late response must not save under B");

slowB.resolve([{ id: "B1" }]);
await flush();
assert.deepEqual(latest?.data, [{ id: "B1" }], "B shows its own response after it arrives");
assert.deepEqual(readCachedData("B")?.data, [{ id: "B1" }]);

// Switch back to A after its query left memory: A's saved copy shows at once.
client?.removeQueries({ queryKey: ["verify-cache", "A"] });
assert.deepEqual(readCachedData("A")?.data, [{ id: "A2" }]);
const slowAgainA = deferred<unknown>();
await renderProbe({ cacheKey: "A", queryFn: () => slowAgainA.promise });
assert.deepEqual(
  latest?.data,
  [{ id: "A2" }],
  "switching back to A shows A's saved copy, not B's data",
);
slowAgainA.resolve([{ id: "A3" }]);
await flush();
assert.deepEqual(readCachedData("A")?.data, [{ id: "A3" }]);
assert.deepEqual(readCachedData("B")?.data, [{ id: "B1" }], "B's cache is unchanged");
console.log("ok - switching cache keys during slow loads never shows the previous selection");

// --- (b) an unavailable or failed key never shows another key's data ---
await resetHarness({ clearCache: true });
writeCachedData("A", [{ id: "A1" }]);
const pendingA = deferred<unknown>();
await renderProbe({ cacheKey: "A", queryFn: () => pendingA.promise });
await renderProbe({
  cacheKey: "B",
  queryFn: async () => {
    throw new Error("network unavailable");
  },
});
assert.equal(latest?.data, undefined, "failed B must not display A's cached data");
assert.equal(latest?.isError, true);
assert.equal(latest?.isLoading, false);
assert.equal(readCachedData("B"), null);
pendingA.resolve([{ id: "A1" }]);

await renderProbe({
  cacheKey: "B-unavailable",
  queryFn: async () => ({ games: [], stale: true, unavailable: true }),
});
assert.equal(latest?.data !== undefined, true, "the unavailable payload is a distinct response");
assert.notDeepEqual(latest?.data, [{ id: "A1" }], "unavailable B must not show A's data");
assert.equal(readCachedData("B-unavailable"), null);
console.log("ok - failed or unavailable selections never show another selection's data");

// --- (c) failed/unavailable responses never overwrite the last good copy ---
await resetHarness({ clearCache: true });
writeCachedData("C", [{ id: "good" }]);
const goodEntry = readCachedData("C");
assert.deepEqual(goodEntry?.data, [{ id: "good" }]);

const unavailablePayload = { games: [], stale: true, unavailable: true };
await renderProbe({ cacheKey: "C", queryFn: async () => unavailablePayload });
assert.deepEqual(
  readCachedData("C"),
  goodEntry,
  "an unavailable response must not overwrite the last good cache entry",
);

// Direct cache writes apply the same guard to every caller (queryClient,
// scores feeds, manual calendar refresh).
writeCachedData("C", unavailablePayload);
writeCachedData("C", { games: [], unavailable: true });
writeCachedData("C", { stale: true });
writeCachedData("C", { success: false, error: "feed failed" });
writeCachedData("C", { error: "feed failed" });
writeCachedData("C", undefined as never);
writeCachedData("C", null as never);
writeCachedData("C", {});
assert.deepEqual(
  readCachedData("C"),
  goodEntry,
  "invalid, stale, unavailable, empty and failed values never replace good data",
);

// A real success still replaces the saved copy.
writeCachedData("C", [{ id: "newer" }]);
assert.deepEqual(readCachedData("C")?.data, [{ id: "newer" }]);
writeCachedData("C", [{ id: "good" }]);

// A throwing query keeps the saved copy.
await resetHarness();
await renderProbe({
  cacheKey: "C",
  queryFn: async () => {
    throw new Error("upstream down");
  },
});
assert.equal(latest?.isError, true);
assert.deepEqual(latest?.data, [{ id: "good" }], "failed refresh keeps the last good data");
assert.deepEqual(
  readCachedData("C")?.data,
  [{ id: "good" }],
  "failed refresh does not change the saved copy",
);

// Old cache entries saved from stale or unavailable responses are ignored.
const badKey = "mac-cache:v2:legacy-bad";
dom.window.localStorage.setItem(
  badKey,
  JSON.stringify({ data: { games: [], stale: true, unavailable: true }, timestamp: Date.now() }),
);
assert.equal(readCachedData("legacy-bad"), null, "old stale entries are not read");
dom.window.localStorage.removeItem(badKey);

// Offline writes are ignored even for valid data.
Object.defineProperty(dom.window.navigator, "onLine", { value: false, configurable: true });
writeCachedData("C", [{ id: "offline" }]);
assert.deepEqual(readCachedData("C")?.data, [{ id: "good" }], "offline writes are ignored");
Object.defineProperty(dom.window.navigator, "onLine", { value: true, configurable: true });

// Validator unit checks.
assert.equal(isPersistableCachedData([]), true);
assert.equal(isPersistableCachedData([{ id: 1 }]), true);
assert.equal(isPersistableCachedData({ ok: true }), true);
assert.equal(isPersistableCachedData({ ok: true, stale: false, unavailable: false }), true);
assert.equal(isPersistableCachedData(null), false);
assert.equal(isPersistableCachedData(undefined), false);
assert.equal(isPersistableCachedData({}), false);
assert.equal(isPersistableCachedData({ stale: true }), false);
assert.equal(isPersistableCachedData({ unavailable: true }), false);
assert.equal(isPersistableCachedData({ success: false }), false);
assert.equal(isPersistableCachedData({ error: "down" }), false);
console.log("ok - unavailable responses cannot overwrite the last good cache entry");

// --- (d) a new key with no cache starts empty and saves its own success ---
await resetHarness({ clearCache: true });
assert.equal(readCachedData("D"), null);
const slowD = deferred<unknown>();
await renderProbe({ cacheKey: "D", queryFn: () => slowD.promise });
assert.equal(latest?.data, undefined, "a new key starts with no data");
assert.equal(latest?.isLoading, true, "a new key starts in loading state");
assert.equal(latest?.isError, false);
assert.equal(readCachedData("D"), null);
slowD.resolve({ items: ["D"] });
await flush();
assert.deepEqual(latest?.data, { items: ["D"] });
assert.equal(latest?.isLoading, false);
assert.deepEqual(readCachedData("D")?.data, { items: ["D"] });

// persist: false reads and writes nothing.
writeCachedData("private", { secret: "old" });
clearCachedData("private");
await renderProbe({
  cacheKey: "private",
  persist: false,
  queryFn: async () => ({ secret: "live" }),
});
assert.deepEqual(latest?.data, { secret: "live" });
assert.equal(readCachedData("private"), null, "persist false does not save data");
console.log("ok - a new key starts empty, shows its own data and saves only successful responses");

// --- (e) a large feed keeps a smaller offline copy without changing live data ---
await resetHarness({ clearCache: true });
const largeFeed = Array.from({ length: 300 }, (_, index) => ({ id: `story-${index}` }));
await renderProbe({
  cacheKey: "large-feed",
  queryFn: async () => largeFeed,
  forCache: (items: unknown) => (Array.isArray(items) ? items.slice(0, 120) : items),
});
assert.equal((latest?.data as unknown[]).length, 300, "live data keeps the full feed");
assert.equal(
  (readCachedData("large-feed")?.data as unknown[]).length,
  120,
  "the offline copy keeps the newest 120 stories",
);
console.log("ok - large feeds keep a smaller offline copy without changing live data");

if (root) {
  await act(async () => {
    root?.unmount();
  });
}
client?.clear();
dom.window.close();
console.log("All cache checks passed.");
process.exit(0);
